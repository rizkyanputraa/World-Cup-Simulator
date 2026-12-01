import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
  type FieldValue,
} from 'firebase/firestore';
import { createInitialTournamentState } from '../engine/qualificationSystem';
import type { Match, NotificationItem, RankingSnapshot, TournamentState } from '../engine/types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  diffChunks,
  extractPlayerDeltas,
  hydratePlayersWithDeltas,
  MATCH_CHUNK_SIZE,
  MAX_NOTIFICATIONS,
  RANKING_CHUNK_SIZE,
  stripUndefinedDeep,
  type PlayerStatDelta,
} from './tournamentPersistence';

export interface FirestoreUserIdentity {
  uid: string;
  name: string;
  email: string;
}

export interface FirestoreTournamentSession {
  uid: string;
  state: TournamentState;
  notifications: NotificationItem[];
  snapshots: RankingSnapshot[];
  snapshotsLoaded: boolean;
  fromCache?: boolean;
  dbStats: { totalStoredMatches: number; totalRankingSnapshots: number };
  matchChunkCount: number;
  rankingChunkCount: number;
  hasNotificationDoc: boolean;
}

interface StoredTournamentDoc {
  ownerUid: string;
  currentDay: number;
  hasStarted: boolean;
  dayMatchesCompleted: boolean;
  phase: TournamentState['phase'];
  teams: TournamentState['teams'];
  confederations: TournamentState['confederations'];
  interPlayoff: TournamentState['interPlayoff'];
  pendingQualDraws: TournamentState['pendingQualDraws'];
  worldCupGroups: TournamentState['worldCupGroups'];
  worldCupDraw: TournamentState['worldCupDraw'];
  championTeamId: string | null;
  runnerUpTeamId: string | null;
  thirdPlaceTeamId: string | null;
  playerDeltas: Record<string, PlayerStatDelta>;
  matchChunkCount: number;
  rankingChunkCount: number;
  totalStoredMatches: number;
  totalRankingSnapshots: number;
}

const rankingLoadInFlight = new Map<string, Promise<RankingSnapshot[]>>();

function buildTournamentUpdateFields(
  state: TournamentState,
  matchChunkCount: number,
  rankingChunkCount: number,
  totalRankingSnapshots: number
): Record<string, unknown> {
  const totalStoredMatches = state.matches.filter((m) => m.played).length;
  const playerDeltas = extractPlayerDeltas(state.players);

  return stripUndefinedDeep({
    currentDay: state.currentDay,
    hasStarted: state.hasStarted,
    dayMatchesCompleted: state.dayMatchesCompleted,
    phase: state.phase,
    teams: state.teams,
    confederations: state.confederations,
    interPlayoff: state.interPlayoff,
    pendingQualDraws: state.pendingQualDraws,
    worldCupGroups: state.worldCupGroups,
    worldCupDraw: state.worldCupDraw ?? null,
    championTeamId: state.championTeamId ?? null,
    runnerUpTeamId: state.runnerUpTeamId ?? null,
    thirdPlaceTeamId: state.thirdPlaceTeamId ?? null,
    playerDeltas,
    matchChunkCount,
    rankingChunkCount,
    totalStoredMatches,
    totalRankingSnapshots,
  });
}

async function syncUserProfileDoc(
  user: FirestoreUserIdentity,
  existingSnap: DocumentSnapshot | null
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const cleanName = (user.name || user.email.split('@')[0] || 'Manajer').trim().slice(0, 100);
  const cleanEmail = user.email.trim().slice(0, 160);

  let snap = existingSnap;
  if (!snap) {
    try {
      snap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        name: cleanName,
        email: cleanEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    return;
  }

  const existing = snap.data() as { name?: string; email?: string };
  if (existing.name !== cleanName || existing.email !== cleanEmail) {
    try {
      await updateDoc(userRef, {
        name: cleanName,
        email: cleanEmail,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }
}

function hydrateSessionFromDocs(params: {
  uid: string;
  mainData: StoredTournamentDoc;
  matches: Match[];
  matchChunkCount: number;
  notifications: NotificationItem[];
  hasNotificationDoc: boolean;
  fromCache: boolean;
}): FirestoreTournamentSession | null {
  const { uid, mainData, matches, matchChunkCount, notifications, hasNotificationDoc, fromCache } = params;

  if (
    !Array.isArray(mainData.pendingQualDraws) ||
    (matches[0] && typeof matches[0].matchDate !== 'string')
  ) {
    return null;
  }

  const state: TournamentState = {
    currentDay: mainData.currentDay,
    hasStarted: mainData.hasStarted,
    dayMatchesCompleted: mainData.dayMatchesCompleted,
    phase: mainData.phase,
    teams: mainData.teams,
    players: hydratePlayersWithDeltas(mainData.playerDeltas ?? {}),
    confederations: mainData.confederations,
    interPlayoff: mainData.interPlayoff,
    matches,
    pendingQualDraws: mainData.pendingQualDraws,
    worldCupGroups: mainData.worldCupGroups ?? [],
    worldCupDraw: mainData.worldCupDraw ?? null,
    championTeamId: mainData.championTeamId ?? null,
    runnerUpTeamId: mainData.runnerUpTeamId ?? null,
    thirdPlaceTeamId: mainData.thirdPlaceTeamId ?? null,
  };

  return {
    uid,
    state,
    notifications,
    snapshots: [],
    snapshotsLoaded: (mainData.rankingChunkCount ?? 0) === 0,
    fromCache,
    dbStats: {
      totalStoredMatches: matches.filter((m) => m.played).length,
      totalRankingSnapshots: mainData.totalRankingSnapshots ?? 0,
    },
    matchChunkCount,
    rankingChunkCount: mainData.rankingChunkCount ?? 0,
    hasNotificationDoc,
  };
}

export async function ensureFirestoreSnapshotsLoaded(
  session: FirestoreTournamentSession
): Promise<FirestoreTournamentSession> {
  if (session.snapshotsLoaded) return session;

  const uid = session.uid;
  const rankingChunksPath = `users/${uid}/rankingChunks`;
  const rankingQuery = query(collection(db, 'users', uid, 'rankingChunks'), where('ownerUid', '==', uid));

  let promise = rankingLoadInFlight.get(uid);
  if (!promise) {
    promise = (async () => {
      // Try IndexedDB cache first for instant load if available
      if (session.rankingChunkCount > 0) {
        try {
          const cached = await getDocsFromCache(rankingQuery);
          if (cached.docs.length >= session.rankingChunkCount) {
            return cached.docs
              .map((d) => d.data() as { chunkIndex: number; snapshots: RankingSnapshot[] })
              .sort((a, b) => a.chunkIndex - b.chunkIndex)
              .flatMap((c) => c.snapshots ?? []);
          }
        } catch {
          // Cache miss — fall back to server
        }
      }

      const snap = await getDocs(rankingQuery).catch((err) =>
        handleFirestoreError(err, OperationType.LIST, rankingChunksPath)
      );
      return snap.docs
        .map((d) => d.data() as { chunkIndex: number; snapshots: RankingSnapshot[] })
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .flatMap((c) => c.snapshots ?? []);
    })().finally(() => {
      rankingLoadInFlight.delete(uid);
    });
    rankingLoadInFlight.set(uid, promise);
  }

  const snapshots = await promise;
  return {
    ...session,
    snapshots,
    snapshotsLoaded: true,
    dbStats: {
      ...session.dbStats,
      totalRankingSnapshots: snapshots.length || session.dbStats.totalRankingSnapshots,
    },
  };
}

export async function loadOrCreateFirestoreTournament(
  user: FirestoreUserIdentity,
  options?: { forceServer?: boolean }
): Promise<FirestoreTournamentSession> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const tournamentPath = `users/${uid}/tournaments/main`;
  const matchChunksPath = `users/${uid}/matchChunks`;
  const rankingChunksPath = `users/${uid}/rankingChunks`;
  const notifPath = `users/${uid}/notifications/recent`;

  const userRef = doc(db, 'users', uid);
  const tournamentRef = doc(db, 'users', uid, 'tournaments', 'main');
  const matchQuery = query(collection(db, 'users', uid, 'matchChunks'), where('ownerUid', '==', uid));
  const notifRef = doc(db, 'users', uid, 'notifications', 'recent');

  // 1. Instant local IndexedDB cache read (when available) so returning users render in ~20ms
  if (!options?.forceServer) {
    try {
      const [mainCacheSnap, matchCacheSnap, notifCacheSnap] = await Promise.all([
        getDocFromCache(tournamentRef),
        getDocsFromCache(matchQuery),
        getDocFromCache(notifRef).catch(() => null),
      ]);

      if (mainCacheSnap.exists()) {
        const mainData = mainCacheSnap.data() as StoredTournamentDoc;
        const sortedMatchChunks = matchCacheSnap.docs
          .map((d) => d.data() as { chunkIndex: number; matches: Match[] })
          .sort((a, b) => a.chunkIndex - b.chunkIndex);

        if (sortedMatchChunks.length >= (mainData.matchChunkCount ?? 0)) {
          const matches = sortedMatchChunks.flatMap((c) => c.matches ?? []);
          const notifications =
            notifCacheSnap && notifCacheSnap.exists()
              ? ((notifCacheSnap.data() as { items?: NotificationItem[] }).items ?? []).slice(0, MAX_NOTIFICATIONS)
              : [];

          const cachedSession = hydrateSessionFromDocs({
            uid,
            mainData,
            matches,
            matchChunkCount: sortedMatchChunks.length,
            notifications,
            hasNotificationDoc: Boolean(notifCacheSnap?.exists()),
            fromCache: true,
          });
          if (cachedSession) {
            return cachedSession;
          }
        }
      }
    } catch {
      // Cache miss or unavailable — proceed with single parallel server read
    }
  }

  // 2. Single parallel network round-trip (omits heavy rankingChunks until needed)
  const [userSnap, mainSnap, matchSnap, notifSnap] = await Promise.all([
    getDoc(userRef).catch((err) => handleFirestoreError(err, OperationType.GET, userPath)),
    getDoc(tournamentRef).catch((err) => handleFirestoreError(err, OperationType.GET, tournamentPath)),
    getDocs(matchQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, matchChunksPath)),
    getDoc(notifRef).catch((err) => handleFirestoreError(err, OperationType.GET, notifPath)),
  ]);

  if (mainSnap.exists()) {
    // Sync user profile non-blocking when main doc already exists (user doc is guaranteed by rules)
    if (!userSnap.exists()) {
      await syncUserProfileDoc(user, userSnap);
    } else {
      void syncUserProfileDoc(user, userSnap).catch(() => {});
    }

    const mainData = mainSnap.data() as StoredTournamentDoc;
    const sortedMatchChunks = matchSnap.docs
      .map((d) => d.data() as { chunkIndex: number; matches: Match[] })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
    const matches = sortedMatchChunks.flatMap((c) => c.matches ?? []);
    const notifications = notifSnap.exists()
      ? (((notifSnap.data() as { items?: NotificationItem[] }).items ?? []).slice(0, MAX_NOTIFICATIONS))
      : [];

    const hydrated = hydrateSessionFromDocs({
      uid,
      mainData,
      matches,
      matchChunkCount: sortedMatchChunks.length,
      notifications,
      hasNotificationDoc: notifSnap.exists(),
      fromCache: false,
    });
    if (hydrated) {
      return hydrated;
    }

    // Legacy incompatible schema found -> fetch rankingChunks & reinitialize cleanly via update
    const rankingSnap = await getDocs(
      query(collection(db, 'users', uid, 'rankingChunks'), where('ownerUid', '==', uid))
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, rankingChunksPath));
    const sortedRankingChunks = rankingSnap.docs
      .map((d) => d.data() as { chunkIndex: number; snapshots: RankingSnapshot[] })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);

    const { state, initialSnapshots } = createInitialTournamentState();
    const { chunks: rankingChunks } = diffChunks(
      [],
      initialSnapshots,
      RANKING_CHUNK_SIZE,
      sortedRankingChunks.length
    );
    const batch = writeBatch(db);
    const updatePayload = buildTournamentUpdateFields(
      state,
      0,
      rankingChunks.length,
      initialSnapshots.length
    );
    batch.update(tournamentRef, {
      ...updatePayload,
      updatedAt: serverTimestamp() as FieldValue,
    });
    for (let i = 0; i < sortedMatchChunks.length; i++) {
      batch.delete(doc(db, 'users', uid, 'matchChunks', `chunk_${i}`));
    }
    for (let i = 0; i < rankingChunks.length; i++) {
      const ref = doc(db, 'users', uid, 'rankingChunks', `chunk_${i}`);
      if (i < sortedRankingChunks.length) {
        batch.update(ref, {
          snapshots: stripUndefinedDeep(rankingChunks[i]),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ownerUid: uid,
          chunkIndex: i,
          snapshots: stripUndefinedDeep(rankingChunks[i]),
          updatedAt: serverTimestamp(),
        });
      }
    }
    for (let i = rankingChunks.length; i < sortedRankingChunks.length; i++) {
      batch.delete(doc(db, 'users', uid, 'rankingChunks', `chunk_${i}`));
    }
    if (notifSnap.exists()) {
      batch.update(notifRef, { items: [], updatedAt: serverTimestamp() });
    } else {
      batch.set(notifRef, { ownerUid: uid, items: [], updatedAt: serverTimestamp() });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, tournamentPath);
    }

    return {
      uid,
      state,
      notifications: [],
      snapshots: initialSnapshots,
      snapshotsLoaded: true,
      fromCache: false,
      dbStats: { totalStoredMatches: 0, totalRankingSnapshots: initialSnapshots.length },
      matchChunkCount: 0,
      rankingChunkCount: rankingChunks.length,
      hasNotificationDoc: true,
    };
  }

  // First-time user initialization in Cloud Firestore (ensure user profile doc exists first)
  await syncUserProfileDoc(user, userSnap);

  const { state, initialSnapshots } = createInitialTournamentState();
  const { chunks: rankingChunks } = diffChunks([], initialSnapshots, RANKING_CHUNK_SIZE, 0);
  const batch = writeBatch(db);
  const createPayload = buildTournamentUpdateFields(
    state,
    0,
    rankingChunks.length,
    initialSnapshots.length
  );

  batch.set(tournamentRef, {
    ownerUid: uid,
    ...createPayload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  rankingChunks.forEach((chunk, idx) => {
    batch.set(doc(db, 'users', uid, 'rankingChunks', `chunk_${idx}`), {
      ownerUid: uid,
      chunkIndex: idx,
      snapshots: stripUndefinedDeep(chunk),
      updatedAt: serverTimestamp(),
    });
  });

  batch.set(notifRef, {
    ownerUid: uid,
    items: [],
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, tournamentPath);
  }

  return {
    uid,
    state,
    notifications: [],
    snapshots: initialSnapshots,
    snapshotsLoaded: true,
    fromCache: false,
    dbStats: { totalStoredMatches: 0, totalRankingSnapshots: initialSnapshots.length },
    matchChunkCount: 0,
    rankingChunkCount: rankingChunks.length,
    hasNotificationDoc: true,
  };
}

export async function saveFirestoreTournamentChanges(params: {
  session: FirestoreTournamentSession;
  nextState: TournamentState;
  addedSnapshots?: RankingSnapshot[];
  prependedNotifications?: NotificationItem[];
  replaceAllSnapshots?: RankingSnapshot[];
  replaceAllNotifications?: NotificationItem[];
}): Promise<FirestoreTournamentSession> {
  const needsRankingMerge =
    Boolean(params.addedSnapshots && params.addedSnapshots.length > 0) &&
    !params.replaceAllSnapshots &&
    !params.session.snapshotsLoaded;

  const session = needsRankingMerge
    ? await ensureFirestoreSnapshotsLoaded(params.session)
    : params.session;

  const { nextState } = params;
  const uid = session.uid;
  const tournamentPath = `users/${uid}/tournaments/main`;

  const hasSnapshotChanges =
    Boolean(params.replaceAllSnapshots) ||
    Boolean(params.addedSnapshots && params.addedSnapshots.length > 0);

  const nextSnapshots = params.replaceAllSnapshots
    ? params.replaceAllSnapshots
    : params.addedSnapshots && params.addedSnapshots.length > 0
      ? [...session.snapshots, ...params.addedSnapshots]
      : session.snapshots;

  const totalRankingSnapshots = hasSnapshotChanges
    ? nextSnapshots.length
    : session.dbStats.totalRankingSnapshots;

  const nextNotifications = (
    params.replaceAllNotifications
      ? params.replaceAllNotifications
      : params.prependedNotifications && params.prependedNotifications.length > 0
        ? [...params.prependedNotifications, ...session.notifications]
        : session.notifications
  ).slice(0, MAX_NOTIFICATIONS);

  const matchDiff = diffChunks(
    session.state.matches,
    nextState.matches,
    MATCH_CHUNK_SIZE,
    session.matchChunkCount
  );

  const rankingDiff = hasSnapshotChanges
    ? diffChunks(session.snapshots, nextSnapshots, RANKING_CHUNK_SIZE, session.rankingChunkCount)
    : {
        chunks: [] as RankingSnapshot[][],
        dirtyIndices: [] as number[],
        deletedIndices: [] as number[],
      };

  const nextRankingChunkCount = hasSnapshotChanges
    ? rankingDiff.chunks.length
    : session.rankingChunkCount;

  const batch = writeBatch(db);
  const tournamentRef = doc(db, 'users', uid, 'tournaments', 'main');
  const notifRef = doc(db, 'users', uid, 'notifications', 'recent');

  const updateFields = buildTournamentUpdateFields(
    nextState,
    matchDiff.chunks.length,
    nextRankingChunkCount,
    totalRankingSnapshots
  );

  batch.update(tournamentRef, {
    ...updateFields,
    updatedAt: serverTimestamp(),
  });

  for (const idx of matchDiff.dirtyIndices) {
    const chunkRef = doc(db, 'users', uid, 'matchChunks', `chunk_${idx}`);
    const cleanMatches = stripUndefinedDeep(matchDiff.chunks[idx]);
    if (idx < session.matchChunkCount) {
      batch.update(chunkRef, {
        matches: cleanMatches,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(chunkRef, {
        ownerUid: uid,
        chunkIndex: idx,
        matches: cleanMatches,
        updatedAt: serverTimestamp(),
      });
    }
  }
  for (const idx of matchDiff.deletedIndices) {
    batch.delete(doc(db, 'users', uid, 'matchChunks', `chunk_${idx}`));
  }

  for (const idx of rankingDiff.dirtyIndices) {
    const chunkRef = doc(db, 'users', uid, 'rankingChunks', `chunk_${idx}`);
    const cleanSnaps = stripUndefinedDeep(rankingDiff.chunks[idx]);
    if (idx < session.rankingChunkCount) {
      batch.update(chunkRef, {
        snapshots: cleanSnaps,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(chunkRef, {
        ownerUid: uid,
        chunkIndex: idx,
        snapshots: cleanSnaps,
        updatedAt: serverTimestamp(),
      });
    }
  }
  for (const idx of rankingDiff.deletedIndices) {
    batch.delete(doc(db, 'users', uid, 'rankingChunks', `chunk_${idx}`));
  }

  const notificationsChanged =
    params.replaceAllNotifications !== undefined ||
    (params.prependedNotifications !== undefined && params.prependedNotifications.length > 0) ||
    !session.hasNotificationDoc;

  if (notificationsChanged) {
    const cleanItems = stripUndefinedDeep(nextNotifications);
    if (session.hasNotificationDoc) {
      batch.update(notifRef, {
        items: cleanItems,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(notifRef, {
        ownerUid: uid,
        items: cleanItems,
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, tournamentPath);
  }

  return {
    uid,
    state: nextState,
    notifications: nextNotifications,
    snapshots: nextSnapshots,
    snapshotsLoaded: params.replaceAllSnapshots ? true : session.snapshotsLoaded,
    fromCache: false,
    dbStats: {
      totalStoredMatches: nextState.matches.filter((m) => m.played).length,
      totalRankingSnapshots,
    },
    matchChunkCount: matchDiff.chunks.length,
    rankingChunkCount: nextRankingChunkCount,
    hasNotificationDoc: true,
  };
}

export async function markFirestoreNotificationsRead(
  session: FirestoreTournamentSession
): Promise<FirestoreTournamentSession> {
  const nextNotifications = session.notifications.map((n) => ({ ...n, read: true }));
  const notifPath = `users/${session.uid}/notifications/recent`;
  const notifRef = doc(db, 'users', session.uid, 'notifications', 'recent');
  const cleanItems = stripUndefinedDeep(nextNotifications);

  try {
    if (session.hasNotificationDoc) {
      await updateDoc(notifRef, {
        items: cleanItems,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(notifRef, {
        ownerUid: session.uid,
        items: cleanItems,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, notifPath);
  }

  return {
    ...session,
    notifications: nextNotifications,
    hasNotificationDoc: true,
  };
}
