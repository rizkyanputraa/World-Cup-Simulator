import type { MatchStage, Team } from './types.ts';

/**
 * Official FIFA/Coca-Cola Men's World Ranking Importance Coefficient (I)
 * - World Cup Qualification & Play-off matches: 25
 * - World Cup Final Tournament (Group Stage through Round of 16): 50
 * - World Cup Final Tournament (Quarter-Finals onwards): 60
 */
export function getFifaImportanceCoefficient(stage: MatchStage): number {
  switch (stage) {
    case 'WC_QF':
    case 'WC_SF':
    case 'WC_THIRD':
    case 'WC_FINAL':
      return 60;
    case 'WC_GROUP':
    case 'WC_R32':
    case 'WC_R16':
      return 50;
    default:
      return 25;
  }
}

export function isKnockoutStage(stage: MatchStage): boolean {
  return (
    stage === 'INTER_PLAYOFF' ||
    stage === 'WC_R32' ||
    stage === 'WC_R16' ||
    stage === 'WC_QF' ||
    stage === 'WC_SF' ||
    stage === 'WC_THIRD' ||
    stage === 'WC_FINAL'
  );
}

/**
 * Official FIFA Elo Expected Result Formula:
 * We = 1 / (10^(-dr / 600) + 1)
 * where dr = P_team - P_opponent
 */
export function calculateExpectedScore(teamPoints: number, opponentPoints: number): number {
  const dr = teamPoints - opponentPoints;
  return 1 / (Math.pow(10, -dr / 600) + 1);
}

export interface FifaDeltaInput {
  homePoints: number;
  awayPoints: number;
  homeScore: number;
  awayScore: number;
  homePenalties?: number | null;
  awayPenalties?: number | null;
  stage: MatchStage;
}

export interface FifaDeltaResult {
  homeDelta: number;
  awayDelta: number;
  importance: number;
}

/**
 * Computes FIFA ranking point deltas for a single match using official FIFA rules:
 * P = P_before + I * (W - We)
 * - Normal Win: W = 1, Loss: W = 0, Draw: W = 0.5
 * - Penalty Shootout: Winner gets W = 0.75, Loser gets W = 0.5
 * - Final Competition Knockout Protection: teams cannot lose points in knockout rounds of the World Cup final tournament.
 */
export function calculateFifaPointsDelta(input: FifaDeltaInput): FifaDeltaResult {
  const importance = getFifaImportanceCoefficient(input.stage);
  const weHome = calculateExpectedScore(input.homePoints, input.awayPoints);
  const weAway = 1 - weHome;

  let wHome = 0.5;
  let wAway = 0.5;

  const decidedByPenalties =
    input.homeScore === input.awayScore &&
    input.homePenalties != null &&
    input.awayPenalties != null &&
    input.homePenalties !== input.awayPenalties;

  if (decidedByPenalties) {
    if ((input.homePenalties ?? 0) > (input.awayPenalties ?? 0)) {
      wHome = 0.75;
      wAway = 0.5;
    } else {
      wHome = 0.5;
      wAway = 0.75;
    }
  } else if (input.homeScore > input.awayScore) {
    wHome = 1;
    wAway = 0;
  } else if (input.awayScore > input.homeScore) {
    wHome = 0;
    wAway = 1;
  }

  let homeDelta = importance * (wHome - weHome);
  let awayDelta = importance * (wAway - weAway);

  // Official FIFA rule: teams cannot lose ranking points in knockout stages of a final competition
  const isFinalKnockout =
    input.stage === 'WC_R32' ||
    input.stage === 'WC_R16' ||
    input.stage === 'WC_QF' ||
    input.stage === 'WC_SF' ||
    input.stage === 'WC_THIRD' ||
    input.stage === 'WC_FINAL';

  if (isFinalKnockout) {
    if (homeDelta < 0) homeDelta = 0;
    if (awayDelta < 0) awayDelta = 0;
  }

  return {
    homeDelta: Math.round(homeDelta * 100) / 100,
    awayDelta: Math.round(awayDelta * 100) / 100,
    importance,
  };
}

/**
 * Daily Batch Ranking Update:
 * Applies all pending daily deltas accumulated during the day, resets pending deltas to 0,
 * and recalculates global ranks 1..N.
 */
export function applyDailyRankingUpdate(teams: Record<string, Team>): {
  updatedTeams: Record<string, Team>;
  changes: Array<{ teamId: string; rank: number; previousRank: number; fifaPoints: number; delta: number }>;
} {
  const nextTeams: Record<string, Team> = {};
  const deltaById: Record<string, number> = {};

  for (const [id, team] of Object.entries(teams)) {
    const delta = Math.round(team.pendingPointsDelta * 100) / 100;
    deltaById[id] = delta;
    nextTeams[id] = {
      ...team,
      previousRank: team.rank,
      fifaPoints: Math.max(400, Math.round((team.fifaPoints + delta) * 100) / 100),
      pendingPointsDelta: 0,
    };
  }

  const sorted = Object.values(nextTeams).sort((a, b) => {
    if (b.fifaPoints !== a.fifaPoints) return b.fifaPoints - a.fifaPoints;
    return b.marketValueEurM - a.marketValueEurM;
  });

  const changes: Array<{ teamId: string; rank: number; previousRank: number; fifaPoints: number; delta: number }> = [];
  sorted.forEach((team, idx) => {
    const newRank = idx + 1;
    nextTeams[team.id].rank = newRank;
    changes.push({
      teamId: team.id,
      rank: newRank,
      previousRank: nextTeams[team.id].previousRank,
      fifaPoints: nextTeams[team.id].fifaPoints,
      delta: deltaById[team.id] ?? 0,
    });
  });

  return { updatedTeams: nextTeams, changes };
}
