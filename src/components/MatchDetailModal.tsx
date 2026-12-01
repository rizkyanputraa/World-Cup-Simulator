import { MapPin, X } from 'lucide-react';
import { formatIndonesianDate } from '../engine/calendar';
import { getMatchVenueDisplay } from '../engine/qualificationRules';
import { Match, Player, Team } from '../engine/types';
import { StrengthComparisonBar } from './VisualPrimitives';

interface MatchDetailModalProps {
  match: Match | null;
  teams: Record<string, Team>;
  players?: Record<string, Player[]>;
  onClose: () => void;
}

export function MatchDetailModal({ match, teams, players, onClose }: MatchDetailModalProps) {
  if (!match) return null;

  const home = teams[match.homeTeamId];
  const away = teams[match.awayTeamId];
  if (!home || !away) return null;

  const homeStats = match.playerStats.filter((s) => s.teamId === home.id);
  const awayStats = match.playerStats.filter((s) => s.teamId === away.id);
  const trackEvents = match.events.filter((e) => e.type !== 'ASSIST');
  const venue = getMatchVenueDisplay(match, teams);
  const playerMvMap = new Map<string, number>();
  if (players) {
    for (const p of [...(players[home.id] ?? []), ...(players[away.id] ?? [])]) {
      playerMvMap.set(p.id, p.marketValueEurM);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Pertandingan ${home.name} vs ${away.name}`}
    >
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div className="text-xs text-slate-500">
            <span className="font-semibold text-slate-700">{match.roundName}</span>
            <span aria-hidden="true"> · </span>
            <span>
              {formatIndonesianDate(match.matchDate || match.simDay, true)} {match.kickoffTime} (Hari ke-{match.simDay})
            </span>
            <span aria-hidden="true"> · </span>
            <span>Koefisien FIFA I = {match.importanceCoeff}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail pertandingan"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual Stadium Scoreboard Banner */}
        <div className="relative overflow-hidden bg-slate-950 px-6 py-8 text-white">
          <img
            src="/src/assets/images/matchday_pitch_banner_1796098489441.jpg"
            alt="Stadion Pertandingan"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/85 via-slate-950/80 to-slate-950/95" />

          <div className="relative z-10 grid grid-cols-1 items-center gap-6 md:grid-cols-3">
            <div className="flex flex-col items-center text-center md:items-end md:text-right">
              <span className="text-4xl" aria-hidden="true">
                {home.flag}
              </span>
              <h3 className="mt-1.5 font-display text-xl font-bold text-white">{home.name}</h3>
              <p className="text-xs text-slate-300">
                Peringkat #{home.rank} · €{home.marketValueEurM}M · {match.isNeutralVenue ? 'Netral' : 'Kandang'}
              </p>
              {match.played && (
                <p
                  className={`mt-1 font-mono text-xs font-semibold tabular-nums ${
                    match.homePointsDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  Poin FIFA: {match.homePointsDelta >= 0 ? '+' : ''}
                  {match.homePointsDelta.toFixed(2)}
                </p>
              )}
            </div>

            <div className="flex flex-col items-center justify-center">
              {match.played ? (
                <>
                  <div className="font-mono text-5xl font-bold tracking-tight text-white tabular-nums">
                    {match.homeScore} <span className="text-slate-500">-</span> {match.awayScore}
                  </div>
                  {match.homePenalties != null && (
                    <p className="mt-1 font-mono text-xs font-semibold text-amber-400 tabular-nums">
                      Adu Penalti: {match.homePenalties} - {match.awayPenalties}
                    </p>
                  )}
                  {match.motmPlayerName && (
                    <p className="mt-2 text-xs text-slate-300">
                      Pemain Terbaik: <span className="font-semibold text-amber-300">{match.motmPlayerName}</span>
                    </p>
                  )}
                </>
              ) : (
                <div className="font-mono text-2xl font-semibold text-slate-400">VS</div>
              )}
              <p className="mt-2 inline-flex items-center justify-center gap-1.5 text-center text-xs text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>
                  {venue.venueName} · {venue.venueCountry}
                  {match.isNeutralVenue ? ' (Tempat Netral)' : ''}
                </span>
              </p>
            </div>

            <div className="flex flex-col items-center text-center md:items-start md:text-left">
              <span className="text-4xl" aria-hidden="true">
                {away.flag}
              </span>
              <h3 className="mt-1.5 font-display text-xl font-bold text-white">{away.name}</h3>
              <p className="text-xs text-slate-300">
                Peringkat #{away.rank} · €{away.marketValueEurM}M · {match.isNeutralVenue ? 'Netral' : 'Tandang'}
              </p>
              {match.played && (
                <p
                  className={`mt-1 font-mono text-xs font-semibold tabular-nums ${
                    match.awayPointsDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  Poin FIFA: {match.awayPointsDelta >= 0 ? '+' : ''}
                  {match.awayPointsDelta.toFixed(2)}
                </p>
              )}
            </div>
          </div>

          <div className="relative z-10 mx-auto mt-5 max-w-lg rounded-lg bg-slate-900/75 px-4 py-2.5">
            <p className="text-center text-[11px] font-medium text-slate-300">
              Rasio Kekuatan Pra-Pertandingan (Peringkat FIFA + Nilai Skuad + Kandang)
            </p>
            <StrengthComparisonBar home={home} away={away} isNeutralVenue={match.isNeutralVenue} />
          </div>
        </div>

        <div className="p-6">
          {/* Visual 90-Minute Match Event Timeline Track */}
          {match.played && trackEvents.length > 0 && (
            <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Garis Waktu Pertandingan (0&apos; – 90&apos;)</span>
                <div className="flex items-center gap-4 text-[11px] font-normal text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Gol
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2 rounded-[2px] bg-amber-400" /> Kuning
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2 rounded-[2px] bg-rose-600" /> Merah
                  </span>
                </div>
              </div>
              <div className="relative mt-4 h-8 flex items-center">
                <div className="h-1.5 w-full rounded-full bg-slate-200" />
                <div className="absolute left-1/2 top-1 bottom-1 w-px bg-slate-300" />
                {trackEvents.map((ev, idx) => {
                  const pct = Math.min(98, Math.max(2, Math.round((ev.minute / 92) * 100)));
                  const isHome = ev.teamId === home.id;
                  return (
                    <div
                      key={`${ev.playerId}_${ev.minute}_track_${idx}`}
                      title={`${ev.minute}' ${ev.playerName} (${ev.type})`}
                      style={{ left: `${pct}%` }}
                      className={`absolute -translate-x-1/2 flex flex-col items-center ${
                        isHome ? '-top-1' : '-bottom-1'
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full border border-white shadow-xs ${
                          ev.type === 'GOAL'
                            ? 'bg-emerald-600'
                            : ev.type === 'RED'
                              ? 'bg-rose-600'
                              : 'bg-amber-400'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                <span>0&apos; Kickoff</span>
                <span>45&apos; Paruh Waktu</span>
                <span>90&apos; Penuh</span>
              </div>
            </div>
          )}

          {/* Events Chronology */}
          {match.played && match.events.length > 0 && (
            <div className="border-b border-slate-200 pb-6">
              <h4 className="text-sm font-semibold text-slate-900">Kronologi Kejadian Laga</h4>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {match.events.map((ev, idx) => {
                  const evTeam = teams[ev.teamId];
                  const label =
                    ev.type === 'GOAL'
                      ? 'Gol'
                      : ev.type === 'ASSIST'
                        ? 'Assist'
                        : ev.type === 'YELLOW'
                          ? 'Kartu Kuning'
                          : 'Kartu Merah';
                  return (
                    <div
                      key={`${ev.playerId}_${ev.minute}_${idx}`}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">{ev.minute}&apos;</span>
                        <span aria-hidden="true">{evTeam?.flag}</span>
                        <span className="font-medium text-slate-900">{ev.playerName}</span>
                      </div>
                      <span
                        className={`font-medium ${
                          ev.type === 'GOAL'
                            ? 'text-emerald-700'
                            : ev.type === 'RED'
                              ? 'text-rose-700'
                              : ev.type === 'YELLOW'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Player Performance Tables */}
          {match.played && (
            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {[
                { team: home, stats: homeStats },
                { team: away, stats: awayStats },
              ].map(({ team, stats }) => (
                <div key={team.id}>
                  <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span>{team.flag}</span>
                    <span>Performa Pemain {team.name}</span>
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-medium">Pemain</th>
                          <th className="px-2 py-2 font-medium">Pos</th>
                          <th className="px-2 py-2 text-right font-medium">Nilai</th>
                          <th className="px-2 py-2 text-right font-medium">Gol</th>
                          <th className="px-2 py-2 text-right font-medium">Ast</th>
                          <th className="px-3 py-2 text-right font-medium">Rating</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stats.map((ps) => {
                          const mv = playerMvMap.get(ps.playerId);
                          return (
                            <tr key={ps.playerId} className={ps.isMotm ? 'bg-amber-50/60' : ''}>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                {ps.playerName}
                                {ps.isMotm && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-amber-700">· MOTM</span>
                                )}
                              </td>
                              <td className="px-2 py-2 font-mono text-slate-500">{ps.position}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">
                                {mv != null ? `€${mv}M` : '-'}
                              </td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700">{ps.goals}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700">{ps.assists}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                                {ps.rating.toFixed(1)}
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
      </div>
    </div>
  );
}
