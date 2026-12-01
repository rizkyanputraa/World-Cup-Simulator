import { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Play, Search } from 'lucide-react';
import {
  CALENDAR_MONTHS_RANGE,
  formatIndonesianDate,
  formatMonthYear,
  getFifaWindowLabel,
  getMonthCalendarGrid,
  simDayToIsoDate,
} from '../engine/calendar';
import { getMatchVenueDisplay } from '../engine/qualificationRules';
import { Confederation, Match, TournamentState } from '../engine/types';
import { MatchContextBadge } from './MatchContextBadge';
import { ConfederationEmblem, StrengthComparisonBar } from './VisualPrimitives';

interface CalendarViewProps {
  state: TournamentState;
  busy: boolean;
  onSimulateSingleMatch: (matchId: string) => void;
  onSelectMatch: (match: Match) => void;
  onOpenDraw: () => void;
}

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function getMonthIndexForSimDay(simDay: number): number {
  const iso = simDayToIsoDate(simDay);
  const [y, m] = iso.split('-').map(Number);
  const found = CALENDAR_MONTHS_RANGE.findIndex((item) => item.year === y && item.monthIndex === m - 1);
  return found >= 0 ? found : 0;
}

export function CalendarView({
  state,
  busy,
  onSimulateSingleMatch,
  onSelectMatch,
  onOpenDraw,
}: CalendarViewProps) {
  const [monthCursor, setMonthCursor] = useState<number>(() => getMonthIndexForSimDay(state.currentDay));
  const [selectedDay, setSelectedDay] = useState<number>(state.currentDay);
  const [teamQuery, setTeamQuery] = useState('');
  const [confFilter, setConfFilter] = useState<'ALL' | Confederation | 'INTER' | 'FIFA'>('ALL');

  useEffect(() => {
    setMonthCursor(getMonthIndexForSimDay(state.currentDay));
    setSelectedDay(state.currentDay);
  }, [state.currentDay]);

  const activeMonth = CALENDAR_MONTHS_RANGE[monthCursor] ?? CALENDAR_MONTHS_RANGE[0];

  const matchesByDay = useMemo(() => {
    const map = new Map<number, Match[]>();
    for (const m of state.matches) {
      const list = map.get(m.simDay);
      if (list) list.push(m);
      else map.set(m.simDay, [m]);
    }
    return map;
  }, [state.matches]);

  const gridCells = useMemo(
    () => getMonthCalendarGrid(activeMonth.year, activeMonth.monthIndex),
    [activeMonth.year, activeMonth.monthIndex]
  );

  const selectedDayMatches = useMemo(() => {
    const dayList = matchesByDay.get(selectedDay) ?? [];
    const q = teamQuery.trim().toLowerCase();
    return dayList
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
      })
      .sort((a, b) => a.kickoffTime.localeCompare(b.kickoffTime));
  }, [matchesByDay, selectedDay, confFilter, teamQuery, state.teams]);

  const jumpToCurrentDay = () => {
    setMonthCursor(getMonthIndexForSimDay(state.currentDay));
    setSelectedDay(state.currentDay);
  };

  return (
    <div className="space-y-6">
      {/* Calendar Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-medium text-emerald-700">
              Kalender Resmi Kualifikasi &amp; Putaran Final (Maret 2025 – Juli 2026)
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900">
              Kalender Jadwal FIFA 2026
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Hari aktif simulasi:{' '}
              <span className="font-semibold text-slate-800">{formatIndonesianDate(state.currentDay)}</span> (
              {getFifaWindowLabel(state.currentDay)}). Klik tanggal mana saja untuk melihat jadwal atau memainkan laga.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={jumpToCurrentDay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white whitespace-nowrap"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>Ke Hari Aktif ({formatIndonesianDate(state.currentDay, true)})</span>
            </button>

            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setMonthCursor((c) => Math.max(0, c - 1))}
                disabled={monthCursor === 0}
                aria-label="Bulan sebelumnya"
                className="rounded p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <select
                value={monthCursor}
                onChange={(e) => setMonthCursor(Number(e.target.value))}
                aria-label="Pilih bulan kalender"
                className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-900 focus:outline-none"
              >
                {CALENDAR_MONTHS_RANGE.map((m, idx) => (
                  <option key={`${m.year}-${m.monthIndex}`} value={idx}>
                    {formatMonthYear(m.year, m.monthIndex)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setMonthCursor((c) => Math.min(CALENDAR_MONTHS_RANGE.length - 1, c + 1))}
                disabled={monthCursor === CALENDAR_MONTHS_RANGE.length - 1}
                aria-label="Bulan berikutnya"
                className="rounded p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Visual Matchday Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
            <span>Hari Aktif Simulasi</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
            <span>Hari Pertandingan Padat (&ge;20 laga)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-200" />
            <span>Hari Pertandingan Reguler</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" />
            <span>Seluruh Laga Selesai</span>
          </div>
        </div>

        {/* 7-column Monthly Grid */}
        <div className="mt-4 grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200">
          {WEEKDAYS_ID.map((w) => (
            <div
              key={w}
              className="bg-slate-50 px-2 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              {w}
            </div>
          ))}

          {gridCells.map((cell) => {
            const dayMatches = matchesByDay.get(cell.simDay) ?? [];
            const isToday = cell.simDay === state.currentDay;
            const isSelected = cell.simDay === selectedDay;
            const playedCount = dayMatches.filter((m) => m.played).length;
            const hasMatches = dayMatches.length > 0;
            const allPlayed = hasMatches && playedCount === dayMatches.length;
            const isPeak = hasMatches && !allPlayed && dayMatches.length >= 20;

            return (
              <button
                key={cell.isoDate}
                type="button"
                onClick={() => setSelectedDay(cell.simDay)}
                className={`flex min-h-[82px] flex-col justify-between p-2 text-left transition-colors ${
                  !cell.inCurrentMonth
                    ? 'bg-slate-50/70 text-slate-400'
                    : isSelected
                      ? 'bg-emerald-50 ring-2 ring-inset ring-emerald-600'
                      : isToday
                        ? 'bg-amber-50/85'
                        : isPeak
                          ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                          : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isToday
                        ? 'font-bold text-amber-800'
                        : isSelected
                          ? 'font-bold text-emerald-800'
                          : 'font-medium text-slate-800'
                    }`}
                  >
                    {cell.dayOfMonth}
                  </span>
                  {isToday && (
                    <span className="text-[10px] font-bold uppercase tracking-tight text-amber-700">
                      Aktif
                    </span>
                  )}
                </div>

                {hasMatches ? (
                  <div className="mt-1 space-y-1">
                    <p
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        allPlayed ? 'text-slate-500' : 'text-emerald-700'
                      }`}
                    >
                      {dayMatches.length} Laga
                    </p>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full ${allPlayed ? 'bg-slate-400' : isPeak ? 'bg-emerald-600' : 'bg-emerald-400'}`}
                        style={{ width: `${Math.min(100, Math.max(15, Math.round((dayMatches.length / 35) * 100)))}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-300">-</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Pending Draws Notice if any */}
      {state.pendingQualDraws.length > 0 && (
        <section className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold text-amber-900">
              {state.pendingQualDraws.length} Undian Babak Kualifikasi Menunggu Diputar
            </p>
            <p className="text-xs text-amber-800">
              Jadwal putaran lanjutan akan otomatis masuk ke kalender setelah undian grup/gugur diselesaikan.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDraw}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 whitespace-nowrap shrink-0"
          >
            Buka Menu Pengundian
          </button>
        </section>
      )}

      {/* Selected Day Fixtures Inspector */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="relative overflow-hidden bg-slate-950 px-6 py-5 text-white">
          <img
            src="/src/assets/images/matchday_pitch_banner_1796098489441.jpg"
            alt="Jadwal Hari Terpilih"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-30"
          />
          <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <p className="text-xs font-medium text-emerald-400">
                {getFifaWindowLabel(selectedDay)} · Hari Simulasi ke-{selectedDay}
              </p>
              <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                Jadwal Tanggal {formatIndonesianDate(selectedDay)}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={teamQuery}
                  onChange={(e) => setTeamQuery(e.target.value)}
                  placeholder="Cari negara..."
                  aria-label="Cari negara pada tanggal terpilih"
                  className="w-44 rounded-lg border border-slate-700 bg-slate-900/90 py-1.5 pr-3 pl-8 text-xs text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <select
                value={confFilter}
                onChange={(e) => setConfFilter(e.target.value as typeof confFilter)}
                aria-label="Filter kompetisi pada tanggal terpilih"
                className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="ALL">Semua Kompetisi</option>
                <option value="AFC">AFC</option>
                <option value="CAF">CAF</option>
                <option value="CONCACAF">CONCACAF</option>
                <option value="CONMEBOL">CONMEBOL</option>
                <option value="OFC">OFC</option>
                <option value="UEFA">UEFA</option>
                <option value="INTER">Inter-Playoff</option>
                <option value="FIFA">Piala Dunia</option>
              </select>
            </div>
          </div>
        </div>

        {selectedDayMatches.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            {state.matches.length === 0 && state.pendingQualDraws.length > 0
              ? 'Jadwal kalender belum ditampilkan karena pengundian babak kualifikasi belum dilakukan. Buka menu Pengundian untuk memulai.'
              : `Tidak ada pertandingan yang cocok pada tanggal ${formatIndonesianDate(selectedDay)}.`}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {selectedDayMatches.map((m) => {
              const home = state.teams[m.homeTeamId];
              const away = state.teams[m.awayTeamId];
              if (!home || !away) return null;
              const canPlayNow = !m.played && m.simDay === state.currentDay;
              const venue = getMatchVenueDisplay(m, state.teams);

              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 px-6 py-3.5 hover:bg-slate-50 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <ConfederationEmblem
                      confederation={(m.confederation ?? 'FIFA') as Confederation | 'INTER' | 'FIFA'}
                      size={32}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-500">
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
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
                        <span className="font-semibold text-slate-900">
                          {home.flag} {home.name}
                        </span>
                        <span className="font-mono text-xs text-slate-400">vs</span>
                        <span className="font-semibold text-slate-900">
                          {away.flag} {away.name}
                        </span>
                      </div>
                      <MatchContextBadge match={m} state={state} />
                      <div className="max-w-sm">
                        <StrengthComparisonBar home={home} away={away} isNeutralVenue={m.isNeutralVenue} />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {m.played ? (
                      <button
                        type="button"
                        onClick={() => onSelectMatch(m)}
                        className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-900 hover:bg-slate-100 tabular-nums"
                      >
                        {m.homeScore} - {m.awayScore}
                        {m.homePenalties != null ? ` (${m.homePenalties}-${m.awayPenalties} P)` : ''} · Detail
                      </button>
                    ) : canPlayNow ? (
                      <button
                        type="button"
                        onClick={() => onSimulateSingleMatch(m.id)}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white disabled:opacity-50"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span>Mainkan Laga</span>
                      </button>
                    ) : (
                      <span className="font-mono text-xs text-slate-400">
                        {m.simDay < state.currentDay ? 'Terlewat' : `Terjadwal Hari ke-${m.simDay}`}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
