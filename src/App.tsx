import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bell,
  CalendarDays,
  Globe2,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { AuthView, type AuthenticatedUser } from './components/AuthView';
import {
  buildHallOfFameEditionKey,
  buildHallOfFameEntry,
  type HallOfFameEntry,
} from './engine/awards';
import { formatIndonesianDate, getWeekIndex } from './engine/calendar';
import type {
  Confederation,
  Match,
  NotificationItem,
  RankingSnapshot,
  TournamentState,
} from './engine/types';
import type { FirestoreTournamentSession } from './lib/firestoreTournamentStore';
import {
  buildTournamentSlotSummary,
  DEFAULT_SLOT_ID,
  DEFAULT_SLOT_NAME,
  type TournamentSlotSummary,
} from './lib/tournamentPersistence';

const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const CalendarView = lazy(() =>
  import('./components/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const QualificationView = lazy(() =>
  import('./components/QualificationView').then((m) => ({ default: m.QualificationView }))
);
const WorldCupDrawView = lazy(() =>
  import('./components/WorldCupDrawView').then((m) => ({ default: m.WorldCupDrawView }))
);
const WorldCupTournamentView = lazy(() =>
  import('./components/WorldCupTournamentView').then((m) => ({ default: m.WorldCupTournamentView }))
);
const RankingsHistoryView = lazy(() =>
  import('./components/RankingsHistoryView').then((m) => ({ default: m.RankingsHistoryView }))
);
const ArchiveAndSlotsView = lazy(() =>
  import('./components/ArchiveAndSlotsView').then((m) => ({ default: m.ArchiveAndSlotsView }))
);
const MatchDetailModal = lazy(() =>
  import('./components/MatchDetailModal').then((m) => ({ default: m.MatchDetailModal }))
);
const NotificationDrawer = lazy(() =>
  import('./components/NotificationDrawer').then((m) => ({ default: m.NotificationDrawer }))
);

let enginePromise: Promise<typeof import('./engine/qualificationSystem')> | null = null;
function loadQualificationEngine() {
  if (!enginePromise) {
    enginePromise = import('./engine/qualificationSystem');
  }
  return enginePromise;
}

let firebaseAuthPromise: Promise<typeof import('./lib/firebaseAuth')> | null = null;
function loadFirebaseAuth() {
  if (!firebaseAuthPromise) {
    firebaseAuthPromise = import('./lib/firebaseAuth');
  }
  return firebaseAuthPromise;
}

let firestoreStorePromise: Promise<typeof import('./lib/firestoreTournamentStore')> | null = null;
function loadFirestoreStore() {
  if (!firestoreStorePromise) {
    firestoreStorePromise = import('./lib/firestoreTournamentStore');
  }
  return firestoreStorePromise;
}

type ActiveTab = 'DASHBOARD' | 'CALENDAR' | 'QUALIFICATION' | 'DRAW' | 'WORLDCUP' | 'RANKINGS' | 'ARCHIVE';
type AuthMode = 'LOADING' | 'FIREBASE' | 'LOCAL' | 'NONE';

const LOCAL_TOKEN_KEY = 'wc2026_local_token';
const LOCAL_USER_KEY = 'wc2026_local_user';
const FIREBASE_AUTH_HINT_KEY = 'wc2026_firebase_hint';
const ACTIVE_SLOT_KEY = 'wc2026_active_slot';

function readSavedSlotId(): string {
  try {
    return window.localStorage.getItem(ACTIVE_SLOT_KEY) || DEFAULT_SLOT_ID;
  } catch {
    return DEFAULT_SLOT_ID;
  }
}

function writeSavedSlotId(slotId: string): void {
  try {
    window.localStorage.setItem(ACTIVE_SLOT_KEY, slotId);
  } catch {
    // Ignore storage errors
  }
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Permintaan ke server melampaui batas waktu. Periksa koneksi lalu coba lagi.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

function formatFirestoreUserError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  if (err.message.startsWith('{')) return fallback;
  return err.message;
}

function readInitialAuthState(): {
  authMode: AuthMode;
  authToken: string | null;
  authUser: AuthenticatedUser | null;
} {
  try {
    const savedToken = window.localStorage.getItem(LOCAL_TOKEN_KEY);
    const savedUserRaw = window.localStorage.getItem(LOCAL_USER_KEY);
    if (savedToken && savedUserRaw) {
      const parsedUser = JSON.parse(savedUserRaw) as AuthenticatedUser;
      if (parsedUser?.id && parsedUser?.email) {
        return { authMode: 'LOCAL', authToken: savedToken, authUser: parsedUser };
      }
    }
    if (window.localStorage.getItem(FIREBASE_AUTH_HINT_KEY) === '1') {
      return { authMode: 'LOADING', authToken: null, authUser: null };
    }
  } catch {
    // Ignore storage errors
  }
  return { authMode: 'NONE', authToken: null, authUser: null };
}

function TabSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-52 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
        <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
        <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
        <div className="h-24 animate-pulse rounded-xl bg-slate-200" />
      </div>
    </div>
  );
}

export default function App() {
  const initialAuth = useMemo(() => readInitialAuthState(), []);
  const [authMode, setAuthMode] = useState<AuthMode>(initialAuth.authMode);
  const [authToken, setAuthToken] = useState<string | null>(initialAuth.authToken);
  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(initialAuth.authUser);
  const [firebaseSession, setFirebaseSession] = useState<FirestoreTournamentSession | null>(null);
  const [activeSlotId, setActiveSlotId] = useState<string>(() => readSavedSlotId());
  const [activeSlotName, setActiveSlotName] = useState<string>(DEFAULT_SLOT_NAME);
  const [slots, setSlots] = useState<TournamentSlotSummary[]>([]);
  const [hallOfFame, setHallOfFame] = useState<HallOfFameEntry[]>([]);
  const [state, setState] = useState<TournamentState | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [dbStats, setDbStats] = useState({ totalStoredMatches: 0, totalRankingSnapshots: 0 });
  const [activeTab, setActiveTab] = useState<ActiveTab>('DASHBOARD');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [toast, setToast] = useState<NotificationItem | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadingFirebaseUidRef = useRef<string | null>(null);
  const mutationVersionRef = useRef<number>(0);
  const syncEpochRef = useRef<number>(0);
  const firebaseSessionRef = useRef<FirestoreTournamentSession | null>(null);
  const persistedSessionRef = useRef<FirestoreTournamentSession | null>(null);
  const firestoreSyncChainRef = useRef<Promise<void>>(Promise.resolve());
  const hallOfFameRef = useRef<HallOfFameEntry[]>([]);

  useEffect(() => {
    hallOfFameRef.current = hallOfFame;
  }, [hallOfFame]);

  const setActiveFirebaseSession = useCallback(
    (session: FirestoreTournamentSession | null, syncPersisted = false) => {
      firebaseSessionRef.current = session;
      if (syncPersisted) {
        persistedSessionRef.current = session;
      }
      setFirebaseSession(session);
    },
    []
  );

  const handleSessionExpired = useCallback(() => {
    mutationVersionRef.current += 1;
    syncEpochRef.current += 1;
    firebaseSessionRef.current = null;
    persistedSessionRef.current = null;
    firestoreSyncChainRef.current = Promise.resolve();
    try {
      window.localStorage.removeItem(LOCAL_TOKEN_KEY);
      window.localStorage.removeItem(LOCAL_USER_KEY);
      window.localStorage.removeItem(FIREBASE_AUTH_HINT_KEY);
    } catch {
      // Ignore storage errors
    }
    setAuthMode('NONE');
    setAuthToken(null);
    setAuthUser(null);
    setFirebaseSession(null);
    setSlots([]);
    setHallOfFame([]);
    setState(null);
    setNotifications([]);
    setSelectedMatch(null);
    setDrawerOpen(false);
  }, []);

  const loadLocalState = useCallback(
    async (token: string, targetSlotId?: string) => {
      const slotToLoad = targetSlotId ?? readSavedSlotId();
      try {
        const res = await fetchWithTimeout(`/api/state?slotId=${encodeURIComponent(slotToLoad)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          handleSessionExpired();
          return;
        }
        if (!res.ok) throw new Error('Gagal memuat data turnamen');
        const data = await res.json();
        const resolvedSlotId = data.slotId || slotToLoad;
        const resolvedSlotName = data.slotName || DEFAULT_SLOT_NAME;
        writeSavedSlotId(resolvedSlotId);
        setActiveSlotId(resolvedSlotId);
        setActiveSlotName(resolvedSlotName);
        setState(data.state);
        setNotifications(data.notifications ?? []);
        setDbStats(data.dbStats ?? { totalStoredMatches: 0, totalRankingSnapshots: 0 });
        if (Array.isArray(data.slots)) setSlots(data.slots);
        if (Array.isArray(data.hallOfFame)) setHallOfFame(data.hallOfFame);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan memuat simulasi');
      }
    },
    [handleSessionExpired]
  );

  const syncSlotSummaryInList = useCallback(
    (slotId: string, slotName: string, nextState: TournamentState) => {
      const updatedSummary = buildTournamentSlotSummary({
        slotId,
        slotName,
        state: nextState,
      });
      setSlots((prev) => {
        const idx = prev.findIndex((s) => s.slotId === slotId);
        if (idx === -1) return [updatedSummary, ...prev];
        const next = [...prev];
        next[idx] = { ...prev[idx], ...updatedSummary };
        return next;
      });
    },
    []
  );

  const activateFirebaseUser = useCallback(
    async (user: AuthenticatedUser, targetSlotId?: string) => {
      const requestedSlot = targetSlotId ?? readSavedSlotId();
      const loadKey = `${user.id}:${requestedSlot}`;
      if (!targetSlotId && loadingFirebaseUidRef.current === loadKey) return;
      loadingFirebaseUidRef.current = loadKey;
      const loadVersion = mutationVersionRef.current;
      setErrorMsg(null);
      try {
        window.localStorage.removeItem(LOCAL_TOKEN_KEY);
        window.localStorage.removeItem(LOCAL_USER_KEY);
        window.localStorage.setItem(FIREBASE_AUTH_HINT_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      setAuthMode('FIREBASE');
      setAuthToken(null);
      setAuthUser(user);

      void loadQualificationEngine();

      try {
        const {
          listFirestoreHallOfFame,
          listFirestoreSlots,
          loadOrCreateFirestoreTournament,
        } = await loadFirestoreStore();

        const [session, loadedSlots, loadedHof] = await Promise.all([
          loadOrCreateFirestoreTournament(
            { uid: user.id, name: user.name, email: user.email },
            { slotId: requestedSlot }
          ),
          listFirestoreSlots(user.id).catch(() => [] as TournamentSlotSummary[]),
          listFirestoreHallOfFame(user.id).catch(() => [] as HallOfFameEntry[]),
        ]);
        if (mutationVersionRef.current !== loadVersion) return;

        syncEpochRef.current += 1;
        firestoreSyncChainRef.current = Promise.resolve();
        writeSavedSlotId(session.slotId);
        setActiveSlotId(session.slotId);
        setActiveSlotName(session.slotName);
        setActiveFirebaseSession(session, true);
        setState(session.state);
        setNotifications(session.notifications);
        setDbStats(session.dbStats);
        setHallOfFame(loadedHof);
        if (loadedSlots.length > 0) {
          setSlots(loadedSlots);
        } else {
          setSlots([
            buildTournamentSlotSummary({
              slotId: session.slotId,
              slotName: session.slotName,
              state: session.state,
            }),
          ]);
        }

        if (session.fromCache) {
          void Promise.all([
            loadOrCreateFirestoreTournament(
              { uid: user.id, name: user.name, email: user.email },
              { slotId: session.slotId, forceServer: true }
            ),
            listFirestoreSlots(user.id).catch(() => [] as TournamentSlotSummary[]),
            listFirestoreHallOfFame(user.id).catch(() => [] as HallOfFameEntry[]),
          ])
            .then(([freshSession, freshSlots, freshHof]) => {
              if (mutationVersionRef.current !== loadVersion) return;
              const prev = firebaseSessionRef.current;
              const resolvedSession =
                prev &&
                prev.uid === freshSession.uid &&
                prev.slotId === freshSession.slotId &&
                prev.snapshotsLoaded &&
                prev.rankingChunkCount === freshSession.rankingChunkCount
                  ? {
                      ...freshSession,
                      snapshots: prev.snapshots,
                      snapshotsLoaded: true,
                      dbStats: {
                        ...freshSession.dbStats,
                        totalRankingSnapshots:
                          prev.snapshots.length || freshSession.dbStats.totalRankingSnapshots,
                      },
                    }
                  : freshSession;
              setActiveFirebaseSession(resolvedSession, true);
              setActiveSlotId(resolvedSession.slotId);
              setActiveSlotName(resolvedSession.slotName);
              setState(resolvedSession.state);
              setNotifications(resolvedSession.notifications);
              setDbStats(resolvedSession.dbStats);
              if (freshSlots.length > 0) setSlots(freshSlots);
              if (freshHof.length > 0) setHallOfFame(freshHof);
            })
            .catch(() => {});
        }
      } catch (err) {
        setErrorMsg(
          formatFirestoreUserError(
            err,
            'Gagal memuat data turnamen dari Cloud Firestore. Pastikan akun Gmail terverifikasi.'
          )
        );
      } finally {
        if (loadingFirebaseUidRef.current === loadKey) {
          loadingFirebaseUidRef.current = null;
        }
      }
    },
    [setActiveFirebaseSession]
  );

  useEffect(() => {
    if (initialAuth.authMode === 'LOCAL') return;

    let active = true;
    let unsubscribe: (() => void) | null = null;

    const initFirebaseListener = () => {
      if (initialAuth.authMode === 'LOADING') {
        void loadFirestoreStore();
        void loadQualificationEngine();
      }
      void loadFirebaseAuth().then(({ subscribeFirebaseAuth }) => {
        if (!active) return;
        unsubscribe = subscribeFirebaseAuth((fbUser) => {
          if (!active) return;
          if (fbUser && fbUser.email && fbUser.emailVerified) {
            void activateFirebaseUser({
              id: fbUser.uid,
              name: fbUser.displayName || fbUser.email.split('@')[0],
              email: fbUser.email,
            });
            return;
          }

          try {
            window.localStorage.removeItem(FIREBASE_AUTH_HINT_KEY);
          } catch {
            // Ignore storage errors
          }

          setAuthMode((prev) => (prev === 'LOCAL' ? prev : 'NONE'));
        });
      });
    };

    if (initialAuth.authMode === 'LOADING') {
      initFirebaseListener();
      return () => {
        active = false;
        unsubscribe?.();
      };
    }

    const timer = window.setTimeout(initFirebaseListener, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
      unsubscribe?.();
    };
  }, [activateFirebaseUser, initialAuth.authMode]);

  useEffect(() => {
    if (authMode !== 'LOCAL' || !authToken) return;
    loadLocalState(authToken);
  }, [authMode, authToken, loadLocalState]);

  // Lazy-load ranking history chunks on demand or quietly in the background after initial paint
  useEffect(() => {
    const current = firebaseSessionRef.current;
    if (authMode !== 'FIREBASE' || !current || current.snapshotsLoaded) return;
    let cancelled = false;
    const targetEpoch = syncEpochRef.current;

    const triggerLoad = () => {
      const targetSession = firebaseSessionRef.current;
      if (!targetSession || targetSession.snapshotsLoaded) return;
      void loadFirestoreStore()
        .then(({ ensureFirestoreSnapshotsLoaded }) => ensureFirestoreSnapshotsLoaded(targetSession))
        .then((loaded) => {
          if (cancelled || syncEpochRef.current !== targetEpoch) return;
          if (
            persistedSessionRef.current &&
            persistedSessionRef.current.uid === loaded.uid &&
            persistedSessionRef.current.slotId === loaded.slotId &&
            !persistedSessionRef.current.snapshotsLoaded
          ) {
            persistedSessionRef.current = {
              ...persistedSessionRef.current,
              snapshots: loaded.snapshots,
              snapshotsLoaded: true,
              dbStats: loaded.dbStats,
            };
          }
          if (
            firebaseSessionRef.current &&
            firebaseSessionRef.current.uid === loaded.uid &&
            firebaseSessionRef.current.slotId === loaded.slotId &&
            !firebaseSessionRef.current.snapshotsLoaded
          ) {
            firebaseSessionRef.current = {
              ...firebaseSessionRef.current,
              snapshots: loaded.snapshots,
              snapshotsLoaded: true,
              dbStats: loaded.dbStats,
            };
          }
          setFirebaseSession((prev) =>
            prev && prev.uid === loaded.uid && prev.slotId === loaded.slotId && !prev.snapshotsLoaded
              ? {
                  ...prev,
                  snapshots: loaded.snapshots,
                  snapshotsLoaded: true,
                  dbStats: loaded.dbStats,
                }
              : prev
          );
        })
        .catch(() => {});
    };

    if (activeTab === 'RANKINGS') {
      triggerLoad();
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(triggerLoad, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authMode, activeTab, firebaseSession?.uid, firebaseSession?.slotId, firebaseSession?.snapshotsLoaded]);

  const showWinnerToast = (newNotifs?: NotificationItem[]) => {
    if (!newNotifs || newNotifs.length === 0) return;
    setToast(newNotifs[0]);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const runFirestoreAction = async (
    actionType:
      | 'SIMULATE_DAY'
      | 'ADVANCE_DAY'
      | 'FAST_FORWARD'
      | 'QUAL_DRAW_START_ROUND1'
      | 'QUAL_DRAW_STEP'
      | 'QUAL_DRAW_COMPLETE'
      | 'QUAL_DRAW_COMPLETE_ALL'
      | 'WC_DRAW_STEP'
      | 'WC_DRAW_COMPLETE'
      | 'NOTIFICATIONS_READ'
      | 'RESET',
    payload?: {
      matchId?: string;
      mode?: 'TO_WORLD_CUP_DRAW' | 'TO_FINAL' | 'DAYS';
      days?: number;
      confederation?: Confederation;
      drawId?: string;
    }
  ): Promise<{ state: TournamentState } | null> => {
    const initialSession = firebaseSessionRef.current;
    if (!initialSession) return null;

    mutationVersionRef.current += 1;
    setBusy(true);
    setErrorMsg(null);

    try {
      const storePromise = loadFirestoreStore();
      if (actionType === 'NOTIFICATIONS_READ') {
        const latestSession = firebaseSessionRef.current;
        if (!latestSession) return null;
        const optimisticNotifs = latestSession.notifications.map((n) => ({ ...n, read: true }));
        const optimisticSession: FirestoreTournamentSession = {
          ...latestSession,
          notifications: optimisticNotifs,
        };
        firebaseSessionRef.current = optimisticSession;
        setFirebaseSession(optimisticSession);
        setNotifications(optimisticNotifs);

        const syncEpoch = syncEpochRef.current;
        const targetSlotId = optimisticSession.slotId;
        firestoreSyncChainRef.current = firestoreSyncChainRef.current
          .catch(() => {})
          .then(async () => {
            if (syncEpochRef.current !== syncEpoch) return;
            const baseSession = persistedSessionRef.current;
            if (!baseSession || baseSession.slotId !== targetSlotId) return;
            const { markFirestoreNotificationsRead } = await storePromise;
            const persisted = await markFirestoreNotificationsRead(baseSession, {
              awaitServerAck: false,
              onCommitPromise: (commitPromise) => {
                void commitPromise.catch((err) => {
                  console.error('Background notification sync error:', err);
                });
              },
            });
            if (syncEpochRef.current === syncEpoch) {
              persistedSessionRef.current = persisted;
            }
          });

        return { state: optimisticSession.state };
      }

      const [
        { saveFirestoreTournamentChanges, recordFirestoreHallOfFameEntry },
        {
          advanceSimulationDay,
          createInitialTournamentState,
          executeAllQualificationDraws,
          executeQualificationDrawStep,
          executeWorldCupDrawStep,
          fastForwardSimulation,
          simulateMatchesForCurrentDay,
          startRound1VisualRedraw,
        },
      ] = await Promise.all([storePromise, loadQualificationEngine()]);

      const prevSession = firebaseSessionRef.current;
      if (!prevSession) return null;

      if (
        actionType === 'SIMULATE_DAY' &&
        payload?.matchId &&
        !prevSession.state.matches.some(
          (m) => !m.played && m.simDay === prevSession.state.currentDay && m.id === payload.matchId
        )
      ) {
        return { state: prevSession.state };
      }

      let nextState = prevSession.state;
      let addedSnapshots: RankingSnapshot[] = [];
      let newNotifications: NotificationItem[] = [];
      let replaceAllSnapshots: RankingSnapshot[] | undefined;
      let replaceAllNotifications: NotificationItem[] | undefined;

      if (actionType === 'SIMULATE_DAY') {
        const res = simulateMatchesForCurrentDay(prevSession.state, {
          matchId: payload?.matchId,
        });
        nextState = res.nextState;
        newNotifications = res.newNotifications;
      } else if (actionType === 'ADVANCE_DAY') {
        let working = prevSession.state;
        let simNotifs: NotificationItem[] = [];
        if (
          !working.dayMatchesCompleted &&
          working.matches.some((m) => !m.played && m.simDay === working.currentDay)
        ) {
          const simRes = simulateMatchesForCurrentDay(working);
          working = simRes.nextState;
          simNotifs = simRes.newNotifications;
        }
        const advRes = advanceSimulationDay(working);
        nextState = advRes.nextState;
        addedSnapshots = advRes.snapshots;
        newNotifications = [...advRes.newNotifications, ...simNotifs];
      } else if (actionType === 'FAST_FORWARD') {
        const res = fastForwardSimulation(prevSession.state, {
          mode: payload?.mode ?? 'DAYS',
          days: payload?.days ?? 5,
        });
        nextState = res.nextState;
        addedSnapshots = res.snapshots;
        newNotifications = res.newNotifications.slice(0, 40);
      } else if (actionType === 'QUAL_DRAW_START_ROUND1') {
        nextState = payload?.confederation
          ? startRound1VisualRedraw(prevSession.state, payload.confederation)
          : prevSession.state;
      } else if (actionType === 'QUAL_DRAW_STEP') {
        const targetId = payload?.drawId ?? prevSession.state.pendingQualDraws[0]?.id ?? '';
        const res = executeQualificationDrawStep(prevSession.state, targetId, false);
        nextState = res.nextState;
        newNotifications = res.newNotifications;
      } else if (actionType === 'QUAL_DRAW_COMPLETE') {
        const targetId = payload?.drawId ?? prevSession.state.pendingQualDraws[0]?.id ?? '';
        const res = executeQualificationDrawStep(prevSession.state, targetId, true);
        nextState = res.nextState;
        newNotifications = res.newNotifications;
      } else if (actionType === 'QUAL_DRAW_COMPLETE_ALL') {
        const res = executeAllQualificationDraws(prevSession.state);
        nextState = res.nextState;
        newNotifications = res.newNotifications;
      } else if (actionType === 'WC_DRAW_STEP') {
        const res = executeWorldCupDrawStep(prevSession.state, false);
        nextState = res.nextState;
        newNotifications = res.newNotifications;
      } else if (actionType === 'WC_DRAW_COMPLETE') {
        const res = executeWorldCupDrawStep(prevSession.state, true);
        nextState = res.nextState;
        newNotifications = res.newNotifications;
      } else if (actionType === 'RESET') {
        const { state: resetState, initialSnapshots } = createInitialTournamentState();
        nextState = resetState;
        replaceAllSnapshots = initialSnapshots;
        replaceAllNotifications = [];
      }

      const optimisticNotifs = (
        replaceAllNotifications
          ? replaceAllNotifications
          : newNotifications.length > 0
            ? [...newNotifications, ...prevSession.notifications]
            : prevSession.notifications
      ).slice(0, 60);

      const hasSnapshotChanges = Boolean(replaceAllSnapshots) || addedSnapshots.length > 0;
      const optimisticSnapshots = replaceAllSnapshots
        ? replaceAllSnapshots
        : addedSnapshots.length > 0
          ? [...prevSession.snapshots, ...addedSnapshots]
          : prevSession.snapshots;
      const optimisticSnapCount = hasSnapshotChanges
        ? replaceAllSnapshots
          ? replaceAllSnapshots.length
          : prevSession.dbStats.totalRankingSnapshots + addedSnapshots.length
        : prevSession.dbStats.totalRankingSnapshots;

      const optimisticSession: FirestoreTournamentSession = {
        ...prevSession,
        state: nextState,
        notifications: optimisticNotifs,
        snapshots: optimisticSnapshots,
        snapshotsLoaded: replaceAllSnapshots ? true : prevSession.snapshotsLoaded,
        dbStats: {
          totalStoredMatches: nextState.matches.filter((m) => m.played).length,
          totalRankingSnapshots: optimisticSnapCount,
        },
      };

      // Update UI & latest session ref synchronously so buttons unlock right away
      firebaseSessionRef.current = optimisticSession;
      setFirebaseSession(optimisticSession);
      setState(nextState);
      setNotifications(optimisticNotifs);
      setDbStats(optimisticSession.dbStats);
      syncSlotSummaryInList(optimisticSession.slotId, optimisticSession.slotName, nextState);
      showWinnerToast(newNotifications.slice(0, 10));

      // Queue Firestore write sequentially against IndexedDB local cache without blocking busy
      const syncEpoch = syncEpochRef.current;
      const targetSlotId = optimisticSession.slotId;
      firestoreSyncChainRef.current = firestoreSyncChainRef.current
        .catch(() => {})
        .then(async () => {
          if (syncEpochRef.current !== syncEpoch) return;
          const baseSession = persistedSessionRef.current;
          if (!baseSession || baseSession.slotId !== targetSlotId) return;

          const persisted = await saveFirestoreTournamentChanges({
            session: baseSession,
            nextState,
            addedSnapshots,
            prependedNotifications: newNotifications,
            replaceAllSnapshots,
            replaceAllNotifications,
            awaitServerAck: false,
            onCommitPromise: (commitPromise) => {
              void commitPromise.catch((commitErr) => {
                console.error('Background Firestore commit failed:', commitErr);
                if (syncEpochRef.current === syncEpoch) {
                  setErrorMsg(
                    'Perubahan disimpan di perangkat, tetapi sinkronisasi Cloud Firestore tertunda. Periksa jaringan lalu muat ulang jika perlu.'
                  );
                }
              });
            },
          });

          if (syncEpochRef.current !== syncEpoch) return;
          persistedSessionRef.current = persisted;

          const latest = firebaseSessionRef.current;
          if (latest && latest.uid === persisted.uid && latest.slotId === persisted.slotId) {
            const mergedSession: FirestoreTournamentSession = {
              ...latest,
              snapshots: persisted.snapshotsLoaded ? persisted.snapshots : latest.snapshots,
              snapshotsLoaded: latest.snapshotsLoaded || persisted.snapshotsLoaded,
              matchChunkCount: persisted.matchChunkCount,
              rankingChunkCount: persisted.rankingChunkCount,
              hasNotificationDoc: persisted.hasNotificationDoc,
              dbStats: {
                ...latest.dbStats,
                totalRankingSnapshots: persisted.snapshotsLoaded
                  ? persisted.dbStats.totalRankingSnapshots
                  : latest.dbStats.totalRankingSnapshots,
              },
            };
            firebaseSessionRef.current = mergedSession;
            setFirebaseSession(mergedSession);
            setDbStats(mergedSession.dbStats);
          }
        })
        .catch((err) => {
          console.error('Background Firestore sync queue error:', err);
          if (syncEpochRef.current === syncEpoch) {
            setErrorMsg(
              formatFirestoreUserError(
                err,
                'Gagal sinkronisasi ke Cloud Firestore. Progres terbaru tetap aman di perangkat.'
              )
            );
          }
        });

      if (nextState.phase === 'COMPLETED' && nextState.championTeamId) {
        const editionKey = buildHallOfFameEditionKey(optimisticSession.slotId, nextState);
        const alreadySaved = hallOfFameRef.current.some((e) => e.editionKey === editionKey);
        if (!alreadySaved) {
          const entry = buildHallOfFameEntry({
            id: `hof_${editionKey}`,
            slotId: optimisticSession.slotId,
            slotName: optimisticSession.slotName,
            state: nextState,
          });
          if (entry) {
            void recordFirestoreHallOfFameEntry(optimisticSession.uid, entry)
              .then((savedEntry) => {
                setHallOfFame((prev) =>
                  prev.some((x) => x.id === savedEntry.id) ? prev : [savedEntry, ...prev]
                );
              })
              .catch((hofErr) => {
                console.error('Background Hall of Fame archive error:', hofErr);
              });
          }
        }
      }

      return { state: nextState };
    } catch (err) {
      setErrorMsg(
        formatFirestoreUserError(err, 'Gagal menjalankan simulasi. Coba lagi.')
      );
      return null;
    } finally {
      setBusy(false);
    }
  };

  const postLocalAction = async (url: string, body?: object) => {
    if (!authToken) return null;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'x-slot-id': activeSlotId,
        },
        body: JSON.stringify({ ...(body ?? {}), slotId: activeSlotId }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return null;
      }
      if (!res.ok) throw new Error('Gagal menjalankan aksi simulasi');
      const data = await res.json();
      setState(data.state);
      if (data.notifications) setNotifications(data.notifications);
      if (data.dbStats) setDbStats(data.dbStats);
      if (Array.isArray(data.hallOfFame)) setHallOfFame(data.hallOfFame);
      if (Array.isArray(data.slots)) {
        setSlots(data.slots);
      } else if (data.state) {
        syncSlotSummaryInList(data.slotId || activeSlotId, data.slotName || activeSlotName, data.state);
      }
      showWinnerToast(data.newNotifications);
      return data;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kesalahan jaringan');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const dispatchAction = async (
    actionType: Parameters<typeof runFirestoreAction>[0],
    url: string,
    body?: object
  ) => {
    if (authMode === 'FIREBASE') {
      return runFirestoreAction(actionType, body as Parameters<typeof runFirestoreAction>[1]);
    }
    return postLocalAction(url, body);
  };

  const handleCreateSlot = async (name: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (authMode === 'FIREBASE' && authUser) {
        await Promise.race([
          firestoreSyncChainRef.current.catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]);
        const { createFirestoreSlot } = await loadFirestoreStore();
        const { session, slot } = await createFirestoreSlot(
          { uid: authUser.id, name: authUser.name, email: authUser.email },
          name
        );
        mutationVersionRef.current += 1;
        syncEpochRef.current += 1;
        firestoreSyncChainRef.current = Promise.resolve();
        writeSavedSlotId(session.slotId);
        setActiveSlotId(session.slotId);
        setActiveSlotName(session.slotName);
        setActiveFirebaseSession(session, true);
        setState(session.state);
        setNotifications(session.notifications);
        setDbStats(session.dbStats);
        setSlots((prev) => [...prev, slot]);
        return;
      }
      if (authToken) {
        const res = await fetchWithTimeout('/api/slots', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ name }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal membuat slot baru');
        writeSavedSlotId(data.slot.slotId);
        setActiveSlotId(data.slot.slotId);
        setActiveSlotName(data.slot.slotName);
        setState(data.state);
        setNotifications(data.notifications ?? []);
        setDbStats(data.dbStats ?? { totalStoredMatches: 0, totalRankingSnapshots: 0 });
        if (Array.isArray(data.slots)) setSlots(data.slots);
      }
    } catch (err) {
      setErrorMsg(formatFirestoreUserError(err, 'Gagal membuat slot baru'));
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchSlot = async (slotId: string) => {
    if (slotId === activeSlotId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      mutationVersionRef.current += 1;
      if (authMode === 'FIREBASE' && authUser) {
        await Promise.race([
          firestoreSyncChainRef.current.catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]);
        const { loadOrCreateFirestoreTournament } = await loadFirestoreStore();
        const session = await loadOrCreateFirestoreTournament(
          { uid: authUser.id, name: authUser.name, email: authUser.email },
          { slotId }
        );
        syncEpochRef.current += 1;
        firestoreSyncChainRef.current = Promise.resolve();
        writeSavedSlotId(session.slotId);
        setActiveSlotId(session.slotId);
        setActiveSlotName(session.slotName);
        setActiveFirebaseSession(session, true);
        setState(session.state);
        setNotifications(session.notifications);
        setDbStats(session.dbStats);
        syncSlotSummaryInList(session.slotId, session.slotName, session.state);
        return;
      }
      if (authToken) {
        await loadLocalState(authToken, slotId);
      }
    } catch (err) {
      setErrorMsg(formatFirestoreUserError(err, 'Gagal mengganti slot aktif'));
    } finally {
      setBusy(false);
    }
  };

  const handleRenameSlot = async (slotId: string, name: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (authMode === 'FIREBASE' && authUser) {
        const { renameFirestoreSlot } = await loadFirestoreStore();
        const cleanName = await renameFirestoreSlot(authUser.id, slotId, name);
        setSlots((prev) => prev.map((s) => (s.slotId === slotId ? { ...s, slotName: cleanName } : s)));
        if (slotId === activeSlotId) {
          setActiveSlotName(cleanName);
          if (firebaseSessionRef.current) {
            firebaseSessionRef.current = { ...firebaseSessionRef.current, slotName: cleanName };
          }
          if (persistedSessionRef.current) {
            persistedSessionRef.current = { ...persistedSessionRef.current, slotName: cleanName };
          }
          setFirebaseSession((prev) => (prev ? { ...prev, slotName: cleanName } : prev));
        }
        return;
      }
      if (authToken) {
        const res = await fetchWithTimeout(`/api/slots/${encodeURIComponent(slotId)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ name }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal mengubah nama slot');
        if (Array.isArray(data.slots)) setSlots(data.slots);
        if (slotId === activeSlotId) setActiveSlotName(data.slotName);
      }
    } catch (err) {
      setErrorMsg(formatFirestoreUserError(err, 'Gagal mengubah nama slot'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (authMode === 'FIREBASE' && authUser) {
        await Promise.race([
          firestoreSyncChainRef.current.catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]);
        const { deleteFirestoreSlot, loadOrCreateFirestoreTournament } = await loadFirestoreStore();
        await deleteFirestoreSlot(authUser.id, slotId);
        const remaining = slots.filter((s) => s.slotId !== slotId);
        setSlots(remaining);
        if (slotId === activeSlotId && remaining[0]) {
          const fallback = remaining[0];
          const session = await loadOrCreateFirestoreTournament(
            { uid: authUser.id, name: authUser.name, email: authUser.email },
            { slotId: fallback.slotId }
          );
          syncEpochRef.current += 1;
          firestoreSyncChainRef.current = Promise.resolve();
          writeSavedSlotId(session.slotId);
          setActiveSlotId(session.slotId);
          setActiveSlotName(session.slotName);
          setActiveFirebaseSession(session, true);
          setState(session.state);
          setNotifications(session.notifications);
          setDbStats(session.dbStats);
        }
        return;
      }
      if (authToken) {
        const res = await fetchWithTimeout(`/api/slots/${encodeURIComponent(slotId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal menghapus slot');
        const remaining: TournamentSlotSummary[] = data.slots ?? [];
        setSlots(remaining);
        if (slotId === activeSlotId && remaining[0]) {
          await loadLocalState(authToken, remaining[0].slotId);
        }
      }
    } catch (err) {
      setErrorMsg(formatFirestoreUserError(err, 'Gagal menghapus slot'));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveCurrentEdition = async () => {
    if (!state || state.phase !== 'COMPLETED' || !state.championTeamId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (authMode === 'FIREBASE' && authUser) {
        const editionKey = buildHallOfFameEditionKey(activeSlotId, state);
        const entry = buildHallOfFameEntry({
          id: `hof_${editionKey}`,
          slotId: activeSlotId,
          slotName: activeSlotName,
          state,
        });
        if (!entry) return;
        const { recordFirestoreHallOfFameEntry } = await loadFirestoreStore();
        const saved = await recordFirestoreHallOfFameEntry(authUser.id, entry);
        setHallOfFame((prev) => (prev.some((e) => e.id === saved.id) ? prev : [saved, ...prev]));
        return;
      }
      if (authToken) {
        const res = await fetchWithTimeout('/api/hall-of-fame', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            'x-slot-id': activeSlotId,
          },
          body: JSON.stringify({ slotId: activeSlotId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal mengarsipkan ke Hall of Fame');
        if (Array.isArray(data.entries)) setHallOfFame(data.entries);
      }
    } catch (err) {
      setErrorMsg(formatFirestoreUserError(err, 'Gagal menyimpan Hall of Fame'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteHallOfFameEntry = async (entryId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      if (authMode === 'FIREBASE' && authUser) {
        const { deleteFirestoreHallOfFameEntry } = await loadFirestoreStore();
        await deleteFirestoreHallOfFameEntry(authUser.id, entryId);
        setHallOfFame((prev) => prev.filter((e) => e.id !== entryId));
        return;
      }
      if (authToken) {
        const res = await fetchWithTimeout(`/api/hall-of-fame/${encodeURIComponent(entryId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal menghapus arsip Hall of Fame');
        if (Array.isArray(data.entries)) setHallOfFame(data.entries);
      }
    } catch (err) {
      setErrorMsg(formatFirestoreUserError(err, 'Gagal menghapus arsip Hall of Fame'));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (authMode === 'LOCAL' && authToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // Ignore network errors during logout cleanup
      }
    }
    if (authMode === 'FIREBASE') {
      const { firebaseSignOut } = await loadFirebaseAuth();
      await firebaseSignOut().catch(() => {});
    }
    handleSessionExpired();
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingQualDrawsCount = state?.pendingQualDraws?.length ?? 0;
  const qualifiedCount = useMemo(
    () => (state ? Object.values(state.teams).filter((t) => t.qualifiedForWorldCup).length : 0),
    [state]
  );

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'CALENDAR', label: 'Kalender', icon: CalendarDays },
    { id: 'QUALIFICATION', label: 'Kualifikasi', icon: Globe2 },
    {
      id: 'DRAW',
      label: 'Pengundian',
      icon: Sparkles,
      count: pendingQualDrawsCount > 0 ? pendingQualDrawsCount : undefined,
    },
    { id: 'WORLDCUP', label: 'Piala Dunia', icon: Trophy },
    { id: 'RANKINGS', label: 'Peringkat & Histori', icon: BarChart3 },
    {
      id: 'ARCHIVE',
      label: 'Slot & Hall of Fame',
      icon: Archive,
      count: hallOfFame.length > 0 ? hallOfFame.length : undefined,
    },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Dashboard';

  if (authMode === 'LOADING') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="mt-4 text-xs font-medium text-slate-400">Memeriksa sesi &amp; memuat data turnamen...</p>
        </div>
      </div>
    );
  }

  if (authMode === 'NONE' || !authUser) {
    return (
      <AuthView
        onAuthenticated={(token, user) => {
          setErrorMsg(null);
          setActiveTab('DASHBOARD');
          try {
            window.localStorage.setItem(LOCAL_TOKEN_KEY, token);
            window.localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(user));
          } catch {
            // Ignore storage errors
          }
          syncEpochRef.current += 1;
          firestoreSyncChainRef.current = Promise.resolve();
          setActiveFirebaseSession(null, true);
          setAuthMode('LOCAL');
          setAuthToken(token);
          setAuthUser(user);
        }}
        onFirebaseAuthenticated={(user) => {
          setActiveTab('DASHBOARD');
          void activateFirebaseUser(user);
        }}
      />
    );
  }

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-slate-950 text-slate-200">
      <div>
        {/* Brand Lockup */}
        <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('DASHBOARD');
              setMobileSidebarOpen(false);
            }}
            className="flex items-center gap-3 text-left"
          >
            <div className="h-9 w-9 overflow-hidden rounded-lg border border-amber-400/40 bg-slate-900 shrink-0">
              <img
                src="/src/assets/images/trophy_crest_showcase_1796098490202.jpg"
                alt="Trofi FIFA 2026"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap">
                FIFA 2026 Simulator
              </p>
              <p className="text-[11px] text-slate-400 whitespace-nowrap">Turnamen Resmi 48 Tim</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Tutup navigasi samping"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Vertical Sidebar Tab List */}
        <nav className="space-y-1 px-3 py-5" aria-label="Navigasi Utama">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                      active ? 'text-emerald-100' : 'text-amber-400'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Tournament Progress + Account Card */}
      <div className="space-y-3 border-t border-slate-800/90 p-4">
        {state && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">Slot Piala Dunia</span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">{qualifiedCount} / 48</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((qualifiedCount / 48) * 100))}%` }}
              />
            </div>
            <p className="mt-2.5 font-mono text-[11px] text-slate-400 tabular-nums">
              {formatIndonesianDate(state.currentDay, true)} · Pekan ke-{getWeekIndex(state.currentDay)}
            </p>
          </div>
        )}

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{authUser.name}</p>
            <p className="truncate text-[11px] text-slate-400">{authUser.email}</p>
            <p className={`mt-1 text-[10px] font-medium ${authMode === 'FIREBASE' ? 'text-emerald-400' : 'text-amber-400'}`}>
              {authMode === 'FIREBASE' ? 'Tersinkron ke Cloud Firestore' : 'Penyimpanan Lokal Sementara'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100/70 text-slate-900">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden w-68 shrink-0 border-r border-slate-800 lg:sticky lg:top-0 lg:block lg:h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 border-r border-slate-800 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Context Header (Zero Top Tabs) */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Buka menu samping"
                className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="hidden shrink-0 sm:inline">FIFA 2026 Simulator</span>
                  <span className="hidden shrink-0 sm:inline" aria-hidden="true">
                    /
                  </span>
                  <span className="truncate font-semibold text-slate-900">{activeNavLabel}</span>
                  {state && (
                    <>
                      <span className="hidden shrink-0 md:inline" aria-hidden="true">
                        ·
                      </span>
                      <span className="hidden truncate font-mono text-[11px] text-slate-500 tabular-nums md:inline">
                        {formatIndonesianDate(state.currentDay, true)} (Pekan ke-{getWeekIndex(state.currentDay)})
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('ARCHIVE')}
                title="Kelola Slot Simpanan & Hall of Fame"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 sm:px-3"
              >
                <Layers className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="max-w-[92px] truncate sm:max-w-[140px]">{activeSlotName}</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={`Buka notifikasi pemenang (${unreadCount} belum dibaca)`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-100 sm:gap-2 sm:px-3.5"
              >
                <Bell className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Notifikasi</span>
                {unreadCount > 0 && <span className="font-mono tabular-nums">({unreadCount})</span>}
              </button>
            </div>
          </div>
        </header>

        {/* Winner Notification Toast Banner */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-4 bottom-4 z-40 w-full max-w-md rounded-xl border border-slate-200 bg-slate-950 p-4 text-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium text-emerald-400">
                  Notifikasi Hasil Simulasi · {formatIndonesianDate(toast.simDay, true)} (Hari ke-{toast.simDay})
                </p>
                <p className="mt-0.5 font-display text-sm font-bold text-white">{toast.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Tutup notifikasi"
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {errorMsg && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              <span className="min-w-0 flex-1 break-words">{errorMsg}</span>
              <div className="flex shrink-0 items-center gap-2">
                {!state && authMode === 'FIREBASE' && authUser && (
                  <button
                    type="button"
                    onClick={() => void activateFirebaseUser(authUser)}
                    className="rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    Coba Lagi
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  aria-label="Tutup pesan kesalahan"
                  className="rounded p-1 text-rose-600 hover:bg-rose-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {!state ? (
            <TabSkeleton />
          ) : (
            <Suspense fallback={<TabSkeleton />}>
              {activeTab === 'DASHBOARD' && (
                <DashboardView
                  state={state}
                  dbStats={dbStats}
                  isCloudStorage={authMode === 'FIREBASE'}
                  busy={busy}
                  onStartOrSimulateDay={() => dispatchAction('SIMULATE_DAY', '/api/simulate-day')}
                  onSimulateSingleMatch={(matchId) =>
                    dispatchAction('SIMULATE_DAY', '/api/simulate-day', { matchId })
                  }
                  onAdvanceDay={() => dispatchAction('ADVANCE_DAY', '/api/advance-day')}
                  onFastForwardToDraw={async () => {
                    const res = await dispatchAction('FAST_FORWARD', '/api/fast-forward', {
                      mode: 'TO_WORLD_CUP_DRAW',
                    });
                    if (res?.state?.phase === 'WC_DRAW_READY') {
                      setActiveTab('DRAW');
                    }
                  }}
                  onFastForwardToFinal={async () => {
                    const res = await dispatchAction('FAST_FORWARD', '/api/fast-forward', {
                      mode: 'TO_FINAL',
                    });
                    if (res?.state?.phase === 'COMPLETED') {
                      setActiveTab('WORLDCUP');
                    }
                  }}
                  onOpenDraw={() => setActiveTab('DRAW')}
                  onOpenCalendar={() => setActiveTab('CALENDAR')}
                  onOpenQualification={() => setActiveTab('QUALIFICATION')}
                  onOpenWorldCup={() => setActiveTab('WORLDCUP')}
                  onReset={() => dispatchAction('RESET', '/api/reset')}
                  onSelectMatch={setSelectedMatch}
                />
              )}

              {activeTab === 'CALENDAR' && (
                <CalendarView
                  state={state}
                  busy={busy}
                  onSimulateSingleMatch={(matchId) =>
                    dispatchAction('SIMULATE_DAY', '/api/simulate-day', { matchId })
                  }
                  onSelectMatch={setSelectedMatch}
                  onOpenDraw={() => setActiveTab('DRAW')}
                />
              )}

              {activeTab === 'QUALIFICATION' && (
                <QualificationView
                  state={state}
                  busy={busy}
                  onSimulateSingleMatch={(matchId) =>
                    dispatchAction('SIMULATE_DAY', '/api/simulate-day', { matchId })
                  }
                  onOpenDraw={() => setActiveTab('DRAW')}
                  onSelectMatch={setSelectedMatch}
                />
              )}

              {activeTab === 'DRAW' && (
                <WorldCupDrawView
                  state={state}
                  busy={busy}
                  onStartRound1Draw={async (confederation) => {
                    await dispatchAction('QUAL_DRAW_START_ROUND1', '/api/qual-draw/start-round1', {
                      confederation,
                    });
                  }}
                  onQualDrawStep={async (drawId) => {
                    await dispatchAction('QUAL_DRAW_STEP', '/api/qual-draw/step', { drawId });
                  }}
                  onQualDrawComplete={async (drawId) => {
                    await dispatchAction('QUAL_DRAW_COMPLETE', '/api/qual-draw/complete', { drawId });
                  }}
                  onQualDrawCompleteAll={async () => {
                    await dispatchAction('QUAL_DRAW_COMPLETE_ALL', '/api/qual-draw/complete-all');
                  }}
                  onDrawStep={async () => {
                    await dispatchAction('WC_DRAW_STEP', '/api/draw/step');
                  }}
                  onDrawComplete={async () => {
                    await dispatchAction('WC_DRAW_COMPLETE', '/api/draw/complete');
                  }}
                  onFastForwardToDraw={async () => {
                    await dispatchAction('FAST_FORWARD', '/api/fast-forward', {
                      mode: 'TO_WORLD_CUP_DRAW',
                    });
                  }}
                  onGoToWorldCup={() => setActiveTab('WORLDCUP')}
                />
              )}

              {activeTab === 'WORLDCUP' && (
                <WorldCupTournamentView
                  state={state}
                  busy={busy}
                  onSimulateSingleMatch={(matchId) =>
                    dispatchAction('SIMULATE_DAY', '/api/simulate-day', { matchId })
                  }
                  onSelectMatch={setSelectedMatch}
                  onGoToDraw={() => setActiveTab('DRAW')}
                />
              )}

              {activeTab === 'RANKINGS' && (
                <RankingsHistoryView
                  state={state}
                  authToken={authToken}
                  activeSlotId={activeSlotId}
                  firestoreSnapshots={authMode === 'FIREBASE' ? firebaseSession?.snapshots ?? [] : undefined}
                  onSelectMatch={setSelectedMatch}
                />
              )}

              {activeTab === 'ARCHIVE' && (
                <ArchiveAndSlotsView
                  activeSlotId={activeSlotId}
                  activeSlotName={activeSlotName}
                  state={state}
                  slots={slots}
                  hallOfFame={hallOfFame}
                  busy={busy}
                  isCloudStorage={authMode === 'FIREBASE'}
                  onCreateSlot={handleCreateSlot}
                  onSwitchSlot={handleSwitchSlot}
                  onRenameSlot={handleRenameSlot}
                  onDeleteSlot={handleDeleteSlot}
                  onArchiveCurrentEdition={handleArchiveCurrentEdition}
                  onDeleteHallOfFameEntry={handleDeleteHallOfFameEntry}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>

      {drawerOpen && (
        <Suspense fallback={null}>
          <NotificationDrawer
            open={drawerOpen}
            notifications={notifications}
            onClose={() => setDrawerOpen(false)}
            onMarkAllRead={() => dispatchAction('NOTIFICATIONS_READ', '/api/notifications/read')}
          />
        </Suspense>
      )}

      {selectedMatch && (
        <Suspense fallback={null}>
          <MatchDetailModal
            match={selectedMatch}
            teams={state?.teams ?? {}}
            players={state?.players}
            onClose={() => setSelectedMatch(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
