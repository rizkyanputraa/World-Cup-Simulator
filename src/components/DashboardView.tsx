import { useMemo, useState } from 'react';
import { Calendar, ChevronRight, FastForward, Play, RotateCcw, Search, Sparkles, Trophy } from 'lucide-react';
import { formatIndonesianDate, getFifaWindowLabel, getWeekIndex } from '../engine/calendar';
import { getMatchVenueDisplay } from '../engine/qualificationRules';
import { CONFEDERATION_CONFIGS } from '../engine/teamsData';
import { Confederation, Match, TournamentState } from '../engine/types';
import { MatchContextBadge } from './MatchContextBadge';
import {
  ConfederationEmblem,
  getConfColor,
  SlotDonutGauge,
  SlotPipMatrix,
  StrengthComparisonBar,
} from './VisualPrimitives';

interface DashboardViewProps {
  state: TournamentState;
  dbStats: { totalStoredMatches: number; totalRankingSnapshots: number };
  isCloudStorage?: boolean;
  busy: boolean;
  onStartOrSimulateDay: () => void;
  onSimulateSingleMatch: (matchId: string) => void;
  onAdvanceDay: () => void;
  onFastForwardToDraw: () => void;
  onFastForwardToFinal?: () => void;
  onOpenDraw: () => void;
  onOpenCalendar: () => void;
  onOpenQualification: () => void;
  onOpenWorldCup: () => void;
  onReset: () => void;
  onSelectMatch: (match: Match) => void;
}

const PHASE_LABELS: Record<TournamentState['phase'], string> = {
  QUALIFICATION: 'Babak Kualifikasi 6 Konfederasi',
  WC_DRAW_READY: 'Pengundian Grup Piala Dunia Siap',
  WC_DRAW_IN_PROGRESS: 'Pengundian Grup Berlangsung',
  WC_GROUP_STAGE: 'Fase Grup Piala Dunia 2026',
  WC_KNOCKOUT: 'Fase Gugur Piala Dunia 2026',
  COMPLETED: 'Turnamen Selesai',
};

export function DashboardView({
  state,
  dbStats,
  isCloudStorage = false,
  busy,
  onStartOrSimulateDay,
  onSimulateSingleMatch,
  onAdvanceDay,
  onFastForwardToDraw,
  onFastForwardToFinal,
  onOpenDraw,
  onOpenCalendar,
  onOpenQualification,
  onOpenWorldCup,
  onReset,
  onSelectMatch,
}: DashboardViewProps) {
  const [confFilter, setConfFilter] = useState<'ALL' | Confederation | 'INTER' | 'FIFA'>('ALL');
  const [teamQuery, setTeamQuery] = useState('');
  const [showAllToday, setShowAllToday] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const todaysMatches = useMemo(() => {
    return state.matches
      .filter((m) => m.simDay === state.currentDay)
      .sort((a, b) => a.kickoffTime.localeCompare(b.kickoffTime));
  }, [state.matches, state.currentDay]);

  const filteredToday = useMemo(() => {
    const q = teamQuery.trim().toLowerCase();
    return todaysMatches
      .filter((m) => (confFilter === 'ALL' ? true : m.confederation === confFilter))
      .filter((m) => {
        if (!q) return true;
        const h = state.teams[m.homeTeamId];
        const a = state.teams[m.awayTeamId];
        return (
          h?.name.toLowerCase().includes(q) ||
          h?.id.toLowerCase().includes(q) ||
          a?.name.toLowerCase().includes(q) ||
          a?.id.toLowerCase().includes(q)
        );
      });
  }, [todaysMatches, confFilter, teamQuery, state.teams]);

  const todayPlayedCount = todaysMatches.filter((m) => m.played).length;
  const todayRemainingCount = todaysMatches.length - todayPlayedCount;
  const qualifiedCount = Object.values(state.teams).filter((t) => t.qualifiedForWorldCup).length;
  const pendingDrawsCount = state.pendingQualDraws?.length ?? 0;

  const topRankedTeam = useMemo(() => {
    return Object.values(state.teams).sort((a, b) => a.rank - b.rank)[0];
  }, [state.teams]);

  const pendingTeamsCount = useMemo(() => {
    return Object.values(state.teams).filter((t) => t.pendingPointsDelta !== 0).length;
  }, [state.teams]);

  const displayedToday =
    showAllToday || teamQuery.trim() !== '' ? filteredToday : filteredToday.slice(0, 48);

  const nextFutureDay = useMemo(() => {
    const future = state.matches.filter((m) => !m.played && m.simDay > state.currentDay).map((m) => m.simDay);
    return future.length > 0 ? Math.min(...future) : state.currentDay + 1;
  }, [state.matches, state.currentDay]);
  const willCommitWeeklyRankings =
    getWeekIndex(nextFutureDay) > getWeekIndex(state.currentDay) || pendingDrawsCount > 0;

  const slotSegments = useMemo(() => {
    const confList: Array<{ id: Confederation; label: string }> = [
      { id: 'UEFA', label: 'UEFA' },
      { id: 'CAF', label: 'CAF' },
      { id: 'AFC', label: 'AFC' },
      { id: 'CONCACAF', label: 'CONCACAF' },
      { id: 'CONMEBOL', label: 'CONMEBOL' },
      { id: 'OFC', label: 'OFC' },
    ];
    return [
      ...confList.map((c) => {
        const cfg = CONFEDERATION_CONFIGS[c.id];
        const cs = state.confederations[c.id];
        return {
          id: c.id,
          label: c.label,
          filled: cs.directQualifiedIds.length,
          capacity: cfg.directSlots + cfg.hostSlots,
        };
      }),
      {
        id: 'INTER' as const,
        label: 'Play-off',
        filled: state.interPlayoff.qualifiedIds.length,
        capacity: 2,
      },
    ];
  }, [state.confederations, state.interPlayoff.qualifiedIds.length]);

  const renderPrimaryAction = () => {
    if (state.phase === 'WC_DRAW_READY' || state.phase === 'WC_DRAW_IN_PROGRESS') {
      return (
        <button
          type="button"
          onClick={onOpenDraw}
          disabled={busy}
          className="inline-flex items-center gap-2.5 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Trophy className="h-4 w-4" />
          <span>Buka Pengundian Grup Piala Dunia</span>
        </button>
      );
    }

    if (state.phase === 'COMPLETED') {
      return (
        <button
          type="button"
          onClick={onOpenWorldCup}
          disabled={busy}
          className="inline-flex items-center gap-2.5 rounded-lg bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Trophy className="h-4 w-4" />
          <span>Lihat Juara &amp; Bagan Final</span>
        </button>
      );
    }

    if (todayRemainingCount === 0 && pendingDrawsCount > 0) {
      return (
        <button
          type="button"
          onClick={onOpenDraw}
          disabled={busy}
          className="inline-flex items-center gap-2.5 rounded-lg bg-amber-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          <span>Buka Undian Kualifikasi ({pendingDrawsCount})</span>
        </button>
      );
    }

    if (todayRemainingCount > 0) {
      return (
        <button
          type="button"
          onClick={onStartOrSimulateDay}
          disabled={busy}
          className="inline-flex items-center gap-2.5 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>
            {!state.hasStarted
              ? `Mulai Pertandingan (${todayRemainingCount} Laga)`
              : `Simulasikan Semua Laga Hari Ini (${todayRemainingCount})`}
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={onAdvanceDay}
        disabled={busy}
        className="inline-flex items-center gap-2.5 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
      >
        <Calendar className="h-4 w-4" />
        <span>
          {willCommitWeeklyRankings
            ? 'Ganti Minggu & Update Peringkat FIFA'
            : 'Lanjut ke Hari Berikutnya'}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-6">
      {/* Command Hero Section */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-white">
        <img
          src="/src/assets/images/hero_stadium_2026_1796094931528.jpg"
          alt="Stadion Piala Dunia FIFA 2026"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
        <div className="relative z-10 bg-gradient-to-r from-slate-950/95 via-slate-950/80 to-slate-950/55 px-6 py-8 md:px-10 md:py-10">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-wide text-emerald-400">
                Piala Dunia FIFA 2026 · {formatIndonesianDate(state.currentDay)} (Hari ke-{state.currentDay}) ·{' '}
                {getFifaWindowLabel(state.currentDay)}
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white md:text-4xl [text-wrap:balance]">
                {state.championTeamId
                  ? `${state.teams[state.championTeamId].flag} ${state.teams[state.championTeamId].name} Juara Piala Dunia 2026`
                  : PHASE_LABELS[state.phase]}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                {state.matches.length === 0 && pendingDrawsCount > 0
                  ? 'Semua 210 negara termasuk USA, Kanada, dan Meksiko memulai dari babak kualifikasi. Jadwal dan grup pertandingan belum ditampilkan sebelum pengundian dilakukan di menu Pengundian.'
                  : !state.hasStarted
                    ? 'Jadwal kandang dan tandang telah tersusun di kalender FIFA. Anda dapat menekan Mulai Pertandingan untuk menjalankan semua laga hari ini sekaligus, atau memilih laga per tim di daftar jadwal.'
                    : pendingTeamsCount > 0
                      ? todayPlayedCount > 0
                        ? `${todayPlayedCount} pertandingan pada ${formatIndonesianDate(state.currentDay, true)} selesai dan tersimpan. Poin FIFA dari ${pendingTeamsCount} tim pekan ini dikumpulkan dan diperbarui serentak saat pergantian minggu.`
                        : `Tanggal aktif ${formatIndonesianDate(state.currentDay, true)}. Poin FIFA sementara dari ${pendingTeamsCount} tim pekan ini akan diperbarui serentak saat pergantian minggu.`
                      : `Tanggal aktif ${formatIndonesianDate(state.currentDay, true)}. Jalankan laga per tim satu per satu atau simulasikan seluruh laga hari ini secara bersamaan.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {renderPrimaryAction()}

              {pendingDrawsCount > 0 && todayRemainingCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenDraw}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-950/70 px-4 py-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-900 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Undian Kualifikasi ({pendingDrawsCount})</span>
                </button>
              )}

              {state.phase === 'QUALIFICATION' && (
                <button
                  type="button"
                  onClick={onFastForwardToDraw}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-4 py-3 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <FastForward className="h-3.5 w-3.5" />
                  <span>Simulasikan ke Pengundian 48 Tim</span>
                </button>
              )}

              {(state.phase === 'WC_GROUP_STAGE' || state.phase === 'WC_KNOCKOUT') &&
                onFastForwardToFinal && (
                  <button
                    type="button"
                    onClick={onFastForwardToFinal}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-slate-900/90 px-4 py-3 text-xs font-medium text-amber-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    <span>Simulasikan ke Juara Dunia</span>
                  </button>
                )}

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-transparent px-3.5 py-3 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-950/80 px-3 py-2">
                  <span className="text-xs text-rose-200">Ulang dari Hari 1?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onReset();
                    }}
                    className="rounded bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    Ya
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded px-2 py-1 text-xs text-slate-300 hover:text-white"
                  >
                    Batal
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Pending Qualification Draws Banner */}
      {pendingDrawsCount > 0 && (
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-sm font-bold text-amber-950">
              {pendingDrawsCount} Pengundian Fase Kualifikasi Menunggu Diputar
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              {state.pendingQualDraws.map((d) => d.title).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDraw}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Putar Undian Bola</span>
          </button>
        </section>
      )}

      {/* 4-Column Full-Width KPI Strip */}
      <section className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Slot Putaran Final 2026</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {qualifiedCount} / 48 <span className="text-sm font-normal text-slate-500">Negara</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">100% lewat kualifikasi (tanpa tuan rumah otomatis)</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            Jadwal {formatIndonesianDate(state.currentDay, true)}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {todayPlayedCount} / {todaysMatches.length}{' '}
            <span className="text-sm font-normal text-slate-500">Laga</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {todayRemainingCount > 0
              ? `${todayRemainingCount} laga menunggu dimainkan`
              : 'Semua laga tanggal ini selesai'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Pemuncak Peringkat FIFA</p>
          <p className="mt-1.5 font-display text-xl font-bold text-slate-900">
            {topRankedTeam.flag} {topRankedTeam.name}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
            {topRankedTeam.fifaPoints.toFixed(2)} poin · Pembaruan mingguan (Pekan ke-{getWeekIndex(state.currentDay)})
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">
            {isCloudStorage ? 'Rekam Cloud Firestore' : 'Rekam Basis Data Lokal'}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {dbStats.totalStoredMatches} <span className="text-sm font-normal text-slate-500">Laga</span>
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {dbStats.totalRankingSnapshots} snapshot peringkat tersimpan
          </p>
        </div>
      </section>

      {/* Visual Confederation Slot Allocation Showcase */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left Visual World Map + Donut Slot Gauge */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-slate-950 p-6 text-white lg:col-span-5">
          <img
            src="/src/assets/images/worldcup_qualifiers_map_1796098487898.jpg"
            alt="Peta Dunia Enam Konfederasi FIFA 2026"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/90 via-slate-950/75 to-slate-950/95" />

          <div className="relative z-10">
            <p className="text-xs font-semibold text-emerald-400">Distribusi Kuota Resmi FIFA 2026</p>
            <h2 className="mt-1 font-display text-xl font-bold text-white">Peta Jalan Menuju 48 Slot</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              46 tiket langsung konfederasi ditambah 2 pemenang Play-off Antarkonfederasi menuju putaran final.
            </p>
          </div>

          <div className="relative z-10 my-6">
            <SlotDonutGauge segments={slotSegments} totalQualified={qualifiedCount} />
          </div>

          <div className="relative z-10 flex items-center justify-between border-t border-slate-800/80 pt-4 text-xs">
            <span className="text-slate-300">
              Play-off Antarkonfederasi:{' '}
              <strong className="font-mono text-amber-400 tabular-nums">
                {state.interPlayoff.qualifiedIds.length} / 2 Slot
              </strong>
            </span>
            <button
              type="button"
              onClick={onOpenQualification}
              className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300"
            >
              <span>Lihat Jalur Wilayah</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right 6-Confederation Visual Matrix */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
          {(Object.keys(CONFEDERATION_CONFIGS) as Confederation[]).map((conf) => {
            const cfg = CONFEDERATION_CONFIGS[conf];
            const cs = state.confederations[conf];
            const targetDirect = cfg.directSlots + cfg.hostSlots;
            const currentDirect = cs.directQualifiedIds.length;
            const palette = getConfColor(conf);

            return (
              <button
                key={conf}
                type="button"
                onClick={onOpenQualification}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-500/60 hover:bg-slate-50/70"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ConfederationEmblem confederation={conf} size={36} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-slate-900">{conf}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        Putaran {cs.currentRound}/{cs.totalRounds}
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs tabular-nums shrink-0">
                    <span className="font-bold text-slate-900">
                      {currentDirect}/{targetDirect}
                    </span>
                    <span className="text-slate-500"> Langsung</span>
                    {cfg.playoffSlots > 0 && (
                      <p className="text-[11px] text-amber-700">
                        {cs.playoffQualifiedIds.length}/{cfg.playoffSlots} Play-off
                      </p>
                    )}
                  </div>
                </div>

                <p className="mt-2.5 line-clamp-1 text-xs text-slate-600">{cs.roundDescription}</p>

                <div className="mt-3 pt-2.5 border-t border-slate-100">
                  <SlotPipMatrix
                    directTotal={targetDirect}
                    directFilled={currentDirect}
                    playoffTotal={cfg.playoffSlots}
                    playoffFilled={cs.playoffQualifiedIds.length}
                    color={palette.primary}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Matchday Visual Pitch Header & Fixtures List */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="relative overflow-hidden bg-slate-950 px-6 py-5 text-white">
          <img
            src="/src/assets/images/matchday_pitch_banner_1796098489441.jpg"
            alt="Lapangan Stadion Malam Hari"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <p className="text-xs font-semibold text-emerald-400">
                Papan Jadwal Harian · {formatIndonesianDate(state.currentDay)}
              </p>
              <h2 className="mt-0.5 font-display text-xl font-bold text-white">
                Pertandingan Hari ke-{state.currentDay}
              </h2>
              <p className="mt-1 text-xs text-slate-300">
                Pilih tombol Mainkan Laga per tim atau jalankan semua laga hari ini sekaligus.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={teamQuery}
                  onChange={(e) => setTeamQuery(e.target.value)}
                  placeholder="Cari negara bertanding..."
                  aria-label="Cari negara pada jadwal hari ini"
                  className="w-52 rounded-lg border border-slate-700 bg-slate-900/90 py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={onOpenCalendar}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Kalender Penuh</span>
              </button>
            </div>
          </div>
        </div>

        <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-2.5">
          <div className="flex max-w-full flex-wrap items-center gap-1">
            {(['ALL', 'AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC', 'UEFA', 'INTER', 'FIFA'] as const).map(
              (tab) => {
                const count =
                  tab === 'ALL'
                    ? todaysMatches.length
                    : todaysMatches.filter((m) => m.confederation === tab).length;
                if (tab !== 'ALL' && count === 0) return null;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setConfFilter(tab)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      confFilter === tab
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab === 'ALL' ? 'Semua' : tab} ({count})
                  </button>
                );
              }
            )}
          </div>
        </div>

        {filteredToday.length === 0 ? (
          state.matches.length === 0 && pendingDrawsCount > 0 ? (
            <div className="grid grid-cols-1 items-center gap-6 p-6 md:grid-cols-5">
              <div className="h-44 overflow-hidden rounded-xl border border-slate-200 bg-slate-950 md:col-span-2">
                <img
                  src="/src/assets/images/draw_studio_stage_1796098488022.jpg"
                  alt="Panggung Studio Pengundian Bola Pot"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="md:col-span-3">
                <p className="text-xs font-semibold text-amber-700">Tahap Persiapan Undian</p>
                <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                  Jadwal &amp; Grup Pertandingan Belum Ditampilkan
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Lakukan pengundian babak kualifikasi terlebih dahulu di menu Pengundian agar grup, pasangan gugur, dan jadwal resmi pertandingan muncul di kalender.
                </p>
                <button
                  type="button"
                  onClick={onOpenDraw}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Buka Menu Pengundian ({pendingDrawsCount})</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                {todaysMatches.length === 0
                  ? `Tidak ada pertandingan terjadwal pada ${formatIndonesianDate(state.currentDay, true)}`
                  : 'Tidak ada pertandingan yang cocok dengan pencarian negara tersebut'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {state.phase === 'WC_DRAW_READY' || state.phase === 'WC_DRAW_IN_PROGRESS'
                  ? 'Semua kualifikasi telah rampung. Lanjutkan ke menu Pengundian untuk mengundi 12 grup Piala Dunia 2026.'
                  : state.phase === 'COMPLETED'
                    ? 'Seluruh turnamen Piala Dunia 2026 telah selesai.'
                    : 'Lanjutkan hari untuk menuju ke jendela pertandingan berikutnya di kalender FIFA.'}
              </p>
            </div>
          )
        ) : (
          <div className="divide-y divide-slate-100">
            {displayedToday.map((m) => {
              const home = state.teams[m.homeTeamId];
              const away = state.teams[m.awayTeamId];
              if (!home || !away) return null;
              const venue = getMatchVenueDisplay(m, state.teams);

              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-4 px-6 py-4 transition-colors hover:bg-slate-50 md:flex-row md:items-center"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <ConfederationEmblem
                      confederation={(m.confederation ?? 'FIFA') as Confederation | 'INTER' | 'FIFA'}
                      size={36}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">{m.kickoffTime}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{m.confederation}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{m.roundName}</span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {venue.venueName}, {venue.venueCountry}
                          {m.isNeutralVenue ? ' (Netral)' : ''}
                        </span>
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-semibold text-slate-900">
                          {home.flag} {home.name}
                        </span>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          #{home.rank} · €{home.marketValueEurM}M
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-400">vs</span>
                        <span className="font-semibold text-slate-900">
                          {away.flag} {away.name}
                        </span>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          #{away.rank} · €{away.marketValueEurM}M
                        </span>
                      </div>
                      <MatchContextBadge match={m} state={state} />
                      <div className="max-w-md">
                        <StrengthComparisonBar home={home} away={away} isNeutralVenue={m.isNeutralVenue} />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {m.played ? (
                      <>
                        <div className="text-right">
                          <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                            {m.homeScore} - {m.awayScore}
                            {m.homePenalties != null && (
                              <span className="ml-1 text-xs font-medium text-amber-700">
                                ({m.homePenalties}-{m.awayPenalties} P)
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {home.id} {m.homePointsDelta >= 0 ? '+' : ''}
                            {m.homePointsDelta.toFixed(2)} · {away.id} {m.awayPointsDelta >= 0 ? '+' : ''}
                            {m.awayPointsDelta.toFixed(2)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectMatch(m)}
                          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Detail &amp; Statistik
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSimulateSingleMatch(m.id)}
                        disabled={busy}
                        className="rounded-md border border-emerald-600/30 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-50 whitespace-nowrap"
                      >
                        Mainkan Laga
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredToday.length > 48 && teamQuery.trim() === '' && (
              <div className="px-6 py-3 text-center text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => setShowAllToday((v) => !v)}
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  {showAllToday
                    ? 'Ringkas daftar ke 48 laga pertama'
                    : `Tampilkan semua ${filteredToday.length} laga hari ini`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
