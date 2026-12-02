import { formatIndonesianDate } from './calendar.ts';
import type {
  Confederation,
  Match,
  Player,
  PlayerPosition,
  Team,
  TournamentState,
} from './types.ts';

export type AwardScope = 'ALL' | 'QUALIFICATION' | 'WORLD_CUP';

export interface PlayerAwardRow {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamFlag: string;
  confederation: Confederation;
  position: PlayerPosition;
  marketValueEurM: number;
  matchesPlayed: number;
  goals: number;
  assists: number;
  motmCount: number;
  yellowCards: number;
  redCards: number;
  totalRatingPoints: number;
  avgRating: number;
  goalContributions: number;
}

export interface TournamentAwardsSummary {
  scope: AwardScope;
  totalPlayedMatches: number;
  goldenBoot: PlayerAwardRow | null;
  topAssist: PlayerAwardRow | null;
  bestPlayer: PlayerAwardRow | null;
  mostMotm: PlayerAwardRow | null;
  leaderboardByGoals: PlayerAwardRow[];
  leaderboardByAssists: PlayerAwardRow[];
  leaderboardByRating: PlayerAwardRow[];
  leaderboardByCards: PlayerAwardRow[];
  allPlayers: PlayerAwardRow[];
}

export interface HallOfFameAwardWinner {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamFlag: string;
  value: number;
  secondaryValue: number;
}

export interface HallOfFameEntry {
  id: string;
  slotId: string;
  slotName: string;
  editionKey: string;
  championTeamId: string;
  championName: string;
  championFlag: string;
  runnerUpTeamId: string | null;
  runnerUpName: string | null;
  runnerUpFlag: string | null;
  thirdPlaceTeamId: string | null;
  thirdPlaceName: string | null;
  thirdPlaceFlag: string | null;
  goldenBoot: HallOfFameAwardWinner | null;
  topAssist: HallOfFameAwardWinner | null;
  bestPlayer: HallOfFameAwardWinner | null;
  totalMatchesPlayed: number;
  completedDay: number;
  completedDateLabel: string;
  createdAt: string;
}

export function filterMatchesByAwardScope(matches: Match[], scope: AwardScope): Match[] {
  return matches.filter((m) => {
    if (!m.played) return false;
    if (scope === 'WORLD_CUP') return m.stage.startsWith('WC_');
    if (scope === 'QUALIFICATION') return !m.stage.startsWith('WC_');
    return true;
  });
}

function buildPlayerLookup(players: Record<string, Player[]>): Map<string, Player> {
  const map = new Map<string, Player>();
  for (const squad of Object.values(players)) {
    for (const p of squad) {
      map.set(p.id, p);
    }
  }
  return map;
}

function compareGoldenBoot(a: PlayerAwardRow, b: PlayerAwardRow): number {
  if (b.goals !== a.goals) return b.goals - a.goals;
  if (b.assists !== a.assists) return b.assists - a.assists;
  if (a.matchesPlayed !== b.matchesPlayed) return a.matchesPlayed - b.matchesPlayed;
  if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
  return a.playerName.localeCompare(b.playerName);
}

function compareTopAssist(a: PlayerAwardRow, b: PlayerAwardRow): number {
  if (b.assists !== a.assists) return b.assists - a.assists;
  if (b.goals !== a.goals) return b.goals - a.goals;
  if (a.matchesPlayed !== b.matchesPlayed) return a.matchesPlayed - b.matchesPlayed;
  if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
  return a.playerName.localeCompare(b.playerName);
}

function compareBestPlayer(a: PlayerAwardRow, b: PlayerAwardRow): number {
  if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
  if (b.motmCount !== a.motmCount) return b.motmCount - a.motmCount;
  if (b.goalContributions !== a.goalContributions) return b.goalContributions - a.goalContributions;
  if (b.matchesPlayed !== a.matchesPlayed) return b.matchesPlayed - a.matchesPlayed;
  return a.playerName.localeCompare(b.playerName);
}

function compareMostMotm(a: PlayerAwardRow, b: PlayerAwardRow): number {
  if (b.motmCount !== a.motmCount) return b.motmCount - a.motmCount;
  if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
  if (b.goalContributions !== a.goalContributions) return b.goalContributions - a.goalContributions;
  return a.playerName.localeCompare(b.playerName);
}

function compareCards(a: PlayerAwardRow, b: PlayerAwardRow): number {
  const aScore = a.redCards * 3 + a.yellowCards;
  const bScore = b.redCards * 3 + b.yellowCards;
  if (bScore !== aScore) return bScore - aScore;
  if (b.redCards !== a.redCards) return b.redCards - a.redCards;
  if (b.yellowCards !== a.yellowCards) return b.yellowCards - a.yellowCards;
  return a.playerName.localeCompare(b.playerName);
}

export function computeTournamentAwards(
  state: Pick<TournamentState, 'matches' | 'teams' | 'players'>,
  scope: AwardScope = 'ALL'
): TournamentAwardsSummary {
  const scopedMatches = filterMatchesByAwardScope(state.matches, scope);
  const playerLookup = buildPlayerLookup(state.players);
  const acc = new Map<string, PlayerAwardRow>();

  for (const match of scopedMatches) {
    if (Array.isArray(match.playerStats) && match.playerStats.length > 0) {
      for (const stat of match.playerStats) {
        const team: Team | undefined = state.teams[stat.teamId];
        const basePlayer = playerLookup.get(stat.playerId);
        let row = acc.get(stat.playerId);
        if (!row) {
          row = {
            playerId: stat.playerId,
            playerName: stat.playerName || basePlayer?.name || stat.playerId,
            teamId: stat.teamId,
            teamName: team?.name ?? stat.teamId,
            teamFlag: team?.flag ?? '',
            confederation: team?.confederation ?? 'FIFA' as unknown as Confederation,
            position: stat.position ?? basePlayer?.position ?? 'MID',
            marketValueEurM: basePlayer?.marketValueEurM ?? 1,
            matchesPlayed: 0,
            goals: 0,
            assists: 0,
            motmCount: 0,
            yellowCards: 0,
            redCards: 0,
            totalRatingPoints: 0,
            avgRating: 0,
            goalContributions: 0,
          };
          acc.set(stat.playerId, row);
        }
        row.matchesPlayed += 1;
        row.goals += stat.goals;
        row.assists += stat.assists;
        row.motmCount += stat.isMotm ? 1 : 0;
        row.yellowCards += stat.yellowCard ? 1 : 0;
        row.redCards += stat.redCard ? 1 : 0;
        row.totalRatingPoints += stat.rating;
      }
    } else {
      // Graceful fallback if legacy match only recorded events without playerStats
      for (const ev of match.events ?? []) {
        if (ev.type !== 'GOAL' && ev.type !== 'PENALTY_GOAL' && ev.type !== 'ASSIST' && ev.type !== 'YELLOW' && ev.type !== 'RED') {
          continue;
        }
        const team = state.teams[ev.teamId];
        const basePlayer = playerLookup.get(ev.playerId);
        let row = acc.get(ev.playerId);
        if (!row) {
          row = {
            playerId: ev.playerId,
            playerName: ev.playerName || basePlayer?.name || ev.playerId,
            teamId: ev.teamId,
            teamName: team?.name ?? ev.teamId,
            teamFlag: team?.flag ?? '',
            confederation: team?.confederation ?? ('AFC' as Confederation),
            position: basePlayer?.position ?? 'MID',
            marketValueEurM: basePlayer?.marketValueEurM ?? 1,
            matchesPlayed: 1,
            goals: 0,
            assists: 0,
            motmCount: 0,
            yellowCards: 0,
            redCards: 0,
            totalRatingPoints: 6.5,
            avgRating: 6.5,
            goalContributions: 0,
          };
          acc.set(ev.playerId, row);
        }
        if (ev.type === 'GOAL' || ev.type === 'PENALTY_GOAL') row.goals += 1;
        if (ev.type === 'ASSIST') row.assists += 1;
        if (ev.type === 'YELLOW') row.yellowCards += 1;
        if (ev.type === 'RED') row.redCards += 1;
      }
    }
  }

  const allPlayers = Array.from(acc.values()).map((row) => ({
    ...row,
    totalRatingPoints: Math.round(row.totalRatingPoints * 10) / 10,
    avgRating: row.matchesPlayed > 0 ? Math.round((row.totalRatingPoints / row.matchesPlayed) * 100) / 100 : 0,
    goalContributions: row.goals + row.assists,
  }));

  const leaderboardByGoals = [...allPlayers].sort(compareGoldenBoot);
  const leaderboardByAssists = [...allPlayers].sort(compareTopAssist);

  // Require at least 2 matches played for Golden Ball when the sample has players with 2+ matches
  const maxPlayed = allPlayers.reduce((max, p) => Math.max(max, p.matchesPlayed), 0);
  const minMatchesForBest = maxPlayed >= 3 ? Math.min(3, Math.ceil(maxPlayed * 0.4)) : maxPlayed >= 2 ? 2 : 1;
  const qualifiedForRating = allPlayers.filter((p) => p.matchesPlayed >= minMatchesForBest);
  const ratingPool = qualifiedForRating.length > 0 ? qualifiedForRating : allPlayers;

  const leaderboardByRating = [...ratingPool].sort(compareBestPlayer);
  const leaderboardByMotm = [...allPlayers].sort(compareMostMotm);
  const leaderboardByCards = allPlayers
    .filter((p) => p.yellowCards > 0 || p.redCards > 0)
    .sort(compareCards);

  const goldenBoot = leaderboardByGoals.find((p) => p.goals > 0) ?? leaderboardByGoals[0] ?? null;
  const topAssist = leaderboardByAssists.find((p) => p.assists > 0) ?? leaderboardByAssists[0] ?? null;
  const bestPlayer = leaderboardByRating[0] ?? null;
  const mostMotm = leaderboardByMotm.find((p) => p.motmCount > 0) ?? leaderboardByMotm[0] ?? null;

  return {
    scope,
    totalPlayedMatches: scopedMatches.length,
    goldenBoot,
    topAssist,
    bestPlayer,
    mostMotm,
    leaderboardByGoals,
    leaderboardByAssists,
    leaderboardByRating,
    leaderboardByCards,
    allPlayers,
  };
}

export function buildHallOfFameEditionKey(
  slotId: string,
  state: Pick<TournamentState, 'currentDay' | 'championTeamId' | 'matches'>
): string {
  const playedCount = state.matches.filter((m) => m.played).length;
  return `${slotId}_${state.currentDay}_${state.championTeamId ?? 'NONE'}_${playedCount}`;
}

export function buildHallOfFameEntry(params: {
  id: string;
  slotId: string;
  slotName: string;
  state: TournamentState;
  createdAt?: string;
}): HallOfFameEntry | null {
  const { id, slotId, slotName, state, createdAt } = params;
  if (state.phase !== 'COMPLETED' || !state.championTeamId) return null;

  const champion = state.teams[state.championTeamId];
  if (!champion) return null;
  const runnerUp = state.runnerUpTeamId ? state.teams[state.runnerUpTeamId] : null;
  const thirdPlace = state.thirdPlaceTeamId ? state.teams[state.thirdPlaceTeamId] : null;

  // Prefer World Cup finals awards; fall back to ALL if no WC matches recorded
  const wcAwards = computeTournamentAwards(state, 'WORLD_CUP');
  const awards = wcAwards.totalPlayedMatches > 0 ? wcAwards : computeTournamentAwards(state, 'ALL');
  const totalMatchesPlayed = state.matches.filter((m) => m.played).length;

  const toWinner = (
    row: PlayerAwardRow | null,
    value: number,
    secondaryValue: number
  ): HallOfFameAwardWinner | null => {
    if (!row) return null;
    return {
      playerId: row.playerId,
      playerName: row.playerName,
      teamId: row.teamId,
      teamName: row.teamName,
      teamFlag: row.teamFlag,
      value,
      secondaryValue,
    };
  };

  return {
    id,
    slotId,
    slotName: slotName.trim().slice(0, 60) || 'Karier Utama',
    editionKey: buildHallOfFameEditionKey(slotId, state),
    championTeamId: champion.id,
    championName: champion.name,
    championFlag: champion.flag,
    runnerUpTeamId: runnerUp?.id ?? null,
    runnerUpName: runnerUp?.name ?? null,
    runnerUpFlag: runnerUp?.flag ?? null,
    thirdPlaceTeamId: thirdPlace?.id ?? null,
    thirdPlaceName: thirdPlace?.name ?? null,
    thirdPlaceFlag: thirdPlace?.flag ?? null,
    goldenBoot: toWinner(
      awards.goldenBoot,
      awards.goldenBoot?.goals ?? 0,
      awards.goldenBoot?.matchesPlayed ?? 0
    ),
    topAssist: toWinner(
      awards.topAssist,
      awards.topAssist?.assists ?? 0,
      awards.topAssist?.matchesPlayed ?? 0
    ),
    bestPlayer: toWinner(
      awards.bestPlayer,
      awards.bestPlayer?.avgRating ?? 0,
      awards.bestPlayer?.motmCount ?? 0
    ),
    totalMatchesPlayed,
    completedDay: state.currentDay,
    completedDateLabel: formatIndonesianDate(state.currentDay, true),
    createdAt: createdAt ?? new Date().toISOString(),
  };
}
