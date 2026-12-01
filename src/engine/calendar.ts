// Calendar & FIFA International Match Window engine (2025 - 2026)
// Day 1 = Senin, 17 Maret 2025 (Start of 2025-2026 Qualification Cycle)
// World Cup 2026 Kickoff = Kamis, 11 Juni 2026 (Day 452) -> Final = Minggu, 19 Juli 2026 (Day 490)

const BASE_UTC_MS = Date.UTC(2025, 2, 17); // 2025-03-17 (Month is 0-indexed)
const MS_PER_DAY = 86_400_000;

export const WORLD_CUP_START_DAY = 452; // 2026-06-11

export function getWeekIndex(simDay: number): number {
  return Math.floor((Math.max(1, simDay) - 1) / 7) + 1;
}

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const BULAN_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export interface MatchdaySlot {
  index: number;
  startSimDay: number;
  windowLabel: string;
}

// 26 realistic FIFA International Matchday slots across 13 windows (Mar 2025 - May 2026).
// Each window contains 2 matchday slots spaced 5 days apart; each matchday is staggered across 2-3 days.
export const QUAL_MATCHDAY_SLOTS: MatchdaySlot[] = [
  { index: 1, startSimDay: 1, windowLabel: 'Jendela FIFA Maret 2025' },       // 17 Mar 2025
  { index: 2, startSimDay: 6, windowLabel: 'Jendela FIFA Maret 2025' },       // 22 Mar 2025
  { index: 3, startSimDay: 29, windowLabel: 'Jendela FIFA April 2025' },      // 14 Apr 2025
  { index: 4, startSimDay: 34, windowLabel: 'Jendela FIFA April 2025' },      // 19 Apr 2025
  { index: 5, startSimDay: 78, windowLabel: 'Jendela FIFA Juni 2025' },       // 02 Jun 2025
  { index: 6, startSimDay: 83, windowLabel: 'Jendela FIFA Juni 2025' },       // 07 Jun 2025
  { index: 7, startSimDay: 113, windowLabel: 'Jendela FIFA Juli 2025' },      // 07 Jul 2025
  { index: 8, startSimDay: 118, windowLabel: 'Jendela FIFA Juli 2025' },      // 12 Jul 2025
  { index: 9, startSimDay: 169, windowLabel: 'Jendela FIFA September 2025' }, // 01 Sep 2025
  { index: 10, startSimDay: 174, windowLabel: 'Jendela FIFA September 2025' },// 06 Sep 2025
  { index: 11, startSimDay: 204, windowLabel: 'Jendela FIFA Oktober 2025' },  // 06 Okt 2025
  { index: 12, startSimDay: 209, windowLabel: 'Jendela FIFA Oktober 2025' },  // 11 Okt 2025
  { index: 13, startSimDay: 239, windowLabel: 'Jendela FIFA November 2025' }, // 10 Nov 2025
  { index: 14, startSimDay: 244, windowLabel: 'Jendela FIFA November 2025' }, // 15 Nov 2025
  { index: 15, startSimDay: 309, windowLabel: 'Jendela FIFA Januari 2026' },  // 19 Jan 2026
  { index: 16, startSimDay: 314, windowLabel: 'Jendela FIFA Januari 2026' },  // 24 Jan 2026
  { index: 17, startSimDay: 337, windowLabel: 'Jendela FIFA Februari 2026' }, // 16 Feb 2026
  { index: 18, startSimDay: 342, windowLabel: 'Jendela FIFA Februari 2026' }, // 21 Feb 2026
  { index: 19, startSimDay: 372, windowLabel: 'Jendela FIFA Maret 2026' },    // 23 Mar 2026
  { index: 20, startSimDay: 377, windowLabel: 'Jendela FIFA Maret 2026' },    // 28 Mar 2026
  { index: 21, startSimDay: 400, windowLabel: 'Jendela FIFA April 2026' },    // 20 Apr 2026
  { index: 22, startSimDay: 405, windowLabel: 'Jendela FIFA April 2026' },    // 25 Apr 2026
  { index: 23, startSimDay: 421, windowLabel: 'Jendela FIFA Mei 2026' },      // 11 Mei 2026
  { index: 24, startSimDay: 426, windowLabel: 'Jendela FIFA Mei 2026' },      // 16 Mei 2026
  { index: 25, startSimDay: 435, windowLabel: 'Play-off Akhir Mei 2026' },    // 25 Mei 2026
  { index: 26, startSimDay: 440, windowLabel: 'Play-off Akhir Mei 2026' },    // 30 Mei 2026
];

export function simDayToIsoDate(simDay: number): string {
  const d = new Date(BASE_UTC_MS + (simDay - 1) * MS_PER_DAY);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isoDateToSimDay(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  return Math.floor((utc - BASE_UTC_MS) / MS_PER_DAY) + 1;
}

export function formatIndonesianDate(simDayOrIso: number | string, compact = false): string {
  const iso = typeof simDayOrIso === 'number' ? simDayToIsoDate(simDayOrIso) : simDayOrIso;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = HARI_ID[dt.getUTCDay()];
  const monthName = compact ? BULAN_SHORT_ID[m - 1] : BULAN_ID[m - 1];
  return compact ? `${d} ${monthName} ${y}` : `${dayName}, ${d} ${monthName} ${y}`;
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return `${BULAN_ID[monthIndex]} ${year}`;
}

export function getFifaWindowLabel(simDay: number): string {
  if (simDay >= WORLD_CUP_START_DAY) {
    return 'Putaran Final Piala Dunia FIFA 2026';
  }
  const match = QUAL_MATCHDAY_SLOTS.find(
    (s) => simDay >= s.startSimDay && simDay <= s.startSimDay + 3
  );
  if (match) return match.windowLabel;
  if (simDay >= 445 && simDay < WORLD_CUP_START_DAY) {
    return 'Persiapan & Pengundian Piala Dunia 2026';
  }
  return 'Jeda Antarjendela Internasional';
}

/**
 * Returns realistic FIFA matchday `startSimDay`s >= minSimDay for `count` consecutive matchdays.
 * Guarantees at least 4-5 days rest between any two matchdays of the same competition.
 */
export function allocateQualMatchdayDays(minSimDay: number, count: number): number[] {
  const result: number[] = [];
  let cursor = minSimDay;

  for (let i = 0; i < count; i++) {
    const slot = QUAL_MATCHDAY_SLOTS.find((s) => s.startSimDay >= cursor);
    if (slot) {
      result.push(slot.startSimDay);
      cursor = slot.startSimDay + 4;
    } else {
      // Fallback if extra rounds extend beyond Mei 2026
      result.push(cursor);
      cursor += 5;
    }
  }
  return result;
}

export function getKickoffTime(index: number, confederation?: string): string {
  const timesByRegion: Record<string, string[]> = {
    AFC: ['17:00', '19:30', '21:00'],
    CAF: ['16:00', '19:00', '21:00'],
    CONCACAF: ['18:00', '20:00', '21:30'],
    CONMEBOL: ['18:30', '20:00', '21:00'],
    OFC: ['14:00', '16:30', '19:00'],
    UEFA: ['18:00', '20:45'],
    INTER: ['19:00', '21:00'],
    FIFA: ['15:00', '18:00', '21:00'],
  };
  const pool = timesByRegion[confederation ?? 'FIFA'] ?? ['18:00', '20:45'];
  return pool[index % pool.length];
}

export interface CalendarDayCell {
  isoDate: string;
  simDay: number;
  dayOfMonth: number;
  inCurrentMonth: boolean;
}

export function getMonthCalendarGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  // Convert Sunday=0..Saturday=6 into Monday-first index (Mon=0..Sun=6)
  const firstDowMon = (firstDay.getUTCDay() + 6) % 7;
  const gridStartMs = firstDay.getTime() - firstDowMon * MS_PER_DAY;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(gridStartMs + i * MS_PER_DAY);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const d = dt.getUTCDate();
    const isoDate = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      isoDate,
      simDay: isoDateToSimDay(isoDate),
      dayOfMonth: d,
      inCurrentMonth: y === year && m === monthIndex,
    });
  }
  return cells;
}

export const CALENDAR_MONTHS_RANGE: Array<{ year: number; monthIndex: number }> = [
  { year: 2025, monthIndex: 2 },  // Mar 2025
  { year: 2025, monthIndex: 3 },  // Apr 2025
  { year: 2025, monthIndex: 4 },  // May 2025
  { year: 2025, monthIndex: 5 },  // Jun 2025
  { year: 2025, monthIndex: 6 },  // Jul 2025
  { year: 2025, monthIndex: 7 },  // Aug 2025
  { year: 2025, monthIndex: 8 },  // Sep 2025
  { year: 2025, monthIndex: 9 },  // Oct 2025
  { year: 2025, monthIndex: 10 }, // Nov 2025
  { year: 2025, monthIndex: 11 }, // Dec 2025
  { year: 2026, monthIndex: 0 },  // Jan 2026
  { year: 2026, monthIndex: 1 },  // Feb 2026
  { year: 2026, monthIndex: 2 },  // Mar 2026
  { year: 2026, monthIndex: 3 },  // Apr 2026
  { year: 2026, monthIndex: 4 },  // May 2026
  { year: 2026, monthIndex: 5 },  // Jun 2026
  { year: 2026, monthIndex: 6 },  // Jul 2026
];
