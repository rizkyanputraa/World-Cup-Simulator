import { calculateFifaPointsDelta, isKnockoutStage } from './fifaFormula.ts';
import type { Match, MatchEvent, Player, PlayerMatchStat, Team } from './types.ts';

export interface SimulationRng {
  next: () => number; // [0, 1)
}

export function createSeededRng(seed: number): SimulationRng {
  let state = seed >>> 0 || 1;
  return {
    next: () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    },
  };
}

export const defaultRng: SimulationRng = {
  next: () => Math.random(),
};

/**
 * Computes composite team strength combining:
 * 1. Official FIFA Ranking Points (primary base)
 * 2. Squad Market Value in €M (log-scaled bonus up to ~190 Elo equivalent)
 * 3. Home Advantage Factor (+75 Elo equivalent for home stadium, or +55 for World Cup Hosts)
 */
export function computeCompositeStrength(
  team: Team,
  isHome: boolean,
  isNeutralVenue: boolean
): number {
  const fifaComponent = team.fifaPoints;
  const marketComponent = Math.log10(Math.max(1, team.marketValueEurM) + 1) * 58;
  let homeBonus = 0;
  if (!isNeutralVenue && isHome) {
    homeBonus = 75;
  } else if (isNeutralVenue && team.isHost) {
    // Hosts playing in North America retain partial home crowd edge
    homeBonus = 48;
  }
  return fifaComponent + marketComponent + homeBonus;
}

function samplePoisson(lambda: number, rng: SimulationRng): number {
  const clamped = Math.max(0.18, Math.min(4.6, lambda));
  const L = Math.exp(-clamped);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng.next();
  } while (p > L && k < 10);
  return k - 1;
}

function pickWeightedPlayer(
  squad: Player[],
  weightsFn: (p: Player) => number,
  rng: SimulationRng
): Player {
  const weights = squad.map((p) => Math.max(0, weightsFn(p)));
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (total <= 0) {
    return squad[Math.floor(rng.next() * squad.length)];
  }
  let roll = rng.next() * total;
  for (let i = 0; i < squad.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return squad[i];
  }
  return squad[squad.length - 1];
}

function goalWeight(p: Player): number {
  if (p.position === 'GK') return 0;
  const posMult = p.position === 'FWD' ? 4.2 : p.position === 'MID' ? 2.1 : 0.55;
  return posMult * Math.pow(Math.max(55, p.rating) / 70, 2);
}

function assistWeight(p: Player): number {
  const posMult =
    p.position === 'MID' ? 3.5 : p.position === 'FWD' ? 2.6 : p.position === 'DEF' ? 1.1 : 0.05;
  return posMult * Math.pow(Math.max(55, p.rating) / 70, 1.8);
}

export interface SimulatedMatchOutcome {
  updatedMatch: Match;
  homeTeamDelta: number;
  awayTeamDelta: number;
  updatedHomePlayers: Player[];
  updatedAwayPlayers: Player[];
}

export function simulateSingleMatch(
  match: Match,
  homeTeam: Team,
  awayTeam: Team,
  homeSquad: Player[],
  awaySquad: Player[],
  options?: { forceKnockoutWinner?: boolean; previousLegMatch?: Match; rng?: SimulationRng }
): SimulatedMatchOutcome {
  const rng = options?.rng ?? defaultRng;

  const homeStrength = computeCompositeStrength(homeTeam, true, match.isNeutralVenue);
  const awayStrength = computeCompositeStrength(awayTeam, false, match.isNeutralVenue);

  const strengthDiff = homeStrength - awayStrength;
  // Expected share from strength difference
  const expectedHome = 1 / (Math.pow(10, -strengthDiff / 420) + 1);

  // Convert expected win share to realistic goal expectations (average total goals ~2.55)
  const baseTotalGoals = 2.45 + Math.min(0.9, Math.abs(strengthDiff) / 650);
  const lambdaHome = baseTotalGoals * (0.22 + 0.78 * expectedHome);
  const lambdaAway = baseTotalGoals * (0.22 + 0.78 * (1 - expectedHome));

  let homeScore = samplePoisson(lambdaHome, rng);
  let awayScore = samplePoisson(lambdaAway, rng);

  let homePenalties: number | null = null;
  let awayPenalties: number | null = null;
  let winnerId: string | null = null;

  const prevLeg = match.leg === 2 ? options?.previousLegMatch : undefined;
  const isTwoLegAggregateDeadlock = (() => {
    if (!prevLeg || !prevLeg.played) return false;
    const t1Agg = (prevLeg.homeScore ?? 0) + awayScore;
    const t2Agg = (prevLeg.awayScore ?? 0) + homeScore;
    const t1Away = awayScore;
    const t2Away = prevLeg.awayScore ?? 0;
    return t1Agg === t2Agg && t1Away === t2Away;
  })();

  const mustDecideWinner =
    Boolean(options?.forceKnockoutWinner) || (isKnockoutStage(match.stage) && match.leg !== 1);

  if (isTwoLegAggregateDeadlock) {
    // Aggregate & away goals identical across 2 legs: play Extra Time / Penalty Shootout
    if (rng.next() < 0.34) {
      if (rng.next() < expectedHome) {
        homeScore += 1;
      } else {
        awayScore += 1;
      }
      winnerId = homeScore > awayScore ? homeTeam.id : awayScore > homeScore ? awayTeam.id : null;
    } else {
      const homePenAdvantage = expectedHome * 0.12;
      let hp = 3 + Math.floor(rng.next() * 3);
      let ap = 3 + Math.floor(rng.next() * 3);
      if (hp === ap) {
        if (rng.next() < 0.5 + homePenAdvantage) hp += 1;
        else ap += 1;
      }
      homePenalties = hp;
      awayPenalties = ap;
      winnerId = hp > ap ? homeTeam.id : awayTeam.id;
    }
  } else if (homeScore > awayScore) {
    winnerId = homeTeam.id;
  } else if (awayScore > homeScore) {
    winnerId = awayTeam.id;
  } else if (mustDecideWinner) {
    // Extra time small chance of tiebreaker goal
    if (rng.next() < 0.36) {
      if (rng.next() < expectedHome) {
        homeScore += 1;
        winnerId = homeTeam.id;
      } else {
        awayScore += 1;
        winnerId = awayTeam.id;
      }
    } else {
      // Penalty shootout
      const homePenAdvantage = expectedHome * 0.12;
      let hp = 3 + Math.floor(rng.next() * 3);
      let ap = 3 + Math.floor(rng.next() * 3);
      if (hp === ap) {
        if (rng.next() < 0.5 + homePenAdvantage) hp += 1;
        else ap += 1;
      }
      homePenalties = hp;
      awayPenalties = ap;
      winnerId = hp > ap ? homeTeam.id : awayTeam.id;
    }
  }

  // Official FIFA Ranking Delta (always calculated using current start-of-day official FIFA points)
  const { homeDelta, awayDelta, importance } = calculateFifaPointsDelta({
    homePoints: homeTeam.fifaPoints,
    awayPoints: awayTeam.fifaPoints,
    homeScore,
    awayScore,
    homePenalties,
    awayPenalties,
    stage: match.stage,
  });

  // Generate match events and per-player performance ratings
  const events: MatchEvent[] = [];
  const homeGoalCounts: Record<string, number> = {};
  const homeAssistCounts: Record<string, number> = {};
  const awayGoalCounts: Record<string, number> = {};
  const awayAssistCounts: Record<string, number> = {};

  for (let g = 0; g < homeScore; g++) {
    const scorer = pickWeightedPlayer(homeSquad, goalWeight, rng);
    homeGoalCounts[scorer.id] = (homeGoalCounts[scorer.id] ?? 0) + 1;
    const minute = 1 + Math.floor(rng.next() * 90);
    events.push({
      minute,
      type: 'GOAL',
      playerId: scorer.id,
      playerName: scorer.name,
      teamId: homeTeam.id,
    });
    if (rng.next() < 0.72 && homeSquad.length > 1) {
      const assisterPool = homeSquad.filter((p) => p.id !== scorer.id);
      const assister = pickWeightedPlayer(assisterPool, assistWeight, rng);
      homeAssistCounts[assister.id] = (homeAssistCounts[assister.id] ?? 0) + 1;
      events.push({
        minute,
        type: 'ASSIST',
        playerId: assister.id,
        playerName: assister.name,
        teamId: homeTeam.id,
      });
    }
  }

  for (let g = 0; g < awayScore; g++) {
    const scorer = pickWeightedPlayer(awaySquad, goalWeight, rng);
    awayGoalCounts[scorer.id] = (awayGoalCounts[scorer.id] ?? 0) + 1;
    const minute = 1 + Math.floor(rng.next() * 90);
    events.push({
      minute,
      type: 'GOAL',
      playerId: scorer.id,
      playerName: scorer.name,
      teamId: awayTeam.id,
    });
    if (rng.next() < 0.72 && awaySquad.length > 1) {
      const assisterPool = awaySquad.filter((p) => p.id !== scorer.id);
      const assister = pickWeightedPlayer(assisterPool, assistWeight, rng);
      awayAssistCounts[assister.id] = (awayAssistCounts[assister.id] ?? 0) + 1;
      events.push({
        minute,
        type: 'ASSIST',
        playerId: assister.id,
        playerName: assister.name,
        teamId: awayTeam.id,
      });
    }
  }

  events.sort((a, b) => a.minute - b.minute);

  const buildTeamMatchStats = (
    squad: Player[],
    goalMap: Record<string, number>,
    assistMap: Record<string, number>,
    goalsConceded: number,
    wonMatch: boolean,
    lostMatch: boolean
  ): PlayerMatchStat[] => {
    return squad.map((p) => {
      const goals = goalMap[p.id] ?? 0;
      const assists = assistMap[p.id] ?? 0;
      const yellowCard = rng.next() < 0.14;
      const redCard = !yellowCard && rng.next() < 0.015;
      let base = 6.3 + (p.rating - 70) * 0.02 + (rng.next() - 0.45) * 0.9;
      if (wonMatch) base += 0.45;
      if (lostMatch) base -= 0.35;
      if ((p.position === 'GK' || p.position === 'DEF') && goalsConceded === 0) base += 0.55;
      if ((p.position === 'GK' || p.position === 'DEF') && goalsConceded >= 3) base -= 0.45;
      base += goals * 1.05 + assists * 0.65;
      if (yellowCard) base -= 0.25;
      if (redCard) base -= 1.1;

      const rating = Math.round(Math.max(4.8, Math.min(9.9, base)) * 10) / 10;

      if (yellowCard) {
        events.push({
          minute: 10 + Math.floor(rng.next() * 78),
          type: 'YELLOW',
          playerId: p.id,
          playerName: p.name,
          teamId: p.teamId,
        });
      }
      if (redCard) {
        events.push({
          minute: 25 + Math.floor(rng.next() * 64),
          type: 'RED',
          playerId: p.id,
          playerName: p.name,
          teamId: p.teamId,
        });
      }

      return {
        playerId: p.id,
        playerName: p.name,
        teamId: p.teamId,
        position: p.position,
        goals,
        assists,
        rating,
        yellowCard,
        redCard,
        isMotm: false,
      };
    });
  };

  const homeWon = winnerId === homeTeam.id;
  const awayWon = winnerId === awayTeam.id;
  const homeStats = buildTeamMatchStats(homeSquad, homeGoalCounts, homeAssistCounts, awayScore, homeWon, awayWon);
  const awayStats = buildTeamMatchStats(awaySquad, awayGoalCounts, awayAssistCounts, homeScore, awayWon, homeWon);

  const allMatchStats = [...homeStats, ...awayStats];
  let motmStat = allMatchStats[0];
  for (const stat of allMatchStats) {
    if (stat.rating > motmStat.rating) {
      motmStat = stat;
    }
  }
  if (motmStat) {
    motmStat.isMotm = true;
  }

  events.sort((a, b) => a.minute - b.minute);

  const applyStatsToSquad = (squad: Player[], stats: PlayerMatchStat[]): Player[] => {
    const map = new Map(stats.map((s) => [s.playerId, s]));
    return squad.map((p) => {
      const s = map.get(p.id);
      if (!s) return p;
      return {
        ...p,
        goals: p.goals + s.goals,
        assists: p.assists + s.assists,
        matchesPlayed: p.matchesPlayed + 1,
        motmCount: p.motmCount + (s.isMotm ? 1 : 0),
        yellowCards: p.yellowCards + (s.yellowCard ? 1 : 0),
        redCards: p.redCards + (s.redCard ? 1 : 0),
        totalRatingPoints: Math.round((p.totalRatingPoints + s.rating) * 10) / 10,
      };
    });
  };

  const updatedMatch: Match = {
    ...match,
    played: true,
    homeScore,
    awayScore,
    homePenalties,
    awayPenalties,
    winnerId,
    importanceCoeff: importance,
    homePointsDelta: homeDelta,
    awayPointsDelta: awayDelta,
    motmPlayerName: motmStat?.playerName,
    events,
    playerStats: allMatchStats,
  };

  return {
    updatedMatch,
    homeTeamDelta: homeDelta,
    awayTeamDelta: awayDelta,
    updatedHomePlayers: applyStatsToSquad(homeSquad, homeStats),
    updatedAwayPlayers: applyStatsToSquad(awaySquad, awayStats),
  };
}
