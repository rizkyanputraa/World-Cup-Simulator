import {
  collection,
  deleteDoc,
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
  type DocumentReference,
  type DocumentSnapshot,
  type FieldValue,
  type Timestamp,
} from 'firebase/firestore';
import type { HallOfFameEntry } from '../engine/awards';
import { createInitialTournamentState } from '../engine/qualificationSystem';
import type { Match, NotificationItem, RankingSnapshot, TournamentState } from '../engine/types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  buildNewSlotId,
  buildTournamentSlotSummary,
  DEFAULT_SLOT_ID,
  DEFAULT_SLOT_NAME,
  diffChunks,
  extractPlayerDeltas,
  hydratePlayersWithDeltas,
  isValidSlotId,
  MATCH_CHUNK_SIZE,
  MAX_NOTIFICATIONS,
  MAX_TOURNAMENT_SLOTS,
  RANKING_CHUNK_SIZE,
  sanitizeSlotName,
  stripUndefinedDeep,
  type PlayerStatDelta,
  type TournamentSlotSummary,
} from './tournamentPersistence';

export interface FirestoreUserIdentity {
  uid: string;
  name: string;
  email: string;
}

export interface FirestoreTournamentSession {
  uid: string;
  slotId: string;
  slotName: string;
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
  slotName?: string;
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
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

const rankingLoadInFlight = new Map<string, Promise<RankingSnapshot[]>>();

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getSlotPaths(uid: string, slotId: string) {
  const safeSlotId = isValidSlotId(slotId) ? slotId : DEFAULT_SLOT_ID;
  const usesLegacyRoot = safeSlotId === DEFAULT_SLOT_ID;
  const tournamentPath = `users/${uid}/tournaments/${safeSlotId}`;
  const tournamentRef = doc(db, 'users', uid, 'tournaments', safeSlotId);

  const matchChunksPath = usesLegacyRoot
    ? `users/${uid}/matchChunks`
    : `users/${uid}/tournaments/${safeSlotId}/matchChunks`;
  const matchChunksCol = usesLegacyRoot
    ? collection(db, 'users', uid, 'matchChunks')
    : collection(db, 'users', uid, 'tournaments', safeSlotId, 'matchChunks');
  const matchChunkDoc = (chunkId: string): DocumentReference =>
    usesLegacyRoot
      ? doc(db, 'users', uid, 'matchChunks', chunkId)
      : doc(db, 'users', uid, 'tournaments', safeSlotId, 'matchChunks', chunkId);

  const rankingChunksPath = usesLegacyRoot
    ? `users/${uid}/rankingChunks`
    : `users/${uid}/tournaments/${safeSlotId}/rankingChunks`;
  const rankingChunksCol = usesLegacyRoot
    ? collection(db, 'users', uid, 'rankingChunks')
    : collection(db, 'users', uid, 'tournaments', safeSlotId, 'rankingChunks');
  const rankingChunkDoc = (chunkId: string): DocumentReference =>
    usesLegacyRoot
      ? doc(db, 'users', uid, 'rankingChunks', chunkId)
      : doc(db, 'users', uid, 'tournaments', safeSlotId, 'rankingChunks', chunkId);

  const notifPath = usesLegacyRoot
    ? `users/${uid}/notifications/recent`
    : `users/${uid}/tournaments/${safeSlotId}/notifications/recent`;
  const notifRef = usesLegacyRoot
    ? doc(db, 'users', uid, 'notifications', 'recent')
    : doc(db, 'users', uid, 'tournaments', safeSlotId, 'notifications', 'recent');

  return {
    slotId: safeSlotId,
    tournamentPath,
    tournamentRef,
    matchChunksPath,
    matchChunksCol,
    matchChunkDoc,
    rankingChunksPath,
    rankingChunksCol,
    rankingChunkDoc,
    notifPath,
    notifRef,
  };
}

function timestampToIso(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function buildTournamentUpdateFields(
  state: TournamentState,
  matchChunkCount: number,
  rankingChunkCount: number,
  totalRankingSnapshots: number,
  slotName?: string
): Record<string, unknown> {
  const totalStoredMatches = state.matches.filter((m) => m.played).length;
  const playerDeltas = extractPlayerDeltas(state.players);

  const payload: Record<string, unknown> = {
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
  };

  if (slotName) {
    payload.slotName = sanitizeSlotName(slotName) || DEFAULT_SLOT_NAME;
  }

  return stripUndefinedDeep(payload);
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
      snap = await withTimeout(
        getDoc(userRef),
        12000,
        'Koneksi Firestore melampaui batas waktu saat memeriksa profil pengguna.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  if (!snap.exists()) {
    try {
      await withTimeout(
        setDoc(userRef, {
          uid: user.uid,
          name: cleanName,
          email: cleanEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        12000,
        'Koneksi Firestore melampaui batas waktu saat membuat profil pengguna.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    return;
  }

  const existing = snap.data() as { name?: string; email?: string };
  if (existing.name !== cleanName || existing.email !== cleanEmail) {
    try {
      await withTimeout(
        updateDoc(userRef, {
          name: cleanName,
          email: cleanEmail,
          updatedAt: serverTimestamp(),
        }),
        12000,
        'Koneksi Firestore melampaui batas waktu saat memperbarui profil pengguna.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }
}

function hydrateSessionFromDocs(params: {
  uid: string;
  slotId: string;
  mainData: StoredTournamentDoc;
  matches: Match[];
  matchChunkCount: number;
  notifications: NotificationItem[];
  hasNotificationDoc: boolean;
  fromCache: boolean;
}): FirestoreTournamentSession | null {
  const { uid, slotId, mainData, matches, matchChunkCount, notifications, hasNotificationDoc, fromCache } = params;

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

  const resolvedName =
    sanitizeSlotName(mainData.slotName ?? '') ||
    (slotId === DEFAULT_SLOT_ID ? DEFAULT_SLOT_NAME : slotId);

  return {
    uid,
    slotId,
    slotName: resolvedName,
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

export async function listFirestoreSlots(uid: string): Promise<TournamentSlotSummary[]> {
  const slotsPath = `users/${uid}/tournaments`;
  const q = query(collection(db, 'users', uid, 'tournaments'), where('ownerUid', '==', uid));
  const snap = await withTimeout(
    getDocs(q).catch((err) => handleFirestoreError(err, OperationType.LIST, slotsPath)),
    15000,
    'Koneksi Firestore melampaui batas waktu saat memuat daftar slot.'
  );

  const summaries: TournamentSlotSummary[] = snap.docs.map((docSnap) => {
    const data = docSnap.data() as StoredTournamentDoc;
    const teams = data.teams ?? {};
    const qualifiedCount = Object.values(teams).filter((t) => t?.qualifiedForWorldCup).length;
    const champ = data.championTeamId ? teams[data.championTeamId] : null;
    const slotId = docSnap.id;
    return {
      slotId,
      slotName:
        sanitizeSlotName(data.slotName ?? '') ||
        (slotId === DEFAULT_SLOT_ID ? DEFAULT_SLOT_NAME : slotId),
      phase: data.phase,
      currentDay: data.currentDay ?? 1,
      hasStarted: Boolean(data.hasStarted),
      qualifiedCount,
      totalPlayedMatches: data.totalStoredMatches ?? 0,
      championTeamId: data.championTeamId ?? null,
      championName: champ?.name ?? null,
      championFlag: champ?.flag ?? null,
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    };
  });

  return summaries.sort((a, b) => {
    if (a.slotId === DEFAULT_SLOT_ID) return -1;
    if (b.slotId === DEFAULT_SLOT_ID) return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function ensureFirestoreSnapshotsLoaded(
  session: FirestoreTournamentSession
): Promise<FirestoreTournamentSession> {
  if (session.snapshotsLoaded) return session;

  const uid = session.uid;
  const paths = getSlotPaths(uid, session.slotId);
  const rankingQuery = query(paths.rankingChunksCol, where('ownerUid', '==', uid));
  const cacheKey = `${uid}:${paths.slotId}`;

  let promise = rankingLoadInFlight.get(cacheKey);
  if (!promise) {
    promise = (async () => {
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

      const snap = await withTimeout(
        getDocs(rankingQuery).catch((err) =>
          handleFirestoreError(err, OperationType.LIST, paths.rankingChunksPath)
        ),
        12000,
        'Koneksi Firestore melampaui batas waktu saat memuat histori peringkat.'
      );
      return snap.docs
        .map((d) => d.data() as { chunkIndex: number; snapshots: RankingSnapshot[] })
        .sort((a, b) => a.chunkIndex - b.chunkIndex)
        .flatMap((c) => c.snapshots ?? []);
    })().finally(() => {
      rankingLoadInFlight.delete(cacheKey);
    });
    rankingLoadInFlight.set(cacheKey, promise);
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
  options?: { slotId?: string; slotName?: string; forceServer?: boolean }
): Promise<FirestoreTournamentSession> {
  const uid = user.uid;
  const requestedSlotId = options?.slotId && isValidSlotId(options.slotId) ? options.slotId : DEFAULT_SLOT_ID;
  const paths = getSlotPaths(uid, requestedSlotId);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const matchQuery = query(paths.matchChunksCol, where('ownerUid', '==', uid));

  // 1. Instant local IndexedDB cache read (when available)
  if (!options?.forceServer) {
    try {
      const [mainCacheSnap, matchCacheSnap, notifCacheSnap] = await Promise.all([
        getDocFromCache(paths.tournamentRef),
        getDocsFromCache(matchQuery),
        getDocFromCache(paths.notifRef).catch(() => null),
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
            slotId: paths.slotId,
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

  // 2. Single parallel network round-trip
  const [userSnap, mainSnap, matchSnap, notifSnap] = await withTimeout(
    Promise.all([
      getDoc(userRef).catch((err) => handleFirestoreError(err, OperationType.GET, userPath)),
      getDoc(paths.tournamentRef).catch((err) => handleFirestoreError(err, OperationType.GET, paths.tournamentPath)),
      getDocs(matchQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, paths.matchChunksPath)),
      getDoc(paths.notifRef).catch((err) => handleFirestoreError(err, OperationType.GET, paths.notifPath)),
    ]),
    20000,
    'Koneksi ke Cloud Firestore melampaui batas waktu. Periksa jaringan Anda lalu coba lagi.'
  );

  if (mainSnap.exists()) {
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
      slotId: paths.slotId,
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
    const rankingSnap = await withTimeout(
      getDocs(
        query(paths.rankingChunksCol, where('ownerUid', '==', uid))
      ).catch((err) => handleFirestoreError(err, OperationType.LIST, paths.rankingChunksPath)),
      15000,
      'Koneksi Firestore melampaui batas waktu saat migrasi data lama.'
    );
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
    const resolvedSlotName =
      sanitizeSlotName(mainData.slotName ?? options?.slotName ?? '') ||
      (paths.slotId === DEFAULT_SLOT_ID ? DEFAULT_SLOT_NAME : paths.slotId);
    const updatePayload = buildTournamentUpdateFields(
      state,
      0,
      rankingChunks.length,
      initialSnapshots.length,
      resolvedSlotName
    );
    batch.update(paths.tournamentRef, {
      ...updatePayload,
      updatedAt: serverTimestamp() as FieldValue,
    });
    for (let i = 0; i < sortedMatchChunks.length; i++) {
      batch.delete(paths.matchChunkDoc(`chunk_${i}`));
    }
    for (let i = 0; i < rankingChunks.length; i++) {
      const ref = paths.rankingChunkDoc(`chunk_${i}`);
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
      batch.delete(paths.rankingChunkDoc(`chunk_${i}`));
    }
    if (notifSnap.exists()) {
      batch.update(paths.notifRef, { items: [], updatedAt: serverTimestamp() });
    } else {
      batch.set(paths.notifRef, { ownerUid: uid, items: [], updatedAt: serverTimestamp() });
    }

    try {
      await withTimeout(
        batch.commit(),
        15000,
        'Koneksi Firestore melampaui batas waktu saat menginisialisasi ulang turnamen.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, paths.tournamentPath);
    }

    return {
      uid,
      slotId: paths.slotId,
      slotName: resolvedSlotName,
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

  // First-time initialization for this slot (ensure user profile doc exists first)
  await syncUserProfileDoc(user, userSnap);

  const slotName =
    sanitizeSlotName(options?.slotName ?? '') ||
    (paths.slotId === DEFAULT_SLOT_ID ? DEFAULT_SLOT_NAME : paths.slotId);
  const { state, initialSnapshots } = createInitialTournamentState();
  const { chunks: rankingChunks } = diffChunks([], initialSnapshots, RANKING_CHUNK_SIZE, 0);
  const batch = writeBatch(db);
  const createPayload = buildTournamentUpdateFields(
    state,
    0,
    rankingChunks.length,
    initialSnapshots.length,
    slotName
  );

  batch.set(paths.tournamentRef, {
    ownerUid: uid,
    ...createPayload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  rankingChunks.forEach((chunk, idx) => {
    batch.set(paths.rankingChunkDoc(`chunk_${idx}`), {
      ownerUid: uid,
      chunkIndex: idx,
      snapshots: stripUndefinedDeep(chunk),
      updatedAt: serverTimestamp(),
    });
  });

  batch.set(paths.notifRef, {
    ownerUid: uid,
    items: [],
    updatedAt: serverTimestamp(),
  });

  try {
    await withTimeout(
      batch.commit(),
      15000,
      'Koneksi Firestore melampaui batas waktu saat membuat slot turnamen baru.'
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, paths.tournamentPath);
  }

  return {
    uid,
    slotId: paths.slotId,
    slotName,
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

export async function createFirestoreSlot(
  user: FirestoreUserIdentity,
  rawName: string
): Promise<{ session: FirestoreTournamentSession; slot: TournamentSlotSummary }> {
  const cleanName = sanitizeSlotName(rawName);
  if (cleanName.length < 1) {
    throw new Error('Nama slot save wajib diisi (minimal 1 karakter).');
  }

  const existing = await listFirestoreSlots(user.uid);
  if (existing.length >= MAX_TOURNAMENT_SLOTS) {
    throw new Error(`Maksimal ${MAX_TOURNAMENT_SLOTS} slot save per akun.`);
  }

  const newSlotId = buildNewSlotId(
    existing.map((s) => s.slotId),
    cleanName
  );

  const session = await loadOrCreateFirestoreTournament(user, {
    slotId: newSlotId,
    slotName: cleanName,
    forceServer: true,
  });

  const slot = buildTournamentSlotSummary({
    slotId: session.slotId,
    slotName: session.slotName,
    state: session.state,
  });

  return { session, slot };
}

export async function renameFirestoreSlot(
  uid: string,
  slotId: string,
  rawName: string
): Promise<string> {
  const cleanName = sanitizeSlotName(rawName);
  if (cleanName.length < 1) {
    throw new Error('Nama slot tidak boleh kosong.');
  }
  const paths = getSlotPaths(uid, slotId);
  try {
    await withTimeout(
      updateDoc(paths.tournamentRef, {
        slotName: cleanName,
        updatedAt: serverTimestamp(),
      }),
      15000,
      'Gagal mengubah nama slot karena koneksi ke Firestore melebihi batas waktu.'
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, paths.tournamentPath);
  }
  return cleanName;
}

export async function deleteFirestoreSlot(uid: string, slotId: string): Promise<void> {
  const existing = await listFirestoreSlots(uid);
  if (existing.length <= 1) {
    throw new Error('Minimal harus tersisa 1 slot turnamen.');
  }
  if (!existing.some((s) => s.slotId === slotId)) {
    return;
  }

  const paths = getSlotPaths(uid, slotId);
  const [matchSnap, rankingSnap, notifSnap] = await withTimeout(
    Promise.all([
      getDocs(query(paths.matchChunksCol, where('ownerUid', '==', uid))).catch((err) =>
        handleFirestoreError(err, OperationType.LIST, paths.matchChunksPath)
      ),
      getDocs(query(paths.rankingChunksCol, where('ownerUid', '==', uid))).catch((err) =>
        handleFirestoreError(err, OperationType.LIST, paths.rankingChunksPath)
      ),
      getDoc(paths.notifRef).catch(() => null),
    ]),
    15000,
    'Koneksi Firestore melampaui batas waktu saat membaca data slot yang akan dihapus.'
  );

  const refsToDelete: DocumentReference[] = [
    ...matchSnap.docs.map((d) => d.ref),
    ...rankingSnap.docs.map((d) => d.ref),
  ];
  if (notifSnap && notifSnap.exists()) {
    refsToDelete.push(paths.notifRef);
  }
  refsToDelete.push(paths.tournamentRef);

  const BATCH_LIMIT = 400;
  for (let i = 0; i < refsToDelete.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const ref of refsToDelete.slice(i, i + BATCH_LIMIT)) {
      batch.delete(ref);
    }
    try {
      await withTimeout(
        batch.commit(),
        15000,
        'Koneksi Firestore melampaui batas waktu saat menghapus slot.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, paths.tournamentPath);
    }
  }
}

export async function listFirestoreHallOfFame(uid: string): Promise<HallOfFameEntry[]> {
  const hofPath = `users/${uid}/hallOfFame`;
  const q = query(collection(db, 'users', uid, 'hallOfFame'), where('ownerUid', '==', uid));
  const snap = await withTimeout(
    getDocs(q).catch((err) => handleFirestoreError(err, OperationType.LIST, hofPath)),
    15000,
    'Koneksi Firestore melampaui batas waktu saat memuat Hall of Fame.'
  );

  const entries: HallOfFameEntry[] = snap.docs.map((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    return {
      id: (d.id as string) || docSnap.id,
      slotId: (d.slotId as string) || DEFAULT_SLOT_ID,
      slotName: (d.slotName as string) || DEFAULT_SLOT_NAME,
      editionKey: (d.editionKey as string) || docSnap.id,
      championTeamId: d.championTeamId as string,
      championName: d.championName as string,
      championFlag: (d.championFlag as string) || '',
      runnerUpTeamId: (d.runnerUpTeamId as string | null) ?? null,
      runnerUpName: (d.runnerUpName as string | null) ?? null,
      runnerUpFlag: (d.runnerUpFlag as string | null) ?? null,
      thirdPlaceTeamId: (d.thirdPlaceTeamId as string | null) ?? null,
      thirdPlaceName: (d.thirdPlaceName as string | null) ?? null,
      thirdPlaceFlag: (d.thirdPlaceFlag as string | null) ?? null,
      goldenBoot: (d.goldenBoot as HallOfFameEntry['goldenBoot']) ?? null,
      topAssist: (d.topAssist as HallOfFameEntry['topAssist']) ?? null,
      bestPlayer: (d.bestPlayer as HallOfFameEntry['bestPlayer']) ?? null,
      totalMatchesPlayed: Number(d.totalMatchesPlayed ?? 0),
      completedDay: Number(d.completedDay ?? 1),
      completedDateLabel: (d.completedDateLabel as string) || '',
      createdAt: timestampToIso(d.createdAt),
    };
  });

  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function recordFirestoreHallOfFameEntry(
  uid: string,
  entry: HallOfFameEntry
): Promise<HallOfFameEntry> {
  const safeId = entry.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120) || `hof_${Date.now()}`;
  const hofPath = `users/${uid}/hallOfFame/${safeId}`;
  const docRef = doc(db, 'users', uid, 'hallOfFame', safeId);

  const existingSnap = await withTimeout(
    getDoc(docRef).catch((err) => handleFirestoreError(err, OperationType.GET, hofPath)),
    12000,
    'Koneksi Firestore melampaui batas waktu saat memeriksa arsip Hall of Fame.'
  );
  if (existingSnap.exists()) {
    const data = existingSnap.data() as Record<string, unknown>;
    return {
      ...entry,
      id: safeId,
      createdAt: timestampToIso(data.createdAt),
    };
  }

  const trimAward = (w: HallOfFameEntry['goldenBoot']) =>
    w
      ? {
          playerId: w.playerId.slice(0, 64),
          playerName: w.playerName.slice(0, 100),
          teamId: w.teamId.slice(0, 16),
          teamName: w.teamName.slice(0, 80),
          teamFlag: (w.teamFlag ?? '').slice(0, 16),
          value: w.value,
          secondaryValue: w.secondaryValue,
        }
      : null;

  const payload = stripUndefinedDeep({
    ownerUid: uid,
    id: safeId,
    slotId: entry.slotId.slice(0, 128),
    slotName: sanitizeSlotName(entry.slotName) || DEFAULT_SLOT_NAME,
    editionKey: entry.editionKey.slice(0, 120),
    championTeamId: entry.championTeamId.slice(0, 16),
    championName: entry.championName.slice(0, 80),
    championFlag: (entry.championFlag ?? '').slice(0, 16),
    runnerUpTeamId: entry.runnerUpTeamId ? entry.runnerUpTeamId.slice(0, 16) : null,
    runnerUpName: entry.runnerUpName ? entry.runnerUpName.slice(0, 80) : null,
    runnerUpFlag: entry.runnerUpFlag ? entry.runnerUpFlag.slice(0, 16) : null,
    thirdPlaceTeamId: entry.thirdPlaceTeamId ? entry.thirdPlaceTeamId.slice(0, 16) : null,
    thirdPlaceName: entry.thirdPlaceName ? entry.thirdPlaceName.slice(0, 80) : null,
    thirdPlaceFlag: entry.thirdPlaceFlag ? entry.thirdPlaceFlag.slice(0, 16) : null,
    goldenBoot: trimAward(entry.goldenBoot),
    topAssist: trimAward(entry.topAssist),
    bestPlayer: trimAward(entry.bestPlayer),
    totalMatchesPlayed: entry.totalMatchesPlayed,
    completedDay: entry.completedDay,
    completedDateLabel: entry.completedDateLabel.slice(0, 64),
    createdAt: serverTimestamp(),
  });

  try {
    await withTimeout(
      setDoc(docRef, payload),
      15000,
      'Gagal mengarsipkan Hall of Fame karena koneksi ke Firestore melebihi batas waktu.'
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, hofPath);
  }

  return {
    ...entry,
    id: safeId,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteFirestoreHallOfFameEntry(uid: string, entryId: string): Promise<void> {
  const hofPath = `users/${uid}/hallOfFame/${entryId}`;
  try {
    await withTimeout(
      deleteDoc(doc(db, 'users', uid, 'hallOfFame', entryId)),
      15000,
      'Gagal menghapus arsip karena koneksi ke Firestore melebihi batas waktu.'
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, hofPath);
  }
}

export async function saveFirestoreTournamentChanges(params: {
  session: FirestoreTournamentSession;
  nextState: TournamentState;
  addedSnapshots?: RankingSnapshot[];
  prependedNotifications?: NotificationItem[];
  replaceAllSnapshots?: RankingSnapshot[];
  replaceAllNotifications?: NotificationItem[];
  awaitServerAck?: boolean;
  onCommitPromise?: (promise: Promise<void>) => void;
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
  const paths = getSlotPaths(uid, session.slotId);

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

  const updateFields = buildTournamentUpdateFields(
    nextState,
    matchDiff.chunks.length,
    nextRankingChunkCount,
    totalRankingSnapshots,
    session.slotName
  );

  batch.update(paths.tournamentRef, {
    ...updateFields,
    updatedAt: serverTimestamp(),
  });

  for (const idx of matchDiff.dirtyIndices) {
    const chunkRef = paths.matchChunkDoc(`chunk_${idx}`);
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
    batch.delete(paths.matchChunkDoc(`chunk_${idx}`));
  }

  for (const idx of rankingDiff.dirtyIndices) {
    const chunkRef = paths.rankingChunkDoc(`chunk_${idx}`);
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
    batch.delete(paths.rankingChunkDoc(`chunk_${idx}`));
  }

  const notificationsChanged =
    params.replaceAllNotifications !== undefined ||
    (params.prependedNotifications !== undefined && params.prependedNotifications.length > 0) ||
    !session.hasNotificationDoc;

  if (notificationsChanged) {
    const cleanItems = stripUndefinedDeep(nextNotifications);
    if (session.hasNotificationDoc) {
      batch.update(paths.notifRef, {
        items: cleanItems,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(paths.notifRef, {
        ownerUid: uid,
        items: cleanItems,
        updatedAt: serverTimestamp(),
      });
    }
  }

  const commitPromise = batch.commit().catch((err) => {
    handleFirestoreError(err, OperationType.WRITE, paths.tournamentPath);
  });

  if (params.onCommitPromise) {
    params.onCommitPromise(commitPromise);
  }

  if (params.awaitServerAck !== false) {
    await commitPromise;
  }

  return {
    uid,
    slotId: paths.slotId,
    slotName: session.slotName,
    state: nextState,
    notifications: nextNotifications,
    snapshots: nextSnapshots,
    snapshotsLoaded: params.replaceAllSnapshots ? true : session.snapshotsLoaded,
    fromCache: params.awaitServerAck === false ? session.fromCache : false,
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
  session: FirestoreTournamentSession,
  options?: { awaitServerAck?: boolean; onCommitPromise?: (promise: Promise<void>) => void }
): Promise<FirestoreTournamentSession> {
  const nextNotifications = session.notifications.map((n) => ({ ...n, read: true }));
  const paths = getSlotPaths(session.uid, session.slotId);
  const cleanItems = stripUndefinedDeep(nextNotifications);

  const writePromise = (
    session.hasNotificationDoc
      ? updateDoc(paths.notifRef, {
          items: cleanItems,
          updatedAt: serverTimestamp(),
        })
      : setDoc(paths.notifRef, {
          ownerUid: session.uid,
          items: cleanItems,
          updatedAt: serverTimestamp(),
        })
  ).catch((err) => {
    handleFirestoreError(err, OperationType.UPDATE, paths.notifPath);
  });

  if (options?.onCommitPromise) {
    options.onCommitPromise(writePromise);
  }

  if (options?.awaitServerAck !== false) {
    await writePromise;
  }

  return {
    ...session,
    notifications: nextNotifications,
    hasNotificationDoc: true,
  };
}
