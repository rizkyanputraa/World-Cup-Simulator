import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { AuthenticatedUser } from './components/AuthView';
import { formatIndonesianDate, getWeekIndex } from './engine/calendar';
import type {
  Confederation,
  Match,
  NotificationItem,
  RankingSnapshot,
  TournamentState,
} from './engine/types';
import { firebaseSignOut, subscribeFirebaseAuth } from './lib/firebaseAuth';
import {
  ensureFirestoreSnapshotsLoaded,
  loadOrCreateFirestoreTournament,
  markFirestoreNotificationsRead,
  saveFirestoreTournamentChanges,
  type FirestoreTournamentSession,
} from './lib/firestoreTournamentStore';

const AuthView = lazy(() =>
  import('./components/AuthView').then((m) => ({ default: m.AuthView }))
);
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

type ActiveTab = 'DASHBOARD' | 'CALENDAR' | 'QUALIFICATION' | 'DRAW' | 'WORLDCUP' | 'RANKINGS';
type AuthMode = 'LOADING' | 'FIREBASE' | 'LOCAL' | 'NONE';

const LOCAL_TOKEN_KEY = 'wc2026_local_token';
const LOCAL_USER_KEY = 'wc2026_local_user';
const FIREBASE_AUTH_HINT_KEY = 'wc2026_firebase_hint';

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

  const handleSessionExpired = useCallback(() => {
    mutationVersionRef.current += 1;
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
    setState(null);
    setNotifications([]);
    setSelectedMatch(null);
    setDrawerOpen(false);
  }, []);

  const loadLocalState = useCallback(
    async (token: string) => {
      try {
        const res = await fetch('/api/state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          handleSessionExpired();
          return;
        }
        if (!res.ok) throw new Error('Gagal memuat data turnamen');
        const data = await res.json();
        setState(data.state);
        setNotifications(data.notifications ?? []);
        setDbStats(data.dbStats ?? { totalStoredMatches: 0, totalRankingSnapshots: 0 });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan memuat simulasi');
      }
    },
    [handleSessionExpired]
  );

  const activateFirebaseUser = useCallback(async (user: AuthenticatedUser) => {
    if (loadingFirebaseUidRef.current === user.id) return;
    loadingFirebaseUidRef.current = user.id;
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

    // Warm engine module in parallel with Firestore load
    void loadQualificationEngine();

    try {
      const session = await loadOrCreateFirestoreTournament({
        uid: user.id,
        name: user.name,
        email: user.email,
      });
      if (mutationVersionRef.current !== loadVersion) return;

      setFirebaseSession(session);
      setState(session.state);
      setNotifications(session.notifications);
      setDbStats(session.dbStats);

      // If rendered instantaneously from IndexedDB cache, silently sync latest server state in background
      if (session.fromCache) {
        void loadOrCreateFirestoreTournament(
          { uid: user.id, name: user.name, email: user.email },
          { forceServer: true }
        )
          .then((freshSession) => {
            if (mutationVersionRef.current !== loadVersion) return;
            setFirebaseSession(freshSession);
            setState(freshSession.state);
            setNotifications(freshSession.notifications);
            setDbStats(freshSession.dbStats);
          })
          .catch(() => {});
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data turnamen dari Cloud Firestore. Pastikan akun Gmail terverifikasi.'
      );
    } finally {
      if (loadingFirebaseUidRef.current === user.id) {
        loadingFirebaseUidRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeFirebaseAuth((fbUser) => {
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
        const savedToken = window.localStorage.getItem(LOCAL_TOKEN_KEY);
        const savedUserRaw = window.localStorage.getItem(LOCAL_USER_KEY);
        if (savedToken && savedUserRaw) {
          const parsedUser = JSON.parse(savedUserRaw) as AuthenticatedUser;
          if (parsedUser?.id && parsedUser?.email) {
            setAuthMode('LOCAL');
            setAuthToken(savedToken);
            setAuthUser(parsedUser);
            return;
          }
        }
      } catch {
        // Ignore storage errors
      }

      setAuthMode('NONE');
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [activateFirebaseUser]);

  useEffect(() => {
    if (authMode !== 'LOCAL' || !authToken) return;
    loadLocalState(authToken);
  }, [authMode, authToken, loadLocalState]);

  // Lazy-load ranking history chunks on demand or quietly in the background after initial paint
  useEffect(() => {
    if (authMode !== 'FIREBASE' || !firebaseSession || firebaseSession.snapshotsLoaded) return;
    let cancelled = false;
    const loadVersion = mutationVersionRef.current;

    const triggerLoad = () => {
      void ensureFirestoreSnapshotsLoaded(firebaseSession)
        .then((loaded) => {
          if (cancelled || mutationVersionRef.current !== loadVersion) return;
          setFirebaseSession((prev) =>
            prev && prev.uid === loaded.uid && !prev.snapshotsLoaded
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

    const timer = window.setTimeout(triggerLoad, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authMode, activeTab, firebaseSession]);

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
    if (!firebaseSession) return null;
    mutationVersionRef.current += 1;
    const prevSession = firebaseSession;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (actionType === 'NOTIFICATIONS_READ') {
        const optimisticNotifs = prevSession.notifications.map((n) => ({ ...n, read: true }));
        setNotifications(optimisticNotifs);
        const updated = await markFirestoreNotificationsRead(prevSession);
        setFirebaseSession(updated);
        setNotifications(updated.notifications);
        return { state: updated.state };
      }

      const {
        advanceSimulationDay,
        createInitialTournamentState,
        executeAllQualificationDraws,
        executeQualificationDrawStep,
        executeWorldCupDrawStep,
        simulateMatchesForCurrentDay,
        startRound1VisualRedraw,
      } = await loadQualificationEngine();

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
        const mode = payload?.mode ?? 'DAYS';
        const days = payload?.days ?? 5;
        let working = prevSession.state;
        const allSnapshots: RankingSnapshot[] = [];
        const allNotifs: NotificationItem[] = [];
        let steps = 0;
        const maxSteps = mode === 'DAYS' ? Math.min(30, Math.max(1, days)) : 240;

        while (steps < maxSteps) {
          if (mode === 'TO_WORLD_CUP_DRAW' && working.phase !== 'QUALIFICATION') break;
          if (mode === 'TO_FINAL' && working.phase === 'COMPLETED') break;
          if (
            working.phase === 'WC_DRAW_READY' ||
            working.phase === 'WC_DRAW_IN_PROGRESS' ||
            working.phase === 'COMPLETED'
          ) {
            break;
          }

          while (working.pendingQualDraws.length > 0) {
            const nextDraw = working.pendingQualDraws[0];
            const drawRes = executeQualificationDrawStep(working, nextDraw.id, true);
            working = drawRes.nextState;
            allNotifs.push(...drawRes.newNotifications);
          }

          const simRes = simulateMatchesForCurrentDay(working);
          working = simRes.nextState;

          const advRes = advanceSimulationDay(working);
          working = advRes.nextState;
          allSnapshots.push(...advRes.snapshots);

          while (working.pendingQualDraws.length > 0) {
            const nextDraw = working.pendingQualDraws[0];
            const drawRes = executeQualificationDrawStep(working, nextDraw.id, true);
            working = drawRes.nextState;
            allNotifs.push(...drawRes.newNotifications);
          }

          allNotifs.push(
            ...advRes.newNotifications,
            ...simRes.newNotifications.filter((n) => n.category === 'CHAMPION' || n.title.includes('Indonesia'))
          );
          steps++;
        }

        nextState = working;
        addedSnapshots = allSnapshots;
        newNotifications = allNotifs.slice(0, 40);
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

      // Apply immediate optimistic UI update so gameplay feels instantaneous
      const optimisticNotifs = replaceAllNotifications
        ? replaceAllNotifications
        : newNotifications.length > 0
          ? [...newNotifications, ...prevSession.notifications].slice(0, 60)
          : prevSession.notifications;
      const optimisticSnapCount = replaceAllSnapshots
        ? replaceAllSnapshots.length
        : prevSession.dbStats.totalRankingSnapshots + addedSnapshots.length;

      setState(nextState);
      setNotifications(optimisticNotifs);
      setDbStats({
        totalStoredMatches: nextState.matches.filter((m) => m.played).length,
        totalRankingSnapshots: optimisticSnapCount,
      });
      showWinnerToast(newNotifications.slice(0, 10));

      const updatedSession = await saveFirestoreTournamentChanges({
        session: prevSession,
        nextState,
        addedSnapshots,
        prependedNotifications: newNotifications,
        replaceAllSnapshots,
        replaceAllNotifications,
      });

      setFirebaseSession(updatedSession);
      setState(updatedSession.state);
      setNotifications(updatedSession.notifications);
      setDbStats(updatedSession.dbStats);
      return { state: updatedSession.state };
    } catch (err) {
      setFirebaseSession(prevSession);
      setState(prevSession.state);
      setNotifications(prevSession.notifications);
      setDbStats(prevSession.dbStats);
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan progres simulasi ke Cloud Firestore.'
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
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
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
    await firebaseSignOut().catch(() => {});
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
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          </div>
        }
      >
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
            setFirebaseSession(null);
            setAuthMode('LOCAL');
            setAuthToken(token);
            setAuthUser(user);
          }}
          onFirebaseAuthenticated={(user) => {
            setActiveTab('DASHBOARD');
            void activateFirebaseUser(user);
          }}
        />
      </Suspense>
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
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Buka menu samping"
                className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
                  <span className="hidden sm:inline">FIFA 2026 Simulator</span>
                  <span className="hidden sm:inline" aria-hidden="true">
                    /
                  </span>
                  <span className="font-semibold text-slate-900">{activeNavLabel}</span>
                  {state && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatIndonesianDate(state.currentDay, true)} (Pekan ke-{getWeekIndex(state.currentDay)})
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={`Buka notifikasi pemenang (${unreadCount} belum dibaca)`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Notifikasi {unreadCount > 0 ? `(${unreadCount})` : ''}</span>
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
              <span className="min-w-0 break-all">{errorMsg}</span>
              {!state && authMode === 'FIREBASE' && authUser && (
                <button
                  type="button"
                  onClick={() => void activateFirebaseUser(authUser)}
                  className="rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 shrink-0"
                >
                  Coba Lagi
                </button>
              )}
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
                  firestoreSnapshots={authMode === 'FIREBASE' ? firebaseSession?.snapshots ?? [] : undefined}
                  onSelectMatch={setSelectedMatch}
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
