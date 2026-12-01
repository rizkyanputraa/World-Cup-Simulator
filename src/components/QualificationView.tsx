import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  MapPin,
  Play,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { formatIndonesianDate } from '../engine/calendar';
import {
  getMatchVenueDisplay,
  getQualificationRoundRule,
  resolveKnockoutTieWinnerId,
  resolveSyncedMatchDay,
} from '../engine/qualificationRules';
import { sortStandings } from '../engine/qualificationSystem';
import { CONFEDERATION_CONFIGS } from '../engine/teamsData';
import { Confederation, Group, GroupStandingRow, Match, TournamentState } from '../engine/types';
import { MatchContextBadge } from './MatchContextBadge';
import {
  ConfederationEmblem,
  getConfColor,
  SlotPipMatrix,
  StrengthComparisonBar,
} from './VisualPrimitives';

interface QualificationViewProps {
  state: TournamentState;
  busy?: boolean;
  onSimulateSingleMatch?: (matchId: string) => void;
  onOpenDraw?: () => void;
  onSelectMatch: (match: Match) => void;
}

const CONFS: Array<Confederation | 'INTER'> = ['AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC', 'UEFA', 'INTER'];

interface TieGroup {
  tieId: string;
  tieTitle: string;
  matches: Match[];
  team1Id: string;
  team2Id: string;
  leg1?: Match;
  leg2?: Match;
  decidedWinnerId: string | null;
  summaryText: string;
}

function resolveTieSummary(matches: Match[], state: TournamentState): TieGroup | null {
  if (matches.length === 0) return null;
  const sorted = [...matches].sort((a, b) => (a.leg ?? 1) - (b.leg ?? 1) || a.simDay - b.simDay);
  const leg1 = sorted[0];
  const leg2 = sorted.length > 1 ? sorted[1] : undefined;
  const team1Id = leg1.homeTeamId;
  const team2Id = leg1.awayTeamId;
  const tieTitle = leg1.roundName.replace(/\s*·\s*Leg\s*\d+$/i, '');

  if (!leg2) {
    return {
      tieId: leg1.tieId ?? leg1.id,
      tieTitle,
      matches: sorted,
      team1Id,
      team2Id,
      leg1,
      decidedWinnerId: leg1.played ? leg1.winnerId : null,
      summaryText: leg1.played
        ? leg1.homePenalties != null
          ? `Skor ${leg1.homeScore}-${leg1.awayScore} (Pen ${leg1.homePenalties}-${leg1.awayPenalties})`
          : `Skor Akhir ${leg1.homeScore}-${leg1.awayScore}`
        : 'Menunggu hasil pertandingan tunggal',
    };
  }

  const bothPlayed = leg1.played && leg2.played;
  const t1Agg = (leg1.homeScore ?? 0) + (leg2.awayScore ?? 0);
  const t2Agg = (leg1.awayScore ?? 0) + (leg2.homeScore ?? 0);
  const decidedWinnerId = bothPlayed ? resolveKnockoutTieWinnerId(leg1, leg2, state) : null;
  const hasPen =
    bothPlayed &&
    leg2.homePenalties != null &&
    leg2.awayPenalties != null &&
    leg2.homePenalties !== leg2.awayPenalties;

  return {
    tieId: leg1.tieId ?? leg1.id,
    tieTitle,
    matches: sorted,
    team1Id,
    team2Id,
    leg1,
    leg2,
    decidedWinnerId,
    summaryText: bothPlayed
      ? hasPen
        ? `Agregat ${t1Agg} - ${t2Agg} (Pen ${leg2.awayPenalties}-${leg2.homePenalties})`
        : `Agregat ${t1Agg} - ${t2Agg}`
      : leg1.played
        ? `Leg 1: ${leg1.homeScore} - ${leg1.awayScore}`
        : '2 Leg Kandang & Tandang',
  };
}

export function QualificationView({
  state,
  busy = false,
  onSimulateSingleMatch,
  onOpenDraw,
  onSelectMatch,
}: QualificationViewProps) {
  const [activeTab, setActiveTab] = useState<Confederation | 'INTER'>('AFC');
  const [subTab, setSubTab] = useState<'STANDINGS' | 'FIXTURES' | 'POTS'>('STANDINGS');
  const [selectedRound, setSelectedRound] = useState<number>(1);
  const [selectedMatchDay, setSelectedMatchDay] = useState<number | null>(null);

  const activeCs = activeTab === 'INTER' ? null : state.confederations[activeTab];

  // Sync inspected round to the active confederation's currentRound when switching tabs or advancing
  useEffect(() => {
    if (activeTab === 'INTER') {
      setSelectedRound(1);
    } else if (activeCs) {
      setSelectedRound(activeCs.currentRound);
    }
  }, [activeTab, activeCs?.currentRound]);

  const confMatches = useMemo(() => {
    return state.matches
      .filter((m) => m.confederation === activeTab)
      .sort((a, b) => a.simDay - b.simDay || a.kickoffTime.localeCompare(b.kickoffTime));
  }, [state.matches, activeTab]);

  const roundMatches = useMemo(() => {
    if (activeTab === 'INTER') return confMatches;
    return confMatches.filter((m) => m.roundNumber === selectedRound);
  }, [confMatches, activeTab, selectedRound]);

  const matchDays = useMemo(() => {
    return Array.from(new Set(roundMatches.map((m) => m.simDay))).sort((a, b) => a - b);
  }, [roundMatches]);

  const isRoundCompletedForSync =
    activeTab === 'INTER'
      ? state.interPlayoff.completed
      : Boolean(activeCs?.roundHistory?.[selectedRound]?.completed) &&
        (selectedRound < (activeCs?.currentRound ?? 1) || Boolean(activeCs?.completed));

  useEffect(() => {
    setSelectedMatchDay(
      resolveSyncedMatchDay(matchDays, state.currentDay, isRoundCompletedForSync)
    );
  }, [activeTab, selectedRound, matchDays, state.currentDay, isRoundCompletedForSync]);

  const dayFilteredMatches = useMemo(() => {
    if (selectedMatchDay === null) return [];
    return roundMatches.filter((m) => m.simDay === selectedMatchDay);
  }, [roundMatches, selectedMatchDay]);

  const pendingDrawForConf = state.pendingQualDraws?.find((d) => d.confederation === activeTab);

  const renderMatchAction = (m: Match) => {
    if (m.played) {
      return (
        <button
          type="button"
          onClick={() => onSelectMatch(m)}
          className="rounded border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-900 hover:bg-slate-100 tabular-nums shrink-0"
        >
          {m.homeScore} - {m.awayScore}
          {m.homePenalties != null ? ` (${m.homePenalties}-${m.awayPenalties} P)` : ''} · Detail
        </button>
      );
    }
    if (m.simDay === state.currentDay && onSimulateSingleMatch) {
      return (
        <button
          type="button"
          onClick={() => onSimulateSingleMatch(m.id)}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-50 shrink-0"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Mainkan Laga</span>
        </button>
      );
    }
    return <span className="font-mono text-xs text-slate-400 shrink-0">Terjadwal</span>;
  };

  const prevMatchDay =
    selectedMatchDay === null
      ? null
      : [...matchDays].reverse().find((d) => d < selectedMatchDay) ?? null;
  const nextMatchDay =
    selectedMatchDay === null ? null : matchDays.find((d) => d > selectedMatchDay) ?? null;

  const renderMatchdayFilterBar = () => {
    if (matchDays.length === 0 || selectedMatchDay === null) return null;
    const currentIdx = matchDays.indexOf(selectedMatchDay);
    const playedOnDay = dayFilteredMatches.filter((m) => m.played).length;

    const selectOptions = matchDays.map((day, idx) => {
      const list = roundMatches.filter((m) => m.simDay === day);
      const done = list.filter((m) => m.played).length;
      return {
        day,
        label: `Hari #${idx + 1} · ${formatIndonesianDate(day, true)} (${done}/${list.length} laga)`,
      };
    });
    if (selectedMatchDay === state.currentDay && !matchDays.includes(state.currentDay)) {
      selectOptions.push({
        day: state.currentDay,
        label: `Hari Aktif · ${formatIndonesianDate(state.currentDay, true)} (0 laga)`,
      });
      selectOptions.sort((a, b) => a.day - b.day);
    }

    return (
      <div className="mb-4 flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            Filter Hari Pertandingan · {formatIndonesianDate(selectedMatchDay)} (Hari ke-{selectedMatchDay})
            {selectedMatchDay === state.currentDay && !isRoundCompletedForSync && (
              <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                Hari Aktif
              </span>
            )}
          </p>
          <p className="text-[11px] text-slate-500">
            Menampilkan {dayFilteredMatches.length} laga ({playedOnDay} selesai)
            {currentIdx >= 0
              ? ` · Hari ke ${currentIdx + 1} dari ${matchDays.length} hari tanding`
              : ` · Tanggal simulasi aktif: ${formatIndonesianDate(state.currentDay, true)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isRoundCompletedForSync && selectedMatchDay !== state.currentDay && (
            <button
              type="button"
              onClick={() => setSelectedMatchDay(state.currentDay)}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Ke Hari Aktif
            </button>
          )}
          <button
            type="button"
            disabled={prevMatchDay === null}
            onClick={() => prevMatchDay !== null && setSelectedMatchDay(prevMatchDay)}
            aria-label="Hari pertandingan sebelumnya"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            value={selectedMatchDay}
            onChange={(e) => setSelectedMatchDay(Number(e.target.value))}
            aria-label="Pilih hari pertandingan"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
          >
            {selectOptions.map((opt) => (
              <option key={opt.day} value={opt.day}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={nextMatchDay === null}
            onClick={() => nextMatchDay !== null && setSelectedMatchDay(nextMatchDay)}
            aria-label="Hari pertandingan berikutnya"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  const renderConfSidebar = () => (
    <aside className="w-full shrink-0 lg:w-64">
      {/* Mobile strip */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 lg:hidden">
        {CONFS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setActiveTab(c)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === c ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {c === 'INTER' ? 'Play-off' : c}
          </button>
        ))}
      </div>

      {/* Desktop Side Tab List */}
      <div className="hidden rounded-xl border border-slate-200 bg-white p-2.5 lg:block">
        <p className="px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Wilayah Kualifikasi
        </p>
        <div className="space-y-1">
          {CONFS.map((c) => {
            const active = activeTab === c;
            const isInter = c === 'INTER';
            const cs = !isInter ? state.confederations[c] : null;
            const cfg = !isInter ? CONFEDERATION_CONFIGS[c] : null;
            const hasPendingDraw = state.pendingQualDraws?.some((d) => d.confederation === c);

            return (
              <button
                key={c}
                type="button"
                onClick={() => setActiveTab(c)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active ? 'bg-slate-950 text-white' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ConfederationEmblem confederation={c} size={30} className="shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate font-display text-xs font-bold">
                      {isInter ? 'Play-off Antar' : c}
                    </p>
                    <p className={`truncate text-[11px] ${active ? 'text-slate-400' : 'text-slate-500'}`}>
                      {isInter
                        ? `${state.interPlayoff.qualifiedIds.length}/2 Slot`
                        : `${cs?.directQualifiedIds.length}/${(cfg?.directSlots ?? 0) + (cfg?.hostSlots ?? 0)} Lolos · R${cs?.currentRound}`}
                    </p>
                  </div>
                </div>
                {hasPendingDraw && (
                  <span className="font-mono text-[11px] font-bold text-amber-500 shrink-0">Undi</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );

  // ==================== INTER-CONFEDERATION PLAY-OFF TAB ====================
  if (activeTab === 'INTER') {
    const ip = state.interPlayoff;
    const interRule = getQualificationRoundRule('INTER', 1);
    return (
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {renderConfSidebar()}

        <div className="min-w-0 flex-1 space-y-6">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="relative overflow-hidden bg-slate-950 p-6 text-white">
              <img
                src="/src/assets/images/worldcup_qualifiers_map_1796098487898.jpg"
                alt="Play-off Antarkonfederasi"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover opacity-30"
              />
              <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3.5">
                  <ConfederationEmblem confederation="INTER" size={44} className="shrink-0" />
                  <div>
                    <p className="text-xs font-semibold text-emerald-400">2 Tiket Terakhir Piala Dunia 2026</p>
                    <h2 className="mt-0.5 font-display text-xl font-bold text-white">
                      Play-off Antarkonfederasi FIFA 2026
                    </h2>
                    <p className="mt-1 text-xs text-slate-300">
                      6 tim (1 AFC, 1 CAF, 2 CONCACAF, 1 CONMEBOL, 1 OFC) · Status: {ip.stageName}.
                    </p>
                  </div>
                </div>

                {pendingDrawForConf && onOpenDraw && (
                  <button
                    type="button"
                    onClick={onOpenDraw}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Buka Undian Semifinal</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-6 p-6">
              {/* Explicit Advancement Rule Banner */}
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-slate-700">
                <div className="flex items-start gap-2.5">
                  <Info className="mt-0.5 h-4 w-4 text-sky-700 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-display font-bold text-slate-900">{interRule.title}</p>
                    <p>{interRule.ruleText}</p>
                    <p className="font-semibold text-sky-900">{interRule.advancementSummary}</p>
                    <p className="text-[11px] text-slate-500">{interRule.tiebreakerText}</p>
                  </div>
                </div>
              </div>

              {!ip.active ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-600">
                  Babak Play-off Antarkonfederasi akan otomatis masuk ke tahap pengundian setelah keenam konfederasi menyelesaikan putaran kualifikasinya.
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {ip.teamIds.map((tid, idx) => {
                      const t = state.teams[tid];
                      const isQualified = ip.qualifiedIds.includes(tid);
                      return (
                        <div
                          key={tid}
                          className={`rounded-lg border p-3.5 ${
                            isQualified
                              ? 'border-emerald-300 bg-emerald-50/50'
                              : ip.completed
                                ? 'border-slate-200 bg-slate-50'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {t.flag} {t.name}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                isQualified
                                  ? 'bg-emerald-600 text-white'
                                  : ip.completed
                                    ? 'bg-slate-200 text-slate-600'
                                    : idx < 2
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isQualified
                                ? 'Lolos Piala Dunia'
                                : ip.completed
                                  ? 'Gugur'
                                  : idx < 2
                                    ? 'Final (Unggulan)'
                                    : 'Semifinal'}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                            {t.confederation} · FIFA #{t.rank} · €{t.marketValueEurM}M
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {renderMatchdayFilterBar()}

                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {dayFilteredMatches.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-500">
                        <p>
                          Tidak ada jadwal pertandingan Play-off Antarkonfederasi pada{' '}
                          <span className="font-semibold text-slate-700">
                            {selectedMatchDay !== null ? formatIndonesianDate(selectedMatchDay, true) : 'hari ini'}
                          </span>
                          .
                        </p>
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                          {prevMatchDay !== null && (
                            <button
                              type="button"
                              onClick={() => setSelectedMatchDay(prevMatchDay)}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Hasil Sebelumnya ({formatIndonesianDate(prevMatchDay, true)})
                            </button>
                          )}
                          {nextMatchDay !== null && (
                            <button
                              type="button"
                              onClick={() => setSelectedMatchDay(nextMatchDay)}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              Jadwal Berikutnya ({formatIndonesianDate(nextMatchDay, true)})
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      dayFilteredMatches.map((m) => {
                        const h = state.teams[m.homeTeamId];
                        const a = state.teams[m.awayTeamId];
                        const venue = getMatchVenueDisplay(m, state.teams);
                        return (
                          <div
                            key={m.id}
                            className="flex flex-col justify-between gap-2 px-4 py-3.5 text-sm sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs text-slate-500">
                                {formatIndonesianDate(m.matchDate || m.simDay, true)} · {m.kickoffTime} · {m.roundName}
                              </p>
                              <p className="mt-0.5 font-medium text-slate-900">
                                {h.flag} {h.name} vs {a.flag} {a.name}
                              </p>
                              <MatchContextBadge match={m} state={state} />
                              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                                <span>
                                  {venue.venueName} · {venue.venueCountry} (Tempat Netral)
                                </span>
                              </p>
                              <div className="max-w-sm">
                                <StrengthComparisonBar home={h} away={a} isNeutralVenue={m.isNeutralVenue} />
                              </div>
                            </div>
                            {renderMatchAction(m)}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // ==================== CONFEDERATION TAB (AFC, CAF, CONCACAF, CONMEBOL, OFC, UEFA) ====================
  const cfg = CONFEDERATION_CONFIGS[activeTab];
  const cs = state.confederations[activeTab];
  const confColor = getConfColor(activeTab);
  const roundRule = getQualificationRoundRule(activeTab, selectedRound);
  const roundArchive = cs.roundHistory?.[selectedRound];
  const isViewingArchivedRound = Boolean(roundArchive) && (selectedRound < cs.currentRound || cs.completed);
  const isRoundCompleted = Boolean(roundArchive?.completed);

  const groupsToRender: Group[] = isViewingArchivedRound
    ? roundArchive?.groups ?? []
    : selectedRound === cs.currentRound
      ? cs.groups
      : [];

  // Compute live top-4 runners-up for CAF R1 or top-2 thirds for CONCACAF R3 when active
  const liveZoneSpecialIds = (() => {
    const set = new Set<string>();
    if (groupsToRender.length === 0) return set;
    if (activeTab === 'CAF' && selectedRound === 1) {
      const runners: GroupStandingRow[] = [];
      groupsToRender.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        if (sorted[1]) runners.push(sorted[1]);
      });
      sortStandings(runners, state.teams)
        .slice(0, 4)
        .forEach((r) => set.add(r.teamId));
    } else if (activeTab === 'CONCACAF' && selectedRound === 3) {
      const thirds: GroupStandingRow[] = [];
      groupsToRender.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        if (sorted[2]) thirds.push(sorted[2]);
      });
      sortStandings(thirds, state.teams)
        .slice(0, 2)
        .forEach((r) => set.add(r.teamId));
    }
    return set;
  })();

  const getGroupRowBadge = (teamId: string, posIdx: number): { label: string; cls: string } => {
    if (roundArchive) {
      if (roundArchive.worldCupQualifiedIds.includes(teamId)) {
        return { label: 'Lolos Piala Dunia', cls: 'bg-emerald-600 text-white' };
      }
      if (roundArchive.playoffQualifiedIds.includes(teamId)) {
        return { label: 'Zona Inter-Playoff', cls: 'bg-amber-500 text-white' };
      }
      if (roundArchive.advancedTeamIds.includes(teamId)) {
        return { label: `Lolos Putaran ${selectedRound + 1}`, cls: 'bg-sky-600 text-white' };
      }
      return { label: 'Gugur', cls: 'bg-slate-200 text-slate-600' };
    }

    // Live active zone calculation
    if (activeTab === 'CONMEBOL') {
      if (posIdx < 6) return { label: 'Zona Piala Dunia', cls: 'bg-emerald-100 text-emerald-800' };
      if (posIdx === 6) return { label: 'Zona Inter-Playoff', cls: 'bg-amber-100 text-amber-800' };
      return { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'CAF' && selectedRound === 1) {
      if (posIdx === 0) return { label: 'Zona Piala Dunia', cls: 'bg-emerald-100 text-emerald-800' };
      if (posIdx === 1) {
        return liveZoneSpecialIds.has(teamId)
          ? { label: 'Top 4 Runner-up (R2)', cls: 'bg-amber-100 text-amber-800' }
          : { label: 'Runner-up (Tunggu)', cls: 'bg-slate-100 text-slate-600' };
      }
      return { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'UEFA' && selectedRound === 1) {
      if (posIdx === 0) return { label: 'Zona Piala Dunia', cls: 'bg-emerald-100 text-emerald-800' };
      if (posIdx === 1) return { label: 'Zona Play-off UEFA', cls: 'bg-sky-100 text-sky-800' };
      return { label: 'Kandidat / Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'AFC' && selectedRound === 2) {
      return posIdx < 2
        ? { label: 'Zona Putaran 3', cls: 'bg-sky-100 text-sky-800' }
        : { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'AFC' && selectedRound === 3) {
      if (posIdx < 2) return { label: 'Zona Piala Dunia', cls: 'bg-emerald-100 text-emerald-800' };
      if (posIdx < 4) return { label: 'Zona Putaran 4', cls: 'bg-amber-100 text-amber-800' };
      return { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'AFC' && selectedRound === 4) {
      if (posIdx === 0) return { label: 'Zona Piala Dunia', cls: 'bg-emerald-100 text-emerald-800' };
      if (posIdx === 1) return { label: 'Zona Putaran 5', cls: 'bg-amber-100 text-amber-800' };
      return { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'CONCACAF' && selectedRound === 2) {
      return posIdx < 2
        ? { label: 'Zona Putaran 3', cls: 'bg-sky-100 text-sky-800' }
        : { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'CONCACAF' && selectedRound === 3) {
      if (posIdx < 2) return { label: 'Zona Piala Dunia', cls: 'bg-emerald-100 text-emerald-800' };
      if (posIdx === 2) {
        return liveZoneSpecialIds.has(teamId)
          ? { label: 'Top 2 Peringkat 3 (Play-off)', cls: 'bg-amber-100 text-amber-800' }
          : { label: 'Peringkat 3 (Tunggu)', cls: 'bg-slate-100 text-slate-600' };
      }
      return { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    if (activeTab === 'OFC' && selectedRound === 2) {
      return posIdx < 2
        ? { label: 'Zona Putaran 3', cls: 'bg-sky-100 text-sky-800' }
        : { label: 'Gugur', cls: 'bg-slate-100 text-slate-500' };
    }
    return { label: '-', cls: 'bg-slate-100 text-slate-500' };
  };

  // Group knockout matches by tieId for cleaner knockout visualization
  const knockoutTies: TieGroup[] = (() => {
    if (groupsToRender.length > 0) return [];
    const map = new Map<string, Match[]>();
    for (const m of roundMatches) {
      const key = m.tieId ?? m.id;
      const list = map.get(key);
      if (list) list.push(m);
      else map.set(key, [m]);
    }
    const list: TieGroup[] = [];
    for (const ms of map.values()) {
      const resolved = resolveTieSummary(ms, state);
      if (resolved) list.push(resolved);
    }
    return list;
  })();

  const getTieWinnerBadge = (teamId: string): string => {
    if (roundArchive?.worldCupQualifiedIds.includes(teamId)) return 'Lolos Piala Dunia';
    if (roundArchive?.playoffQualifiedIds.includes(teamId)) return 'Lolos Inter-Playoff';
    if (activeTab === 'UEFA' && selectedRound === 2) return 'Lolos ke Final / PD';
    if (activeTab === 'AFC' && selectedRound === 5) return 'Lolos Inter-Playoff';
    if (activeTab === 'CAF' && selectedRound === 2) return 'Lolos Inter-Playoff';
    if (activeTab === 'OFC' && selectedRound === 3) return 'Lolos Putaran Final / PD';
    return `Lolos Putaran ${selectedRound + 1}`;
  };

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      {renderConfSidebar()}

      <div className="min-w-0 flex-1 space-y-6">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {/* Visual Confederation Banner */}
          <div className="relative overflow-hidden bg-slate-950 p-6 text-white">
            <img
              src="/src/assets/images/worldcup_qualifiers_map_1796098487898.jpg"
              alt={cfg.fullName}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover opacity-30"
            />
            <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div className="flex items-start gap-4">
                <ConfederationEmblem confederation={activeTab} size={46} className="mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-emerald-400">
                    {activeTab} · Alokasi Slot: {cfg.directSlots + cfg.hostSlots} Langsung
                    {cfg.playoffSlots > 0 ? ` + ${cfg.playoffSlots} Play-off Antarkonfederasi` : ''}
                  </p>
                  <h2 className="mt-0.5 font-display text-2xl font-bold text-white">{cfg.fullName}</h2>
                  <p className="mt-1 text-xs text-slate-300">{cfg.formatSummary}</p>
                </div>
              </div>

              <div className="flex max-w-full flex-wrap items-center gap-2 shrink-0">
                {pendingDrawForConf && onOpenDraw && (
                  <button
                    type="button"
                    onClick={onOpenDraw}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Buka Undian {activeTab}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Clickable Round Stepper */}
            <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2 border-t border-slate-800/90 pt-4">
              {Array.from({ length: cs.totalRounds }).map((_, idx) => {
                const roundNum = idx + 1;
                const done = cs.completed || roundNum < cs.currentRound;
                const current = !cs.completed && roundNum === cs.currentRound;
                const unlocked = roundNum <= cs.currentRound;
                const isSelected = selectedRound === roundNum;

                return (
                  <button
                    key={roundNum}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => unlocked && setSelectedRound(roundNum)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-all ${
                      isSelected ? 'ring-2 ring-emerald-400 ring-offset-1 ring-offset-slate-950' : ''
                    } ${
                      done
                        ? 'border-emerald-500/40 bg-emerald-950/70 text-emerald-200 hover:bg-emerald-900/80'
                        : current
                          ? 'border-amber-400/60 bg-amber-950/70 font-semibold text-amber-200 hover:bg-amber-900/80'
                          : 'cursor-not-allowed border-slate-800 bg-slate-900/60 text-slate-500 opacity-60'
                    }`}
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <span className="font-mono text-[11px] tabular-nums">{roundNum}</span>
                    )}
                    <span>Putaran {roundNum}</span>
                  </button>
                );
              })}
              <div className="ml-auto flex items-center gap-3">
                <SlotPipMatrix
                  directTotal={cfg.directSlots + cfg.hostSlots}
                  directFilled={cs.directQualifiedIds.length}
                  playoffTotal={cfg.playoffSlots}
                  playoffFilled={cs.playoffQualifiedIds.length}
                  color={confColor.primary}
                />
              </div>
            </div>
          </div>

          {/* Sub-tab Toolbar & Status */}
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-3 sm:flex-row sm:items-center">
            <div className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">
                Menampilkan Putaran {selectedRound}/{cs.totalRounds}:
              </span>{' '}
              {isViewingArchivedRound
                ? `Arsip Putaran ${selectedRound} Selesai`
                : cs.roundDescription}
            </div>

            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 shrink-0">
              {[
                { id: 'STANDINGS', label: roundRule.format === 'KNOCKOUT' ? 'Bagan Gugur' : 'Klasemen Grup' },
                { id: 'FIXTURES', label: `Jadwal Per Hari (${roundMatches.length})` },
                { id: 'POTS', label: 'Pot Pengundian' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id as 'STANDINGS' | 'FIXTURES' | 'POTS')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-5 p-6">
            {/* Explicit Round Qualification Rule Banner */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-slate-700">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 text-sky-700 shrink-0" />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-sm font-bold text-slate-900">{roundRule.title}</p>
                    <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                      {roundRule.format === 'GROUP' ? 'Fase Grup' : roundRule.format === 'LEAGUE' ? 'Liga Tunggal' : 'Sistem Gugur'}
                    </span>
                  </div>
                  <p className="leading-relaxed">{roundRule.ruleText}</p>
                  <p className="font-semibold text-sky-900">Aturan Lolos: {roundRule.advancementSummary}</p>
                  <p className="text-[11px] text-slate-500">{roundRule.tiebreakerText}</p>
                </div>
              </div>
            </div>

            {/* Archived Round Summary OR Overall Confederation Qualifiers */}
            {roundArchive && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs">
                <p className="flex items-center gap-1.5 font-display font-bold text-emerald-900">
                  <Trophy className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Hasil Resmi Putaran {selectedRound}: {roundArchive.summaryNote}</span>
                </p>
                {roundArchive.worldCupQualifiedIds.length > 0 && (
                  <p className="mt-1.5 text-emerald-800">
                    <strong>Lolos Piala Dunia ({roundArchive.worldCupQualifiedIds.length}):</strong>{' '}
                    {roundArchive.worldCupQualifiedIds
                      .map((id) => `${state.teams[id]?.flag} ${state.teams[id]?.name}`)
                      .join(', ')}
                  </p>
                )}
                {roundArchive.playoffQualifiedIds.length > 0 && (
                  <p className="mt-1 text-amber-800">
                    <strong>Lolos Inter-Playoff ({roundArchive.playoffQualifiedIds.length}):</strong>{' '}
                    {roundArchive.playoffQualifiedIds
                      .map((id) => `${state.teams[id]?.flag} ${state.teams[id]?.name}`)
                      .join(', ')}
                  </p>
                )}
                {roundArchive.worldCupQualifiedIds.length === 0 &&
                  roundArchive.playoffQualifiedIds.length === 0 &&
                  roundArchive.advancedTeamIds.length > 0 && (
                    <p className="mt-1.5 text-sky-900">
                      <strong>Lolos ke Putaran {selectedRound + 1} ({roundArchive.advancedTeamIds.length}):</strong>{' '}
                      {roundArchive.advancedTeamIds
                        .map((id) => `${state.teams[id]?.flag} ${state.teams[id]?.name}`)
                        .join(', ')}
                    </p>
                  )}
              </div>
            )}

            {!roundArchive && cs.directQualifiedIds.length > 0 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-4 py-3 text-xs font-medium text-emerald-800">
                Lolos ke Piala Dunia ({cs.directQualifiedIds.length}):{' '}
                {cs.directQualifiedIds
                  .map((id) => `${state.teams[id]?.flag} ${state.teams[id]?.name}`)
                  .join(', ')}
              </div>
            )}

            {subTab === 'STANDINGS' && (
              <div>
                {groupsToRender.length === 0 ? (
                  <div className="space-y-4">
                    {pendingDrawForConf &&
                    selectedRound === cs.currentRound &&
                    roundMatches.length === 0 ? (
                      <div className="grid grid-cols-1 items-center gap-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 md:grid-cols-5">
                        <div className="h-36 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 md:col-span-2">
                          <img
                            src="/src/assets/images/draw_studio_stage_1796098488022.jpg"
                            alt="Menunggu Pengundian"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <h3 className="font-display text-base font-bold text-slate-900">
                            Grup &amp; Jadwal {activeTab} Putaran {cs.currentRound} Belum Ditampilkan
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            Pengundian untuk putaran ini belum dilakukan. Putar bola pot di menu Pengundian untuk membentuk grup dan jadwal resmi.
                          </p>
                          {onOpenDraw && (
                            <button
                              type="button"
                              onClick={onOpenDraw}
                              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              <span>Buka Undian {activeTab}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : knockoutTies.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                        Belum ada hasil pertandingan pada Putaran {selectedRound}.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {knockoutTies.map((tie) => {
                          const t1 = state.teams[tie.team1Id];
                          const t2 = state.teams[tie.team2Id];
                          if (!t1 || !t2) return null;
                          const winnerBadge1 = tie.decidedWinnerId === t1.id ? getTieWinnerBadge(t1.id) : null;
                          const winnerBadge2 = tie.decidedWinnerId === t2.id ? getTieWinnerBadge(t2.id) : null;

                          return (
                            <div
                              key={tie.tieId}
                              className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                            >
                              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                                <span className="font-display text-xs font-bold text-slate-900">{tie.tieTitle}</span>
                                <span className="font-mono text-[11px] font-semibold text-slate-600">
                                  {tie.summaryText}
                                </span>
                              </div>

                              <div className="space-y-2 p-4">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span
                                    className={`font-semibold ${
                                      tie.decidedWinnerId === t1.id ? 'text-emerald-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {t1.flag} {t1.name}
                                  </span>
                                  {winnerBadge1 ? (
                                    <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                      {winnerBadge1}
                                    </span>
                                  ) : tie.decidedWinnerId ? (
                                    <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                      Gugur
                                    </span>
                                  ) : null}
                                </div>

                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span
                                    className={`font-semibold ${
                                      tie.decidedWinnerId === t2.id ? 'text-emerald-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {t2.flag} {t2.name}
                                  </span>
                                  {winnerBadge2 ? (
                                    <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                      {winnerBadge2}
                                    </span>
                                  ) : tie.decidedWinnerId ? (
                                    <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                      Gugur
                                    </span>
                                  ) : null}
                                </div>

                                <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/70">
                                  {tie.matches.map((m) => {
                                    const mh = state.teams[m.homeTeamId];
                                    const ma = state.teams[m.awayTeamId];
                                    const venue = getMatchVenueDisplay(m, state.teams);
                                    return (
                                      <div
                                        key={m.id}
                                        className="flex flex-col justify-between gap-2 px-3 py-2.5 text-xs sm:flex-row sm:items-center"
                                      >
                                        <div className="min-w-0">
                                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                                            {m.leg ? `Leg ${m.leg} · ` : ''}
                                            {formatIndonesianDate(m.matchDate || m.simDay, true)} · {m.kickoffTime}
                                          </p>
                                          <p className="font-medium text-slate-800">
                                            {mh?.flag} {mh?.id} vs {ma?.flag} {ma?.id}
                                          </p>
                                          <p className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                            <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                                            <span>
                                              {venue.venueName} · {venue.venueCountry}
                                            </span>
                                          </p>
                                        </div>
                                        {renderMatchAction(m)}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className={
                      groupsToRender.length === 1
                        ? 'grid grid-cols-1 gap-6'
                        : 'grid grid-cols-1 gap-5 xl:grid-cols-2'
                    }
                  >
                    {groupsToRender.map((group) => (
                      <div key={group.id} className="overflow-hidden rounded-lg border border-slate-200">
                        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                          <h3 className="font-display text-sm font-bold text-slate-900">{group.name}</h3>
                          <span className="text-xs text-slate-500">Putaran {group.roundNumber}</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-200 text-slate-500">
                              <tr>
                                <th className="px-2 py-2 font-medium">#</th>
                                <th className="px-2.5 py-2 font-medium">Negara</th>
                                <th className="px-1.5 py-2 text-right font-medium">Main</th>
                                <th className="px-1.5 py-2 text-right font-medium">M</th>
                                <th className="px-1.5 py-2 text-right font-medium">S</th>
                                <th className="px-1.5 py-2 text-right font-medium">K</th>
                                <th className="px-1.5 py-2 text-right font-medium">SG</th>
                                <th className="px-2 py-2 text-right font-medium">Poin</th>
                                <th className="px-2.5 py-2 font-medium">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {group.standings.map((row, idx) => {
                                const team = state.teams[row.teamId];
                                if (!team) return null;
                                const badge = getGroupRowBadge(row.teamId, idx);
                                const isAdvancing =
                                  badge.cls.includes('emerald') ||
                                  badge.cls.includes('sky') ||
                                  badge.cls.includes('amber');

                                return (
                                  <tr
                                    key={row.teamId}
                                    className={
                                      badge.cls.includes('emerald')
                                        ? 'bg-emerald-50/45'
                                        : badge.cls.includes('sky')
                                          ? 'bg-sky-50/35'
                                          : badge.cls.includes('amber')
                                            ? 'bg-amber-50/35'
                                            : ''
                                    }
                                  >
                                    <td className="px-2 py-2 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                                    <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                                      {team.flag} {team.name}
                                    </td>
                                    <td className="px-1.5 py-2 text-right font-mono tabular-nums text-slate-600">{row.played}</td>
                                    <td className="px-1.5 py-2 text-right font-mono tabular-nums text-slate-600">{row.won}</td>
                                    <td className="px-1.5 py-2 text-right font-mono tabular-nums text-slate-600">{row.drawn}</td>
                                    <td className="px-1.5 py-2 text-right font-mono tabular-nums text-slate-600">{row.lost}</td>
                                    <td className="px-1.5 py-2 text-right font-mono tabular-nums text-slate-600">
                                      {row.gd > 0 ? `+${row.gd}` : row.gd}
                                    </td>
                                    <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                                      {row.points}
                                    </td>
                                    <td className="px-2.5 py-2 whitespace-nowrap">
                                      <span
                                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                          isAdvancing ? badge.cls : 'bg-slate-100 text-slate-500'
                                        }`}
                                      >
                                        {badge.label}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {subTab === 'FIXTURES' && (
              <div>
                {renderMatchdayFilterBar()}

                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {roundMatches.length === 0 ? (
                    <div className="px-6 py-10 text-center text-xs text-slate-500">
                      Jadwal pertandingan {activeTab} Putaran {selectedRound} belum ditampilkan karena pengundian belum dilakukan.
                    </div>
                  ) : dayFilteredMatches.length === 0 ? (
                    <div className="px-6 py-10 text-center text-xs text-slate-500">
                      <p>
                        Tidak ada jadwal pertandingan {activeTab} pada{' '}
                        <span className="font-semibold text-slate-700">
                          {selectedMatchDay !== null ? formatIndonesianDate(selectedMatchDay, true) : 'hari ini'}
                        </span>
                        {selectedMatchDay === state.currentDay ? ' (Hari Aktif Simulasi).' : '.'}
                      </p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        {prevMatchDay !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedMatchDay(prevMatchDay)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Hasil Sebelumnya ({formatIndonesianDate(prevMatchDay, true)})
                          </button>
                        )}
                        {nextMatchDay !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedMatchDay(nextMatchDay)}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            Jadwal Berikutnya ({formatIndonesianDate(nextMatchDay, true)})
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    dayFilteredMatches.map((m) => {
                      const h = state.teams[m.homeTeamId];
                      const a = state.teams[m.awayTeamId];
                      if (!h || !a) return null;
                      const venue = getMatchVenueDisplay(m, state.teams);
                      return (
                        <div
                          key={m.id}
                          className="flex flex-col justify-between gap-3 px-4 py-3.5 text-xs sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-slate-600 tabular-nums">
                              {formatIndonesianDate(m.matchDate || m.simDay, true)} · {m.kickoffTime}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-600">{m.roundName}</span>
                            <div className="mt-0.5 text-sm font-medium text-slate-900">
                              {h.flag} {h.name} vs {a.flag} {a.name}
                            </div>
                            <MatchContextBadge match={m} state={state} />
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                              <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                              <span>
                                {venue.venueName} · {venue.venueCountry}
                                {m.isNeutralVenue ? ' (Tempat Netral)' : ''}
                              </span>
                            </p>
                            <div className="max-w-sm">
                              <StrengthComparisonBar home={h} away={a} isNeutralVenue={m.isNeutralVenue} />
                            </div>
                          </div>
                          {renderMatchAction(m)}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {subTab === 'POTS' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {cs.pots.map((pot) => (
                  <div key={pot.potNumber} className="rounded-lg border border-slate-200 p-4">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Pot Unggulan {pot.potNumber} (Putaran {cs.currentRound})
                    </h3>
                    <ul className="mt-3 divide-y divide-slate-100 text-xs">
                      {pot.teamIds.map((tid) => {
                        const t = state.teams[tid];
                        if (!t) return null;
                        return (
                          <li key={tid} className="flex items-center justify-between py-1.5">
                            <span className="font-medium text-slate-900">
                              {t.flag} {t.name}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              #{t.rank} · {t.fifaPoints.toFixed(0)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
