import { createInitialTeamsAndPlayers } from '../engine/teamsData.ts';
import type { Match, Player, RankingSnapshot } from '../engine/types.ts';

export const MATCH_CHUNK_SIZE = 60;
export const RANKING_CHUNK_SIZE = 2100;
export const MAX_NOTIFICATIONS = 60;

export interface PlayerStatDelta {
  g: number;
  a: number;
  mp: number;
  motm: number;
  yc: number;
  rc: number;
  trp: number;
}

export interface StoredMatchRow {
  id: string;
  sim_day: number;
  stage: string;
  confederation: string | null;
  round_name: string;
  home_team_id: string;
  away_team_id: string;
  home_score: number;
  away_score: number;
  home_penalties: number | null;
  away_penalties: number | null;
  winner_id: string | null;
  home_delta: number;
  away_delta: number;
  motm_player: string | null;
}

export interface TeamSnapshotRow {
  sim_day: number;
  rank_pos: number;
  fifa_points: number;
  delta: number;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return null as unknown as T;
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : stripUndefinedDeep(item))) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function extractPlayerDeltas(players: Record<string, Player[]>): Record<string, PlayerStatDelta> {
  const deltas: Record<string, PlayerStatDelta> = {};
  for (const squad of Object.values(players)) {
    for (const p of squad) {
      if (
        p.matchesPlayed > 0 ||
        p.goals > 0 ||
        p.assists > 0 ||
        p.motmCount > 0 ||
        p.yellowCards > 0 ||
        p.redCards > 0 ||
        p.totalRatingPoints > 0
      ) {
        deltas[p.id] = {
          g: p.goals,
          a: p.assists,
          mp: p.matchesPlayed,
          motm: p.motmCount,
          yc: p.yellowCards,
          rc: p.redCards,
          trp: p.totalRatingPoints,
        };
      }
    }
  }
  return deltas;
}

export function hydratePlayersWithDeltas(deltas: Record<string, PlayerStatDelta>): Record<string, Player[]> {
  const { players } = createInitialTeamsAndPlayers();
  for (const squad of Object.values(players)) {
    for (const p of squad) {
      const d = deltas[p.id];
      if (d) {
        p.goals = d.g ?? 0;
        p.assists = d.a ?? 0;
        p.matchesPlayed = d.mp ?? 0;
        p.motmCount = d.motm ?? 0;
        p.yellowCards = d.yc ?? 0;
        p.redCards = d.rc ?? 0;
        p.totalRatingPoints = d.trp ?? 0;
      }
    }
  }
  return players;
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

function chunkElementsEqual<T>(a: T[], b: T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function diffChunks<T>(
  prevItems: T[] | null,
  nextItems: T[],
  chunkSize: number,
  prevChunkCount?: number
): { chunks: T[][]; dirtyIndices: number[]; deletedIndices: number[] } {
  const nextChunks = chunkArray(nextItems, chunkSize);
  if (prevItems === nextItems) {
    return { chunks: nextChunks, dirtyIndices: [], deletedIndices: [] };
  }
  const prevChunks = prevItems ? chunkArray(prevItems, chunkSize) : [];
  const knownPrevCount = prevChunkCount ?? prevChunks.length;
  const dirtyIndices: number[] = [];

  for (let i = 0; i < nextChunks.length; i++) {
    if (
      !prevItems ||
      i >= prevChunks.length ||
      (!chunkElementsEqual(prevChunks[i], nextChunks[i]) &&
        JSON.stringify(prevChunks[i]) !== JSON.stringify(nextChunks[i]))
    ) {
      dirtyIndices.push(i);
    }
  }

  const deletedIndices: number[] = [];
  for (let i = nextChunks.length; i < knownPrevCount; i++) {
    deletedIndices.push(i);
  }

  return { chunks: nextChunks, dirtyIndices, deletedIndices };
}

export function queryInMemoryHistory(params: {
  matches: Match[];
  snapshots: RankingSnapshot[];
  teamId?: string;
  confederation?: string;
  stage?: string;
  simDay?: number | string;
  limit?: number;
}): { matches: StoredMatchRow[]; teamSnapshots: TeamSnapshotRow[] } {
  const lim = Math.min(300, Math.max(10, Number(params.limit) || 100));
  const played = params.matches.filter((m) => m.played);

  const filtered = played
    .filter((m) => {
      if (params.teamId && m.homeTeamId !== params.teamId && m.awayTeamId !== params.teamId) {
        return false;
      }
      if (params.confederation && params.confederation !== 'ALL' && m.confederation !== params.confederation) {
        return false;
      }
      if (params.stage && params.stage !== 'ALL' && m.stage !== params.stage) {
        return false;
      }
      if (params.simDay !== undefined && params.simDay !== 'ALL' && Number.isFinite(Number(params.simDay))) {
        if (m.simDay !== Number(params.simDay)) return false;
      }
      return true;
    })
    .sort((a, b) => b.simDay - a.simDay || a.id.localeCompare(b.id))
    .slice(0, lim)
    .map(
      (m): StoredMatchRow => ({
        id: m.id,
        sim_day: m.simDay,
        stage: m.stage,
        confederation: m.confederation ?? null,
        round_name: m.roundName,
        home_team_id: m.homeTeamId,
        away_team_id: m.awayTeamId,
        home_score: m.homeScore ?? 0,
        away_score: m.awayScore ?? 0,
        home_penalties: m.homePenalties ?? null,
        away_penalties: m.awayPenalties ?? null,
        winner_id: m.winnerId ?? null,
        home_delta: m.homePointsDelta,
        away_delta: m.awayPointsDelta,
        motm_player: m.motmPlayerName ?? null,
      })
    );

  const teamSnapshots = params.teamId
    ? params.snapshots
        .filter((s) => s.teamId === params.teamId)
        .sort((a, b) => a.simDay - b.simDay)
        .map(
          (s): TeamSnapshotRow => ({
            sim_day: s.simDay,
            rank_pos: s.rank,
            fifa_points: s.fifaPoints,
            delta: s.delta,
          })
        )
    : [];

  return { matches: filtered, teamSnapshots };
}
