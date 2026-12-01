import { useEffect, useMemo, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, MapPin, Search } from 'lucide-react';
import { formatIndonesianDate } from '../engine/calendar';
import { getMatchVenueDisplay, resolveMatchVenue } from '../engine/qualificationRules';
import { Confederation, Match, MatchStage, Player, RankingSnapshot, Team, TournamentState } from '../engine/types';
import { queryInMemoryHistory, type StoredMatchRow, type TeamSnapshotRow } from '../lib/tournamentPersistence';
import { ConfederationEmblem, getConfColor } from './VisualPrimitives';

interface RankingsHistoryViewProps {
  state: TournamentState;
  authToken: string | null;
  firestoreSnapshots?: RankingSnapshot[];
  onSelectMatch: (match: Match) => void;
}

export function RankingsHistoryView({
  state,
  authToken,
  firestoreSnapshots,
  onSelectMatch,
}: RankingsHistoryViewProps) {
  const isCloudStorage = firestoreSnapshots !== undefined;
  const [subTab, setSubTab] = useState<'RANKINGS' | 'PLAYERS' | 'DATABASE'>('RANKINGS');
  const [search, setSearch] = useState('');
  const [confFilter, setConfFilter] = useState<'ALL' | Confederation>('ALL');
  const [selectedTeamId, setSelectedTeamId] = useState<string>('IDN');
  const [teamSnapshots, setTeamSnapshots] = useState<TeamSnapshotRow[]>([]);
  const [teamHistory, setTeamHistory] = useState<StoredMatchRow[]>([]);
  const [dbMatches, setDbMatches] = useState<StoredMatchRow[]>([]);
  const [dbConfFilter, setDbConfFilter] = useState<string>('ALL');
  const [selectedDbDay, setSelectedDbDay] = useState<number | null>(null);

  const rankedTeams = useMemo(() => {
    return Object.values(state.teams)
      .filter((t) => (confFilter === 'ALL' ? true : t.confederation === confFilter))
      .filter((t) =>
        search.trim() === ''
          ? true
          : t.name.toLowerCase().includes(search.toLowerCase()) ||
            t.id.toLowerCase().includes(search.toLowerCase())
      )
      .sort((a, b) => a.rank - b.rank);
  }, [state.teams, confFilter, search]);

  const confederationPowerSummary = useMemo(() => {
    const confs: Confederation[] = ['UEFA', 'CONMEBOL', 'CAF', 'AFC', 'CONCACAF', 'OFC'];
    return confs
      .map((conf) => {
        const members = Object.values(state.teams).filter((t) => t.confederation === conf);
        const avgPoints =
          members.length > 0 ? members.reduce((s, t) => s + t.fifaPoints, 0) / members.length : 0;
        const totalValue = members.reduce((s, t) => s + t.marketValueEurM, 0);
        return {
          conf,
          count: members.length,
          avgPoints,
          totalValue,
          color: getConfColor(conf).primary,
        };
      })
      .sort((a, b) => b.avgPoints - a.avgPoints);
  }, [state.teams]);

  const topPlayers = useMemo(() => {
    const all: Array<Player & { team: Team; avgRating: number }> = [];
    Object.values(state.players).forEach((squad) => {
      squad.forEach((p) => {
        if (p.matchesPlayed > 0) {
          all.push({
            ...p,
            team: state.teams[p.teamId],
            avgRating: Math.round((p.totalRatingPoints / p.matchesPlayed) * 100) / 100,
          });
        }
      });
    });
    return all.sort((a, b) => {
      if (b.goals !== a.goals) return b.goals - a.goals;
      if (b.assists !== a.assists) return b.assists - a.assists;
      return b.avgRating - a.avgRating;
    });
  }, [state.players, state.teams]);

  useEffect(() => {
    if (!selectedTeamId) return;
    if (firestoreSnapshots !== undefined) {
      const res = queryInMemoryHistory({
        matches: state.matches,
        snapshots: firestoreSnapshots,
        teamId: selectedTeamId,
        limit: 40,
      });
      setTeamSnapshots(res.teamSnapshots);
      setTeamHistory(res.matches);
      return;
    }
    if (!authToken) return;
    fetch(`/api/history?teamId=${encodeURIComponent(selectedTeamId)}&limit=40`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Unauthorized'))))
      .then((data) => {
        setTeamSnapshots(data.teamSnapshots ?? []);
        setTeamHistory(data.matches ?? []);
      })
      .catch(() => {});
  }, [selectedTeamId, authToken, firestoreSnapshots, state.matches, state.currentDay, state.dayMatchesCompleted]);

  useEffect(() => {
    if (subTab !== 'DATABASE') return;
    if (firestoreSnapshots !== undefined) {
      const res = queryInMemoryHistory({
        matches: state.matches,
        snapshots: firestoreSnapshots,
        confederation: dbConfFilter,
        limit: 300,
      });
      setDbMatches(res.matches);
      return;
    }
    if (!authToken) return;
    fetch(`/api/history?confederation=${encodeURIComponent(dbConfFilter)}&limit=300`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Unauthorized'))))
      .then((data) => setDbMatches(data.matches ?? []))
      .catch(() => {});
  }, [subTab, dbConfFilter, authToken, firestoreSnapshots, state.matches, state.currentDay, state.dayMatchesCompleted]);

  const dbMatchDays = useMemo(() => {
    return Array.from(new Set(dbMatches.map((m) => m.sim_day))).sort((a, b) => b - a);
  }, [dbMatches]);

  useEffect(() => {
    if (dbMatchDays.length === 0) {
      setSelectedDbDay(null);
      return;
    }
    if (selectedDbDay !== null && dbMatchDays.includes(selectedDbDay)) {
      return;
    }
    setSelectedDbDay(dbMatchDays[0]);
  }, [dbMatchDays, selectedDbDay]);

  const dayFilteredDbMatches = useMemo(() => {
    if (selectedDbDay === null) return [];
    return dbMatches.filter((m) => m.sim_day === selectedDbDay);
  }, [dbMatches, selectedDbDay]);

  const selectedTeam = state.teams[selectedTeamId] ?? Object.values(state.teams)[0];

  const openStoredMatch = (row: StoredMatchRow) => {
    const found = state.matches.find((m) => m.id === row.id);
    if (found) onSelectMatch(found);
  };

  const getStoredMatchVenue = (row: StoredMatchRow) => {
    const full = state.matches.find((m) => m.id === row.id);
    if (full) return getMatchVenueDisplay(full, state.teams);
    const isNeutral = row.stage.startsWith('WC_') || row.stage === 'INTER_PLAYOFF';
    return resolveMatchVenue({
      stage: row.stage as MatchStage,
      confederation: (row.confederation ?? 'FIFA') as Confederation | 'INTER' | 'FIFA',
      isNeutralVenue: isNeutral,
      homeTeamId: row.home_team_id,
      teams: state.teams,
      matchIndex: row.sim_day,
    });
  };

  const maxAvgPts = Math.max(1, ...confederationPowerSummary.map((c) => c.avgPoints));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Peringkat FIFA &amp; Histori Basis Data</h2>
          <p className="text-xs text-slate-500">
            Peringkat FIFA diperbarui serentak setiap pergantian minggu. Semua hasil laga &amp; statistik pemain tersimpan di{' '}
            {isCloudStorage ? 'Cloud Firestore.' : 'basis data lokal.'}
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'RANKINGS', label: 'Peringkat FIFA' },
            { id: 'PLAYERS', label: 'Performa Pemain' },
            { id: 'DATABASE', label: 'Basis Data Laga' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'RANKINGS' && (
        <>
          {/* Visual Confederation Strength Distribution Strip */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col justify-between gap-1 border-b border-slate-100 pb-3 sm:flex-row sm:items-center">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Perbandingan Kekuatan Konfederasi (Rata-rata Poin FIFA &amp; Nilai Skuad)
              </h3>
              <span className="text-[11px] text-slate-500">210 Negara Terdaftar</span>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {confederationPowerSummary.map((item) => {
                const pct = Math.round((item.avgPoints / maxAvgPts) * 100);
                return (
                  <div key={item.conf} className="flex items-center gap-3">
                    <ConfederationEmblem confederation={item.conf} size={32} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-display font-bold text-slate-900">
                          {item.conf} <span className="font-normal text-slate-500">({item.count})</span>
                        </span>
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {item.avgPoints.toFixed(0)} pts · €{(item.totalValue / 1000).toFixed(1)}B
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            {/* Left 2 Columns: Full FIFA Ranking Table */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-2">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
                <div className="relative flex-1 max-w-xs">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari negara atau kode..."
                    aria-label="Cari negara di peringkat FIFA"
                    className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="conf-rank-filter" className="text-xs text-slate-500">
                    Konfederasi:
                  </label>
                  <select
                    id="conf-rank-filter"
                    value={confFilter}
                    onChange={(e) => setConfFilter(e.target.value as 'ALL' | Confederation)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="ALL">Semua ({Object.keys(state.teams).length})</option>
                    <option value="UEFA">UEFA</option>
                    <option value="CONMEBOL">CONMEBOL</option>
                    <option value="CAF">CAF</option>
                    <option value="AFC">AFC</option>
                    <option value="CONCACAF">CONCACAF</option>
                    <option value="OFC">OFC</option>
                  </select>
                </div>
              </div>

              <div className="max-h-[640px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Peringkat</th>
                      <th className="px-3 py-2.5 font-medium">Negara</th>
                      <th className="px-3 py-2.5 font-medium">Konf</th>
                      <th className="px-3 py-2.5 text-right font-medium">Nilai Skuad</th>
                      <th className="px-3 py-2.5 text-right font-medium">Poin FIFA</th>
                      <th className="px-4 py-2.5 text-right font-medium">Tertunda Pekan Ini</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rankedTeams.map((t) => {
                      const rankDiff = t.previousRank - t.rank;
                      const isSelected = t.id === selectedTeamId;
                      return (
                        <tr
                          key={t.id}
                          onClick={() => setSelectedTeamId(t.id)}
                          className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                            isSelected ? 'bg-emerald-50/50' : ''
                          }`}
                        >
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            <span className="font-bold text-slate-900">#{t.rank}</span>
                            {rankDiff !== 0 && (
                              <span
                                className={`ml-1.5 text-[11px] ${
                                  rankDiff > 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {rankDiff > 0 ? `+${rankDiff}` : rankDiff}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900">
                            {t.flag} {t.name}
                            {t.qualifiedForWorldCup && (
                              <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">· Lolos PD</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{t.confederation}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            €{t.marketValueEurM}M
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                            {t.fifaPoints.toFixed(2)}
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                              t.pendingPointsDelta > 0
                                ? 'text-emerald-700'
                                : t.pendingPointsDelta < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-400'
                            }`}
                          >
                            {t.pendingPointsDelta === 0
                              ? '0.00'
                              : `${t.pendingPointsDelta > 0 ? '+' : ''}${t.pendingPointsDelta.toFixed(2)}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Right Column: Selected Team Historical Performance & Area Chart */}
            <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
              {selectedTeam && (
                <>
                  <div className="border-b border-slate-200 pb-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        Pelacakan Historis · {selectedTeam.confederation}
                      </p>
                      <ConfederationEmblem confederation={selectedTeam.confederation} size={24} />
                    </div>
                    <h3 className="mt-1 font-display text-xl font-bold text-slate-900">
                      {selectedTeam.flag} {selectedTeam.name}
                    </h3>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500">Peringkat</span>
                        <p className="font-mono font-bold text-slate-900 tabular-nums">#{selectedTeam.rank}</p>
                      </div>
                      <div>
                        <span className="text-slate-500">Poin FIFA</span>
                        <p className="font-mono font-bold text-slate-900 tabular-nums">
                          {selectedTeam.fifaPoints.toFixed(2)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">M-S-K</span>
                        <p className="font-mono font-bold text-slate-900 tabular-nums">
                          {selectedTeam.wins}-{selectedTeam.draws}-{selectedTeam.losses}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Gradient Area + Line SVG Point Trend */}
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700">Grafik Poin FIFA Mingguan</h4>
                    {teamSnapshots.length < 2 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        Grafik tren akan terisi otomatis setelah pergantian minggu simulasi.
                      </p>
                    ) : (
                      <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <svg viewBox="0 0 260 96" className="h-28 w-full overflow-visible">
                          <defs>
                            <linearGradient id="fifaTrendArea" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#059669" stopOpacity="0.28" />
                              <stop offset="100%" stopColor="#059669" stopOpacity="0.02" />
                            </linearGradient>
                          </defs>
                          {[20, 48, 76].map((yLine) => (
                            <line
                              key={yLine}
                              x1="8"
                              y1={yLine}
                              x2="252"
                              y2={yLine}
                              stroke="#cbd5e1"
                              strokeDasharray="3 3"
                              strokeWidth="0.8"
                            />
                          ))}
                          {(() => {
                            const pts = teamSnapshots.map((s) => s.fifa_points);
                            const minP = Math.min(...pts) - 5;
                            const maxP = Math.max(...pts) + 5;
                            const span = Math.max(1, maxP - minP);
                            const coords = teamSnapshots.map((s, i) => ({
                              x: (i / Math.max(1, teamSnapshots.length - 1)) * 244 + 8,
                              y: 80 - ((s.fifa_points - minP) / span) * 66,
                            }));
                            const poly = coords.map((c) => `${c.x},${c.y}`).join(' ');
                            const areaPath = `M ${coords[0].x},84 L ${coords
                              .map((c) => `${c.x},${c.y}`)
                              .join(' L ')} L ${coords[coords.length - 1].x},84 Z`;
                            return (
                              <>
                                <path d={areaPath} fill="url(#fifaTrendArea)" />
                                <polyline
                                  fill="none"
                                  stroke="#059669"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  points={poly}
                                />
                                {coords.map((c, idx) => (
                                  <circle key={idx} cx={c.x} cy={c.y} r="3" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
                                ))}
                              </>
                            );
                          })()}
                        </svg>
                        <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                          <span>Hari 0: {teamSnapshots[0].fifa_points.toFixed(1)}</span>
                          <span>
                            Hari {teamSnapshots[teamSnapshots.length - 1].sim_day}:{' '}
                            {teamSnapshots[teamSnapshots.length - 1].fifa_points.toFixed(1)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Recent Team Matches */}
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700">Riwayat Laga Terakhir</h4>
                    {teamHistory.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">Belum ada laga tersimpan untuk negara ini.</p>
                    ) : (
                      <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                        {teamHistory.map((m) => {
                          const h = state.teams[m.home_team_id];
                          const a = state.teams[m.away_team_id];
                          const venue = getStoredMatchVenue(m);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => openStoredMatch(m)}
                              className="w-full rounded border border-slate-200 p-2.5 text-left text-xs hover:bg-slate-50"
                            >
                              <div className="flex items-center justify-between text-[11px] text-slate-500">
                                <span>{formatIndonesianDate(m.sim_day, true)}</span>
                                <span className="truncate max-w-[160px]">{m.round_name}</span>
                              </div>
                              <div className="mt-1 flex items-center justify-between font-medium text-slate-900">
                                <span>
                                  {h?.flag} {h?.id} vs {a?.flag} {a?.id}
                                </span>
                                <span className="font-mono font-bold tabular-nums">
                                  {m.home_score} - {m.away_score}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[10px] text-slate-500">
                                {venue.venueName} · {venue.venueCountry}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </aside>
          </div>
        </>
      )}

      {subTab === 'PLAYERS' && (
        <div className="space-y-6">
          {/* Top 3 Player Visual Podium Cards */}
          {topPlayers.length >= 3 && (
            <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {topPlayers.slice(0, 3).map((p, idx) => (
                <div
                  key={p.id}
                  className={`rounded-xl border p-5 ${
                    idx === 0
                      ? 'border-amber-300 bg-slate-950 text-white'
                      : 'border-slate-200 bg-white text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono text-xs font-bold ${
                        idx === 0 ? 'text-amber-400' : 'text-emerald-700'
                      }`}
                    >
                      Peringkat #{idx + 1} · {p.position}
                    </span>
                    <Award className={`h-4 w-4 ${idx === 0 ? 'text-amber-400' : 'text-slate-400'}`} />
                  </div>
                  <p className="mt-2 font-display text-lg font-bold">{p.name}</p>
                  <p className={`text-xs ${idx === 0 ? 'text-slate-300' : 'text-slate-500'}`}>
                    {p.team?.flag} {p.team?.name} · {p.matchesPlayed} Laga · €{p.marketValueEurM}M
                  </p>
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-200/20 pt-3 font-mono text-xs tabular-nums">
                    <div>
                      <p className={idx === 0 ? 'text-slate-400' : 'text-slate-500'}>Gol</p>
                      <p className="text-base font-bold text-emerald-500">{p.goals}</p>
                    </div>
                    <div>
                      <p className={idx === 0 ? 'text-slate-400' : 'text-slate-500'}>Assist</p>
                      <p className="text-base font-bold">{p.assists}</p>
                    </div>
                    <div>
                      <p className={idx === 0 ? 'text-slate-400' : 'text-slate-500'}>Rating</p>
                      <p className="text-base font-bold">{p.avgRating.toFixed(2)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Papan Peringkat Statistik Performa Pemain
              </h3>
              <p className="text-xs text-slate-500">
                Akumulasi gol, assist, nilai pasar pemain resmi, penghargaan Pemain Terbaik (MOTM), dan rata-rata rating.
              </p>
            </div>
            {topPlayers.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-slate-500">
                Belum ada statistik pemain tercatat. Jalankan pertandingan terlebih dahulu di Dashboard Utama.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">#</th>
                      <th className="px-4 py-2.5 font-medium">Pemain</th>
                      <th className="px-4 py-2.5 font-medium">Negara</th>
                      <th className="px-3 py-2.5 font-medium">Pos</th>
                      <th className="px-3 py-2.5 text-right font-medium">Nilai Pasar</th>
                      <th className="px-3 py-2.5 text-right font-medium">Laga</th>
                      <th className="px-3 py-2.5 text-right font-medium">Gol</th>
                      <th className="px-3 py-2.5 text-right font-medium">Assist</th>
                      <th className="px-3 py-2.5 text-right font-medium">MOTM</th>
                      <th className="px-4 py-2.5 text-right font-medium">Rata-rata Rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topPlayers.slice(0, 60).map((p, idx) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{p.name}</td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {p.team?.flag} {p.team?.name}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-500">{p.position}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                          €{p.marketValueEurM}M
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.matchesPlayed}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-700">
                          {p.goals}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.assists}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.motmCount}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                          {p.avgRating.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'DATABASE' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">Arsip Basis Data Pertandingan</h3>
              <p className="text-xs text-slate-500">
                Hasil pertandingan difilter per hari pertandingan dari arsip{' '}
                {isCloudStorage ? 'Cloud Firestore.' : 'basis data lokal.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={dbConfFilter}
                onChange={(e) => setDbConfFilter(e.target.value)}
                aria-label="Filter arsip basis data berdasarkan konfederasi"
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
              >
                <option value="ALL">Semua Kompetisi</option>
                <option value="AFC">AFC</option>
                <option value="CAF">CAF</option>
                <option value="CONCACAF">CONCACAF</option>
                <option value="CONMEBOL">CONMEBOL</option>
                <option value="OFC">OFC</option>
                <option value="UEFA">UEFA</option>
                <option value="INTER">Play-off Antarkonfederasi</option>
                <option value="FIFA">Putaran Final Piala Dunia</option>
              </select>

              {dbMatchDays.length > 0 && selectedDbDay !== null && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={dbMatchDays.indexOf(selectedDbDay) >= dbMatchDays.length - 1}
                    onClick={() => {
                      const idx = dbMatchDays.indexOf(selectedDbDay);
                      if (idx < dbMatchDays.length - 1) setSelectedDbDay(dbMatchDays[idx + 1]);
                    }}
                    aria-label="Hari arsip lebih lama"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <select
                    value={selectedDbDay}
                    onChange={(e) => setSelectedDbDay(Number(e.target.value))}
                    aria-label="Filter arsip basis data berdasarkan hari pertandingan"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                  >
                    {dbMatchDays.map((day) => {
                      const cnt = dbMatches.filter((m) => m.sim_day === day).length;
                      return (
                        <option key={day} value={day}>
                          Hari ke-{day} · {formatIndonesianDate(day, true)} ({cnt} laga)
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    disabled={dbMatchDays.indexOf(selectedDbDay) <= 0}
                    onClick={() => {
                      const idx = dbMatchDays.indexOf(selectedDbDay);
                      if (idx > 0) setSelectedDbDay(dbMatchDays[idx - 1]);
                    }}
                    aria-label="Hari arsip lebih baru"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {dayFilteredDbMatches.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-slate-500">
              Basis data laga masih kosong untuk filter ini. Mulai pertandingan dari Dashboard Utama untuk merekam histori laga.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dayFilteredDbMatches.map((m) => {
                const h = state.teams[m.home_team_id];
                const a = state.teams[m.away_team_id];
                const venue = getStoredMatchVenue(m);
                return (
                  <div key={m.id} className="flex items-center justify-between gap-4 px-6 py-3 text-xs hover:bg-slate-50">
                    <div>
                      <span className="font-mono text-slate-500 tabular-nums">{formatIndonesianDate(m.sim_day, true)}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="text-slate-600">{m.round_name}</span>
                      <p className="mt-0.5 text-sm font-medium text-slate-900">
                        {h?.flag} {h?.name} {m.home_score} - {m.away_score} {a?.flag} {a?.name}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                        <span>
                          {venue.venueName} · {venue.venueCountry}
                        </span>
                        {m.motm_player && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>MOTM: {m.motm_player}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openStoredMatch(m)}
                      className="rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 shrink-0"
                    >
                      Lihat Statistik
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
