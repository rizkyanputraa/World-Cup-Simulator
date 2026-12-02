import { useMemo, useState } from 'react';
import { Award, Medal, Search, Sparkles, Star, Trophy } from 'lucide-react';
import {
  computeTournamentAwards,
  type AwardScope,
  type PlayerAwardRow,
} from '../engine/awards';
import type { TournamentState } from '../engine/types';

interface AwardsLeaderboardSectionProps {
  state: TournamentState;
  defaultScope?: AwardScope;
  allowScopeSwitch?: boolean;
  title?: string;
  subtitle?: string;
}

type LeaderboardCategory = 'GOALS' | 'ASSISTS' | 'RATING' | 'CARDS';

const SCOPE_LABELS: Array<{ id: AwardScope; label: string }> = [
  { id: 'ALL', label: 'Semua Fase' },
  { id: 'QUALIFICATION', label: 'Kualifikasi' },
  { id: 'WORLD_CUP', label: 'Piala Dunia 2026' },
];

const CATEGORY_LABELS: Array<{ id: LeaderboardCategory; label: string }> = [
  { id: 'GOALS', label: 'Top Skor (Gol)' },
  { id: 'ASSISTS', label: 'Raja Assist' },
  { id: 'RATING', label: 'Pemain Terbaik (Rating)' },
  { id: 'CARDS', label: 'Disiplin & Kartu' },
];

function AwardPodiumCard(props: {
  badge: string;
  title: string;
  player: PlayerAwardRow | null;
  primaryStatLabel: string;
  primaryStatValue: string;
  secondaryDetail: string;
  featured?: boolean;
  icon: typeof Trophy;
}) {
  const {
    badge,
    title,
    player,
    primaryStatLabel,
    primaryStatValue,
    secondaryDetail,
    featured = false,
    icon: Icon,
  } = props;

  return (
    <div
      className={`rounded-xl border p-5 ${
        featured
          ? 'border-amber-300 bg-slate-950 text-white'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`font-mono text-xs font-bold tracking-tight ${
            featured ? 'text-amber-400' : 'text-emerald-700'
          }`}
        >
          {badge}
        </span>
        <Icon className={`h-4 w-4 shrink-0 ${featured ? 'text-amber-400' : 'text-slate-400'}`} />
      </div>
      <p className={`mt-1 text-[11px] font-medium ${featured ? 'text-slate-400' : 'text-slate-500'}`}>
        {title}
      </p>

      {player ? (
        <>
          <p className="mt-2 truncate font-display text-lg font-bold">{player.playerName}</p>
          <p className={`truncate text-xs ${featured ? 'text-slate-300' : 'text-slate-600'}`}>
            {player.teamFlag} {player.teamName} · {player.position} · €{player.marketValueEurM}M
          </p>
          <div
            className={`mt-4 flex items-baseline justify-between border-t pt-3 ${
              featured ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <div>
              <p className={`text-[10px] ${featured ? 'text-slate-400' : 'text-slate-500'}`}>
                {primaryStatLabel}
              </p>
              <p
                className={`font-mono text-xl font-bold tabular-nums ${
                  featured ? 'text-amber-400' : 'text-emerald-700'
                }`}
              >
                {primaryStatValue}
              </p>
            </div>
            <p className={`font-mono text-[11px] tabular-nums ${featured ? 'text-slate-300' : 'text-slate-500'}`}>
              {secondaryDetail}
            </p>
          </div>
        </>
      ) : (
        <div className="mt-4 border-t border-slate-200/30 pt-3">
          <p className={`text-xs ${featured ? 'text-slate-400' : 'text-slate-500'}`}>
            Belum ada laga selesai pada cakupan ini.
          </p>
        </div>
      )}
    </div>
  );
}

export function AwardsLeaderboardSection({
  state,
  defaultScope = 'ALL',
  allowScopeSwitch = true,
  title = 'Rekap Penghargaan & Statistik Pemain',
  subtitle = 'Penghargaan resmi Sepatu Emas, Raja Assist, dan Bola Emas dihitung langsung dari riwayat pertandingan.',
}: AwardsLeaderboardSectionProps) {
  const [scope, setScope] = useState<AwardScope>(defaultScope);
  const [category, setCategory] = useState<LeaderboardCategory>('GOALS');
  const [search, setSearch] = useState('');

  const summary = useMemo(
    () => computeTournamentAwards(state, scope),
    [state, scope]
  );

  const activeList = useMemo(() => {
    const base =
      category === 'GOALS'
        ? summary.leaderboardByGoals
        : category === 'ASSISTS'
          ? summary.leaderboardByAssists
          : category === 'RATING'
            ? summary.leaderboardByRating
            : summary.leaderboardByCards;

    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.playerName.toLowerCase().includes(q) ||
        p.teamName.toLowerCase().includes(q) ||
        p.teamId.toLowerCase().includes(q)
    );
  }, [summary, category, search]);

  return (
    <div className="space-y-6">
      {/* Header + Scope Switch */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-4 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-slate-900">{title}</h3>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
              {summary.totalPlayedMatches} Laga Terhitung
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>

        {allowScopeSwitch && (
          <div
            role="group"
            aria-label="Filter fase penghargaan"
            className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0"
          >
            {SCOPE_LABELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScope(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  scope === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 3 Official Award Podium Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <AwardPodiumCard
          badge="SEPATU EMAS · GOLDEN BOOT"
          title="Pencetak Gol Terbanyak"
          player={summary.goldenBoot}
          primaryStatLabel="Total Gol"
          primaryStatValue={summary.goldenBoot ? `${summary.goldenBoot.goals} Gol` : '-'}
          secondaryDetail={
            summary.goldenBoot
              ? `${summary.goldenBoot.assists} Assist · ${summary.goldenBoot.matchesPlayed} Laga`
              : ''
          }
          featured
          icon={Trophy}
        />

        <AwardPodiumCard
          badge="RAJA ASSIST · TOP PLAYMAKER"
          title="Pengumpan Gol Terbanyak"
          player={summary.topAssist}
          primaryStatLabel="Total Assist"
          primaryStatValue={summary.topAssist ? `${summary.topAssist.assists} Assist` : '-'}
          secondaryDetail={
            summary.topAssist
              ? `${summary.topAssist.goals} Gol · ${summary.topAssist.matchesPlayed} Laga`
              : ''
          }
          icon={Sparkles}
        />

        <AwardPodiumCard
          badge="BOLA EMAS · GOLDEN BALL"
          title="Pemain Terbaik (Rating & MOTM)"
          player={summary.bestPlayer}
          primaryStatLabel="Rata-rata Rating"
          primaryStatValue={summary.bestPlayer ? summary.bestPlayer.avgRating.toFixed(2) : '-'}
          secondaryDetail={
            summary.bestPlayer
              ? `${summary.bestPlayer.motmCount} MOTM · ${summary.bestPlayer.matchesPlayed} Laga`
              : ''
          }
          icon={Star}
        />
      </section>

      {/* Full Leaderboard Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {CATEGORY_LABELS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  category === cat.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama pemain atau negara..."
              aria-label="Cari pemain di papan peringkat penghargaan"
              className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        {activeList.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-slate-500">
            <Award className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            {summary.totalPlayedMatches === 0
              ? 'Belum ada pertandingan yang disimulasikan pada fase ini. Mulai laga dari Dashboard Utama untuk merekam statistik penghargaan.'
              : 'Tidak ada data pemain yang cocok dengan pencarian atau kategori ini.'}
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
                  <th className="px-3 py-2.5 text-right font-medium">Kartu (K/M)</th>
                  <th className="px-4 py-2.5 text-right font-medium">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeList.slice(0, 60).map((p, idx) => (
                  <tr key={p.playerId} className={idx < 3 ? 'bg-amber-50/25' : ''}>
                    <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                      {idx === 0 ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                          <Medal className="h-3.5 w-3.5" />1
                        </span>
                      ) : (
                        idx + 1
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{p.playerName}</td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {p.teamFlag} {p.teamName}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-500">{p.position}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      €{p.marketValueEurM}M
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.matchesPlayed}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-700">
                      {p.goals}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-sky-700">
                      {p.assists}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{p.motmCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {p.yellowCards}/{p.redCards}
                    </td>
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
  );
}
