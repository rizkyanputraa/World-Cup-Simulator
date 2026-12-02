import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, MapPin, Play, Sparkles, Star, Trophy } from 'lucide-react';
import { computeTournamentAwards } from '../engine/awards';
import { formatIndonesianDate } from '../engine/calendar';
import {
  getMatchVenueDisplay,
  getQualificationRoundRule,
  resolveSyncedMatchDay,
} from '../engine/qualificationRules';
import { sortStandings } from '../engine/qualificationSystem';
import { GroupStandingRow, Match, TournamentState } from '../engine/types';
import { AwardsLeaderboardSection } from './AwardsLeaderboardSection';
import { MatchContextBadge } from './MatchContextBadge';
import { ConfederationEmblem } from './VisualPrimitives';

interface WorldCupTournamentViewProps {
  state: TournamentState;
  busy?: boolean;
  onSimulateSingleMatch?: (matchId: string) => void;
  onSelectMatch: (match: Match) => void;
  onGoToDraw: () => void;
}

export function WorldCupTournamentView({
  state,
  busy = false,
  onSimulateSingleMatch,
  onSelectMatch,
  onGoToDraw,
}: WorldCupTournamentViewProps) {
  const [tab, setTab] = useState<'GROUPS' | 'THIRDS' | 'BRACKET' | 'AWARDS' | 'SCHEDULE'>('GROUPS');
  const [selectedMatchDay, setSelectedMatchDay] = useState<number | null>(null);

  const wcMatches = useMemo(
    () =>
      state.matches
        .filter((m) => m.stage.startsWith('WC_'))
        .sort((a, b) => a.simDay - b.simDay || a.kickoffTime.localeCompare(b.kickoffTime)),
    [state.matches]
  );

  const wcMatchDays = useMemo(() => {
    return Array.from(new Set(wcMatches.map((m) => m.simDay))).sort((a, b) => a - b);
  }, [wcMatches]);

  useEffect(() => {
    setSelectedMatchDay(
      resolveSyncedMatchDay(wcMatchDays, state.currentDay, state.phase === 'COMPLETED')
    );
  }, [wcMatchDays, state.currentDay, state.phase]);

  const dayFilteredWcMatches = useMemo(() => {
    if (selectedMatchDay === null) return [];
    return wcMatches.filter((m) => m.simDay === selectedMatchDay);
  }, [wcMatches, selectedMatchDay]);

  const thirdPlaceRows = useMemo(() => {
    const rows: Array<GroupStandingRow & { groupName: string }> = [];
    state.worldCupGroups.forEach((g) => {
      const sorted = sortStandings(g.standings, state.teams);
      if (sorted[2]) {
        rows.push({ ...sorted[2], groupName: g.name });
      }
    });
    return rows.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.gd !== a.gd) return b.gd - a.gd;
      if (b.gf !== a.gf) return b.gf - a.gf;
      return (state.teams[b.teamId]?.fifaPoints ?? 0) - (state.teams[a.teamId]?.fifaPoints ?? 0);
    });
  }, [state.worldCupGroups, state.teams]);

  const top8ThirdIds = useMemo(() => new Set(thirdPlaceRows.slice(0, 8).map((r) => r.teamId)), [thirdPlaceRows]);

  const wcGroupMatches = useMemo(() => wcMatches.filter((m) => m.stage === 'WC_GROUP'), [wcMatches]);
  const groupStageDone = wcGroupMatches.length === 72 && wcGroupMatches.every((m) => m.played);

  const qualifiedCount = Object.values(state.teams).filter((t) => t.qualifiedForWorldCup).length;
  const finalsRule = getQualificationRoundRule('FIFA', 1);
  const wcAwards = useMemo(() => computeTournamentAwards(state, 'WORLD_CUP'), [state]);

  if (
    state.worldCupGroups.length === 0 ||
    state.phase === 'QUALIFICATION' ||
    state.phase === 'WC_DRAW_READY' ||
    state.phase === 'WC_DRAW_IN_PROGRESS'
  ) {
    return (
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-white">
        <div className="grid grid-cols-1 items-stretch md:grid-cols-12">
          <div className="relative min-h-[260px] bg-slate-900 md:col-span-5">
            <img
              src="/src/assets/images/trophy_crest_showcase_1796098490202.jpg"
              alt="Trofi Emas Piala Dunia FIFA 2026"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-slate-950/85" />
          </div>
          <div className="flex flex-col justify-center p-8 md:col-span-7 md:p-10">
            <p className="text-xs font-semibold text-amber-400">
              Putaran Final Piala Dunia FIFA 2026 · 48 Negara · 12 Grup
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-white md:text-3xl [text-wrap:balance]">
              Putaran Final Piala Dunia 2026 Belum Dimulai
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
              Grup dan jadwal putaran final belum ditampilkan sebelum seluruh jalur kualifikasi rampung dan pengundian 12 grup selesai dilakukan. Saat ini{' '}
              <span className="font-mono font-bold text-white tabular-nums">{qualifiedCount} / 48</span> negara telah lolos.
            </p>
            <div className="mt-5 h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((qualifiedCount / 48) * 100))}%` }}
              />
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={onGoToDraw}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Ke Menu Pengundian Grup</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const champion = state.championTeamId ? state.teams[state.championTeamId] : null;
  const runnerUp = state.runnerUpTeamId ? state.teams[state.runnerUpTeamId] : null;
  const thirdPlace = state.thirdPlaceTeamId ? state.teams[state.thirdPlaceTeamId] : null;

  const knockoutStages: Array<{ stage: Match['stage']; title: string; winBadge: string }> = [
    { stage: 'WC_R32', title: 'Babak 32 Besar', winBadge: 'Lolos 16 Besar' },
    { stage: 'WC_R16', title: 'Babak 16 Besar', winBadge: 'Lolos Perempat Final' },
    { stage: 'WC_QF', title: 'Perempat Final', winBadge: 'Lolos Semifinal' },
    { stage: 'WC_SF', title: 'Semifinal', winBadge: 'Lolos Final' },
    { stage: 'WC_THIRD', title: 'Perebutan Tempat Ke-3', winBadge: 'Peringkat Ke-3' },
    { stage: 'WC_FINAL', title: 'Final Piala Dunia 2026', winBadge: 'Juara Dunia 2026' },
  ];

  const currentDayIdx = selectedMatchDay !== null ? wcMatchDays.indexOf(selectedMatchDay) : -1;
  const prevWcDay =
    selectedMatchDay === null
      ? null
      : [...wcMatchDays].reverse().find((d) => d < selectedMatchDay) ?? null;
  const nextWcDay =
    selectedMatchDay === null ? null : wcMatchDays.find((d) => d > selectedMatchDay) ?? null;
  const wcDaySelectOptions = useMemo(() => {
    const opts = wcMatchDays.map((day, idx) => {
      const list = wcMatches.filter((m) => m.simDay === day);
      const done = list.filter((m) => m.played).length;
      return {
        day,
        label: `Hari #${idx + 1} · ${formatIndonesianDate(day, true)} (${done}/${list.length} laga)`,
      };
    });
    if (
      selectedMatchDay === state.currentDay &&
      !wcMatchDays.includes(state.currentDay)
    ) {
      opts.push({
        day: state.currentDay,
        label: `Hari Aktif · ${formatIndonesianDate(state.currentDay, true)} (0 laga)`,
      });
      opts.sort((a, b) => a.day - b.day);
    }
    return opts;
  }, [wcMatchDays, wcMatches, selectedMatchDay, state.currentDay]);

  return (
    <div className="space-y-6">
      {/* Champion Celebration Banner */}
      {champion && (
        <section className="overflow-hidden rounded-xl border border-amber-500/40 bg-slate-950 text-white">
          <div className="grid grid-cols-1 items-stretch md:grid-cols-3">
            <div className="relative min-h-[220px] bg-slate-900">
              <img
                src="/src/assets/images/championship_trophy_gold_1796094932378.jpg"
                alt="Trofi Juara Piala Dunia FIFA 2026"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-center p-6 md:col-span-2 md:p-8">
              <p className="text-xs font-semibold tracking-wide text-amber-400">
                Juara Resmi Simulasi Piala Dunia FIFA 2026
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">
                {champion.flag} {champion.name}
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                Peringkat FIFA #{champion.rank} ({champion.fifaPoints.toFixed(2)} poin) · Nilai Skuad €{champion.marketValueEurM}M
              </p>
              <div className="mt-5 flex flex-wrap gap-6 border-t border-slate-800 pt-4 text-xs text-slate-300">
                {runnerUp && (
                  <div>
                    <span className="text-slate-500">Runner-up:</span>{' '}
                    <span className="font-semibold text-white">
                      {runnerUp.flag} {runnerUp.name}
                    </span>
                  </div>
                )}
                {thirdPlace && (
                  <div>
                    <span className="text-slate-500">Peringkat 3:</span>{' '}
                    <span className="font-semibold text-white">
                      {thirdPlace.flag} {thirdPlace.name}
                    </span>
                  </div>
                )}
              </div>

              {(wcAwards.goldenBoot || wcAwards.topAssist || wcAwards.bestPlayer) && (
                <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-800 pt-4 sm:grid-cols-3">
                  {wcAwards.goldenBoot && (
                    <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
                      <p className="flex items-center gap-1 text-[10px] font-semibold text-amber-400">
                        <Trophy className="h-3 w-3" />
                        <span>Sepatu Emas</span>
                      </p>
                      <p className="mt-0.5 truncate font-semibold text-white">{wcAwards.goldenBoot.playerName}</p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {wcAwards.goldenBoot.teamFlag} {wcAwards.goldenBoot.teamId} · {wcAwards.goldenBoot.goals} Gol
                      </p>
                    </div>
                  )}
                  {wcAwards.topAssist && (
                    <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
                      <p className="flex items-center gap-1 text-[10px] font-semibold text-sky-400">
                        <Sparkles className="h-3 w-3" />
                        <span>Raja Assist</span>
                      </p>
                      <p className="mt-0.5 truncate font-semibold text-white">{wcAwards.topAssist.playerName}</p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {wcAwards.topAssist.teamFlag} {wcAwards.topAssist.teamId} · {wcAwards.topAssist.assists} Assist
                      </p>
                    </div>
                  )}
                  {wcAwards.bestPlayer && (
                    <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
                      <p className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                        <Star className="h-3 w-3" />
                        <span>Bola Emas</span>
                      </p>
                      <p className="mt-0.5 truncate font-semibold text-white">{wcAwards.bestPlayer.playerName}</p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {wcAwards.bestPlayer.teamFlag} {wcAwards.bestPlayer.teamId} · {wcAwards.bestPlayer.avgRating.toFixed(2)}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Visual Finals Header & Sub-navigation */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 px-6 py-5 text-white">
        <img
          src="/src/assets/images/hero_stadium_2026_1796094931528.jpg"
          alt="Stadion Putaran Final Piala Dunia 2026"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-400">
              Turnamen Utama · Amerika Serikat, Meksiko &amp; Kanada
            </p>
            <h2 className="mt-0.5 font-display text-xl font-bold text-white">
              Putaran Final Piala Dunia FIFA 2026
            </h2>
            <p className="mt-0.5 text-xs text-slate-300">
              2 teratas tiap grup + 8 peringkat ketiga terbaik lolos ke Babak 32 Besar.
            </p>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-900/90 p-1 border border-slate-800">
            {[
              { id: 'GROUPS', label: '12 Grup (A-L)' },
              { id: 'THIRDS', label: 'Peringkat 3 Terbaik' },
              { id: 'BRACKET', label: 'Fase Gugur (32 Besar)' },
              { id: 'AWARDS', label: 'Penghargaan' },
              { id: 'SCHEDULE', label: `Jadwal Per Hari (${wcMatches.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === t.id ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Finals Rule Banner */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-slate-700">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 text-sky-700 shrink-0" />
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-slate-900">{finalsRule.title}</p>
            <p>{finalsRule.ruleText}</p>
            <p className="font-semibold text-sky-900">Aturan Lolos: {finalsRule.advancementSummary}</p>
            <p className="text-[11px] text-slate-500">{finalsRule.tiebreakerText}</p>
          </div>
        </div>
      </div>

      {tab === 'GROUPS' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-3">
          {state.worldCupGroups.map((g) => (
            <div key={g.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <span className="font-display text-sm font-bold text-slate-900">{g.name}</span>
                <span className="text-[11px] font-medium text-slate-500">Top 2 + Peringkat 3</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Negara</th>
                    <th className="px-2 py-2 text-right font-medium">Main</th>
                    <th className="px-2 py-2 text-right font-medium">SG</th>
                    <th className="px-2 py-2 text-right font-medium">Poin</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {g.standings.map((row, idx) => {
                    const team = state.teams[row.teamId];
                    if (!team) return null;
                    const isTop2 = idx < 2;
                    const isQualifiedThird = idx === 2 && top8ThirdIds.has(row.teamId);

                    const badge = isTop2
                      ? {
                          label: groupStageDone ? 'Lolos 32 Besar' : 'Zona 32 Besar',
                          cls: groupStageDone ? 'bg-emerald-600 text-white' : 'bg-emerald-100 text-emerald-800',
                        }
                      : isQualifiedThird
                        ? {
                            label: groupStageDone ? 'Lolos (Pos 3)' : 'Zona Pos 3',
                            cls: groupStageDone ? 'bg-amber-600 text-white' : 'bg-amber-100 text-amber-800',
                          }
                        : {
                            label: groupStageDone ? 'Gugur' : idx === 2 ? 'Posisi 3' : 'Zona Gugur',
                            cls: 'bg-slate-100 text-slate-500',
                          };

                    return (
                      <tr
                        key={row.teamId}
                        className={isTop2 ? 'bg-emerald-50/45' : isQualifiedThird ? 'bg-amber-50/35' : ''}
                      >
                        <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          <span className="inline-flex items-center gap-1.5">
                            <ConfederationEmblem confederation={team.confederation} size={18} className="shrink-0" />
                            <span>
                              {team.flag} {team.name}
                            </span>
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">{row.played}</td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">
                          {row.gd > 0 ? `+${row.gd}` : row.gd}
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                          {row.points}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {tab === 'THIRDS' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Klasemen Peringkat Ketiga Terbaik (8 Teratas Lolos ke 32 Besar)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Pos</th>
                  <th className="px-4 py-2.5 font-medium">Grup</th>
                  <th className="px-4 py-2.5 font-medium">Negara</th>
                  <th className="px-3 py-2.5 text-right font-medium">Main</th>
                  <th className="px-3 py-2.5 text-right font-medium">M</th>
                  <th className="px-3 py-2.5 text-right font-medium">S</th>
                  <th className="px-3 py-2.5 text-right font-medium">K</th>
                  <th className="px-3 py-2.5 text-right font-medium">SG</th>
                  <th className="px-4 py-2.5 text-right font-medium">Poin</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {thirdPlaceRows.map((r, idx) => {
                  const t = state.teams[r.teamId];
                  if (!t) return null;
                  const qualifies = idx < 8;
                  return (
                    <tr key={r.teamId} className={qualifies ? 'bg-emerald-50/40' : ''}>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">{idx + 1}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.groupName}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {t.flag} {t.name}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.played}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.won}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.drawn}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.lost}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {r.gd > 0 ? `+${r.gd}` : r.gd}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">{r.points}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                            qualifies
                              ? groupStageDone
                                ? 'bg-emerald-600 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {qualifies
                            ? groupStageDone
                              ? 'Lolos 32 Besar'
                              : 'Zona Lolos 32 Besar'
                            : groupStageDone
                              ? 'Gugur'
                              : 'Di Luar 8 Besar'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'BRACKET' && (
        <div className="space-y-6">
          {knockoutStages.map(({ stage, title, winBadge }) => {
            const stageMatches = wcMatches.filter((m) => m.stage === stage);
            if (stageMatches.length === 0) return null;
            return (
              <section key={stage} className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="font-display text-base font-bold text-slate-900">{title}</h3>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                  {stageMatches.map((m) => {
                    const h = state.teams[m.homeTeamId];
                    const a = state.teams[m.awayTeamId];
                    if (!h || !a) return null;
                    const canPlayNow = !m.played && m.simDay === state.currentDay && onSimulateSingleMatch;
                    const venue = getMatchVenueDisplay(m, state.teams);
                    return (
                      <div
                        key={m.id}
                        className="rounded-lg border border-slate-200 p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50"
                      >
                        <p className="text-[11px] text-slate-500">
                          {formatIndonesianDate(m.matchDate || m.simDay, true)} · {m.kickoffTime}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                          <MapPin className="h-2.5 w-2.5 text-emerald-600 shrink-0" />
                          <span className="truncate">
                            {venue.venueName} · {venue.venueCountry}
                          </span>
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                          <span className={m.winnerId === h.id ? 'font-bold text-emerald-700' : 'font-medium text-slate-800'}>
                            {h.flag} {h.name}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-slate-900">
                            {m.played ? m.homeScore : '-'}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                          <span className={m.winnerId === a.id ? 'font-bold text-emerald-700' : 'font-medium text-slate-800'}>
                            {a.flag} {a.name}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-slate-900">
                            {m.played ? m.awayScore : '-'}
                          </span>
                        </div>
                        {m.homePenalties != null && (
                          <p className="mt-1 font-mono text-[11px] text-amber-700 tabular-nums">
                            Penalti: {m.homePenalties} - {m.awayPenalties}
                          </p>
                        )}
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          {m.played && m.winnerId ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              {state.teams[m.winnerId]?.id}: {winBadge}
                            </span>
                          ) : (
                            <span />
                          )}

                          {m.played ? (
                            <button
                              type="button"
                              onClick={() => onSelectMatch(m)}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline shrink-0"
                            >
                              Detail Laga
                            </button>
                          ) : canPlayNow ? (
                            <button
                              type="button"
                              onClick={() => onSimulateSingleMatch(m.id)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded border border-emerald-600/30 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" />
                              <span>Mainkan</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {tab === 'AWARDS' && (
        <AwardsLeaderboardSection
          state={state}
          defaultScope="WORLD_CUP"
          allowScopeSwitch
          title="Rekap Penghargaan Piala Dunia FIFA 2026"
          subtitle="Klasemen Sepatu Emas, Raja Assist, dan Bola Emas putaran final (atau bandingkan dengan kualifikasi)."
        />
      )}

      {tab === 'SCHEDULE' && (
        <div className="space-y-4">
          {selectedMatchDay !== null && (
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Filter Hari Pertandingan · {formatIndonesianDate(selectedMatchDay)} (Hari ke-{selectedMatchDay})
                  {selectedMatchDay === state.currentDay && state.phase !== 'COMPLETED' && (
                    <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      Hari Aktif
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500">
                  Menampilkan {dayFilteredWcMatches.length} laga
                  {currentDayIdx >= 0
                    ? ` · Hari ke ${currentDayIdx + 1} dari ${wcMatchDays.length} hari tanding Piala Dunia`
                    : ` · Tanggal simulasi aktif: ${formatIndonesianDate(state.currentDay, true)}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {state.phase !== 'COMPLETED' && selectedMatchDay !== state.currentDay && (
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
                  disabled={prevWcDay === null}
                  onClick={() => prevWcDay !== null && setSelectedMatchDay(prevWcDay)}
                  aria-label="Hari sebelumnya"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  value={selectedMatchDay}
                  onChange={(e) => setSelectedMatchDay(Number(e.target.value))}
                  aria-label="Pilih hari pertandingan Piala Dunia"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  {wcDaySelectOptions.map((opt) => (
                    <option key={opt.day} value={opt.day}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={nextWcDay === null}
                  onClick={() => nextWcDay !== null && setSelectedMatchDay(nextWcDay)}
                  aria-label="Hari berikutnya"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <section className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {dayFilteredWcMatches.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-slate-500">
                <p>
                  Tidak ada jadwal pertandingan Piala Dunia pada{' '}
                  <span className="font-semibold text-slate-700">
                    {selectedMatchDay !== null ? formatIndonesianDate(selectedMatchDay, true) : 'hari ini'}
                  </span>
                  .
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {prevWcDay !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedMatchDay(prevWcDay)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Hasil Sebelumnya ({formatIndonesianDate(prevWcDay, true)})
                    </button>
                  )}
                  {nextWcDay !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedMatchDay(nextWcDay)}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Jadwal Berikutnya ({formatIndonesianDate(nextWcDay, true)})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              dayFilteredWcMatches.map((m) => {
                const h = state.teams[m.homeTeamId];
                const a = state.teams[m.awayTeamId];
                if (!h || !a) return null;
                const canPlayNow = !m.played && m.simDay === state.currentDay && onSimulateSingleMatch;
                const venue = getMatchVenueDisplay(m, state.teams);
                return (
                  <div key={m.id} className="flex flex-col justify-between gap-2 px-6 py-3.5 text-xs sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-slate-600 tabular-nums">
                        {formatIndonesianDate(m.matchDate || m.simDay, true)} · {m.kickoffTime}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="text-slate-600">{m.roundName}</span>
                      <p className="mt-0.5 text-sm font-medium text-slate-900">
                        {h.flag} {h.name} vs {a.flag} {a.name}
                      </p>
                      <MatchContextBadge match={m} state={state} />
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                        <span>
                          {venue.venueName} · {venue.venueCountry}
                        </span>
                      </p>
                    </div>
                    {m.played ? (
                      <button
                        type="button"
                        onClick={() => onSelectMatch(m)}
                        className="rounded border border-slate-200 px-3 py-1.5 font-mono text-xs font-bold text-slate-900 hover:bg-slate-100 tabular-nums shrink-0"
                      >
                        {m.homeScore} - {m.awayScore}
                        {m.homePenalties != null ? ` (${m.homePenalties}-${m.awayPenalties} P)` : ''}
                      </button>
                    ) : canPlayNow ? (
                      <button
                        type="button"
                        onClick={() => onSimulateSingleMatch(m.id)}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-600 hover:text-white disabled:opacity-50 shrink-0"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span>Mainkan Laga</span>
                      </button>
                    ) : (
                      <span className="text-slate-400">Terjadwal</span>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}
    </div>
  );
}
