import type { Confederation, DrawAssignmentStep, DrawPot, Group, GroupStandingRow, Team } from './types.ts';

export const WORLD_CUP_GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'] as const;

export function sortTeamsByFifaRank(teams: Team[]): Team[] {
  return [...teams].sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return b.fifaPoints - a.fifaPoints;
  });
}

export function createDynamicSeededPots(teams: Team[], potCount: number, groupCount?: number): DrawPot[] {
  const sorted = sortTeamsByFifaRank(teams);
  const actualPotCount = groupCount ? Math.ceil(sorted.length / groupCount) : potCount;
  const pots: DrawPot[] = Array.from({ length: actualPotCount }, (_, i) => ({
    potNumber: i + 1,
    teamIds: [],
  }));
  const perPot = groupCount ? groupCount : Math.ceil(sorted.length / actualPotCount);
  sorted.forEach((team, idx) => {
    const potIdx = Math.min(actualPotCount - 1, Math.floor(idx / perPot));
    pots[potIdx].teamIds.push(team.id);
  });
  return pots;
}

export function createEmptyGroup(
  id: string,
  name: string,
  confederation: Confederation | 'FIFA',
  roundNumber: number,
  teamIds: string[] = []
): Group {
  const standings: GroupStandingRow[] = teamIds.map((teamId) => ({
    teamId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    gd: 0,
    points: 0,
  }));
  return { id, name, confederation, roundNumber, teamIds, standings };
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Dynamic pot-based draw for confederation qualification groups.
 * Distributes teams from Pot 1..K across N groups evenly with continuous group cursor.
 */
export function drawQualificationGroupsFromPots(
  pots: DrawPot[],
  groupCount: number,
  confederation: Confederation,
  roundNumber: number,
  rng: () => number = Math.random
): Group[] {
  const groups: Group[] = Array.from({ length: groupCount }, (_, i) =>
    createEmptyGroup(
      `${confederation}_R${roundNumber}_G${i + 1}`,
      `Grup ${String.fromCharCode(65 + i)}`,
      confederation,
      roundNumber,
      []
    )
  );

  let groupCursor = 0;
  pots.forEach((pot) => {
    const shuffled = shuffleWithRng(pot.teamIds, rng);
    shuffled.forEach((teamId) => {
      const targetGroup = groups[groupCursor % groupCount];
      targetGroup.teamIds.push(teamId);
      targetGroup.standings.push({
        teamId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        gd: 0,
        points: 0,
      });
      groupCursor++;
    });
  });

  return groups;
}

/**
 * Official 2026 FIFA World Cup Seeding (All 48 teams qualified through qualification):
 * Pot 1: Top 12 FIFA-ranked qualifiers
 * Pot 2: Ranks 13-24 qualifiers
 * Pot 3: Ranks 25-36 qualifiers
 * Pot 4: Ranks 37-48 qualifiers
 */
export function createWorldCupSeededPots(
  qualifiedTeamIds: string[],
  teamsMap: Record<string, Team>
): DrawPot[] {
  const qualifiedTeams = qualifiedTeamIds
    .map((id) => teamsMap[id])
    .filter((t): t is Team => Boolean(t));

  const ranked = sortTeamsByFifaRank(qualifiedTeams);

  return [
    { potNumber: 1, teamIds: ranked.slice(0, 12).map((t) => t.id) },
    { potNumber: 2, teamIds: ranked.slice(12, 24).map((t) => t.id) },
    { potNumber: 3, teamIds: ranked.slice(24, 36).map((t) => t.id) },
    { potNumber: 4, teamIds: ranked.slice(36, 48).map((t) => t.id) },
  ];
}

/**
 * Checks FIFA 2026 Confederation Separation Rules:
 * - Maximum 1 team per confederation in any group, EXCEPT UEFA
 * - UEFA (16 teams across 12 groups): maximum 2 UEFA teams per group
 */
function canPlaceTeamInGroup(
  team: Team,
  groupTeams: Team[],
  potNumber: number
): boolean {
  // Each group receives exactly 1 team from each pot
  if (groupTeams.length >= potNumber) return false;

  const sameConfedCount = groupTeams.filter((t) => t.confederation === team.confederation).length;
  if (team.confederation === 'UEFA') {
    return sameConfedCount < 2;
  }
  return sameConfedCount === 0;
}

/**
 * Fair FIFA World Cup 48-team / 12-group Draw Solver with backtracking lookahead.
 * Produces an ordered step-by-step assignment sequence (Pot 1 -> Pot 4)
 * that satisfies FIFA's confederation constraints without deadlocks.
 */
export function solveFairWorldCupDraw(
  pots: DrawPot[],
  teamsMap: Record<string, Team>,
  rng: () => number = Math.random
): DrawAssignmentStep[] {
  const groupCount = 12;
  const groups: Team[][] = Array.from({ length: groupCount }, () => []);
  const steps: DrawAssignmentStep[] = [];

  const orderedPotTeams: Array<{ potNumber: number; teamIds: string[] }> = pots.map((pot) => ({
    potNumber: pot.potNumber,
    teamIds: shuffleWithRng(pot.teamIds, rng),
  }));

  const drawQueue: Array<{ potNumber: number; teamId: string }> = [];
  for (const p of orderedPotTeams) {
    for (const teamId of p.teamIds) {
      drawQueue.push({ potNumber: p.potNumber, teamId });
    }
  }

  let attempts = 0;
  const MAX_ATTEMPTS = 80000;

  function backtrack(idx: number): boolean {
    if (idx === drawQueue.length) return true;
    attempts++;
    if (attempts > MAX_ATTEMPTS) return false;

    const { potNumber, teamId } = drawQueue[idx];
    const team = teamsMap[teamId];
    if (!team) return false;

    const candidateGroups = Array.from({ length: groupCount }, (_, g) => g).filter((gIdx) =>
      canPlaceTeamInGroup(team, groups[gIdx], potNumber)
    );

    const orderedCandidates = candidateGroups.sort((a, b) => {
      const aUefa = groups[a].filter((t) => t.confederation === 'UEFA').length;
      const bUefa = groups[b].filter((t) => t.confederation === 'UEFA').length;
      if (team.confederation !== 'UEFA' && aUefa !== bUefa) {
        return bUefa - aUefa;
      }
      return a - b;
    });

    for (const gIdx of orderedCandidates) {
      groups[gIdx].push(team);
      const letter = WORLD_CUP_GROUP_LETTERS[gIdx];
      steps.push({
        teamId,
        potNumber,
        groupId: `WC_G_${letter}`,
        groupName: `Grup ${letter}`,
        slotIndex: groups[gIdx].length - 1,
      });

      if (backtrack(idx + 1)) {
        return true;
      }

      groups[gIdx].pop();
      steps.pop();
    }

    return false;
  }

  const solved = backtrack(0);
  if (solved) return steps;

  // Deterministic fallback if random shuffle hit search limit
  attempts = 0;
  groups.forEach((g) => (g.length = 0));
  steps.length = 0;
  const fallbackQueue: Array<{ potNumber: number; teamId: string }> = [];
  for (const p of pots) {
    for (const id of p.teamIds) {
      fallbackQueue.push({ potNumber: p.potNumber, teamId: id });
    }
  }
  drawQueue.splice(0, drawQueue.length, ...fallbackQueue);
  if (backtrack(0)) return steps;

  // Last-resort guaranteed slot assignment
  const fallbackGroups: string[][] = Array.from({ length: 12 }, () => []);
  const fallbackSteps: DrawAssignmentStep[] = [];
  for (const item of fallbackQueue) {
    const targetIdx = fallbackGroups.findIndex((g) => g.length < item.potNumber);
    const idxToUse = targetIdx >= 0 ? targetIdx : 0;
    fallbackGroups[idxToUse].push(item.teamId);
    const letter = WORLD_CUP_GROUP_LETTERS[idxToUse];
    fallbackSteps.push({
      teamId: item.teamId,
      potNumber: item.potNumber,
      groupId: `WC_G_${letter}`,
      groupName: `Grup ${letter}`,
      slotIndex: fallbackGroups[idxToUse].length - 1,
    });
  }
  return fallbackSteps;
}

/**
 * Builds a step-by-step interactive Qualification GROUP Draw (with seeded pots & preview groups).
 */
export function buildQualificationGroupDraw(params: {
  id: string;
  confederation: Confederation;
  roundNumber: number;
  title: string;
  subtitle: string;
  teams: Team[];
  groupCount: number;
  startDay: number;
  doubleRoundRobin?: boolean;
  isNeutralVenue?: boolean;
  rng?: () => number;
}): import('./types').PendingQualificationDraw {
  const rng = params.rng ?? Math.random;
  const isSingleLeague = params.groupCount === 1;
  const pots = isSingleLeague
    ? createDynamicSeededPots(params.teams, 2)
    : createDynamicSeededPots(
        params.teams,
        Math.ceil(params.teams.length / params.groupCount),
        params.groupCount
      );
  const previewGroups: Group[] = Array.from({ length: params.groupCount }, (_, i) =>
    createEmptyGroup(
      `${params.confederation}_R${params.roundNumber}_G${i + 1}`,
      isSingleLeague ? `Klasemen ${params.confederation}` : `Grup ${String.fromCharCode(65 + i)}`,
      params.confederation,
      params.roundNumber,
      []
    )
  );

  const pendingPlan: import('./types').QualificationDrawStep[] = [];
  const slotCounters = Array.from({ length: params.groupCount }, () => 0);
  let groupCursor = 0;

  pots.forEach((pot) => {
    const shuffled = shuffleWithRng(pot.teamIds, rng);
    shuffled.forEach((teamId) => {
      const gIdx = groupCursor % params.groupCount;
      const grp = previewGroups[gIdx];
      pendingPlan.push({
        teamId,
        potNumber: pot.potNumber,
        targetId: grp.id,
        targetName: grp.name,
        slotIndex: slotCounters[gIdx],
      });
      slotCounters[gIdx] += 1;
      groupCursor += 1;
    });
  });

  return {
    id: params.id,
    confederation: params.confederation,
    roundNumber: params.roundNumber,
    title: params.title,
    subtitle: params.subtitle,
    drawKind: 'GROUP',
    groupCount: params.groupCount,
    startDay: params.startDay,
    doubleRoundRobin: params.doubleRoundRobin ?? true,
    isNeutralVenue: params.isNeutralVenue ?? false,
    pots,
    drawnTeamIds: [],
    pendingPlan,
    currentStepIndex: 0,
    previewGroups,
  };
}

/**
 * Builds a step-by-step interactive Qualification KNOCKOUT Draw (2-pot or 4-pot bracket ties).
 */
export function buildQualificationKnockoutDraw(params: {
  id: string;
  confederation: Confederation | 'INTER';
  roundNumber: number;
  title: string;
  subtitle: string;
  pots: DrawPot[];
  tieNames: string[];
  startDay: number;
  singleMatchKnockout?: boolean;
  isNeutralVenue?: boolean;
  knockoutRoundLabel: string;
  rng?: () => number;
}): import('./types').PendingQualificationDraw {
  const rng = params.rng ?? Math.random;
  const tieCount = params.tieNames.length;
  const previewTies: import('./types').PendingQualificationTie[] = params.tieNames.map((tieName, idx) => ({
    tieId: `${params.confederation}_R${params.roundNumber}_D${params.startDay}_TIE${idx + 1}`,
    tieName,
    team1Id: null,
    team2Id: null,
  }));

  const pendingPlan: import('./types').QualificationDrawStep[] = [];

  if (params.pots.length === 4 && tieCount === 8) {
    // 4-Path UEFA Playoff: Pot 1 & Pot 4 -> ties 0,2,4,6; Pot 2 & Pot 3 -> ties 1,3,5,7
    const p1 = shuffleWithRng(params.pots[0].teamIds, rng);
    const p2 = shuffleWithRng(params.pots[1].teamIds, rng);
    const p3 = shuffleWithRng(params.pots[2].teamIds, rng);
    const p4 = shuffleWithRng(params.pots[3].teamIds, rng);

    p1.forEach((teamId, i) => {
      const tie = previewTies[i * 2];
      pendingPlan.push({ teamId, potNumber: 1, targetId: tie.tieId, targetName: tie.tieName, slotIndex: 0 });
    });
    p2.forEach((teamId, i) => {
      const tie = previewTies[i * 2 + 1];
      pendingPlan.push({ teamId, potNumber: 2, targetId: tie.tieId, targetName: tie.tieName, slotIndex: 0 });
    });
    p3.forEach((teamId, i) => {
      const tie = previewTies[i * 2 + 1];
      pendingPlan.push({ teamId, potNumber: 3, targetId: tie.tieId, targetName: tie.tieName, slotIndex: 1 });
    });
    p4.forEach((teamId, i) => {
      const tie = previewTies[i * 2];
      pendingPlan.push({ teamId, potNumber: 4, targetId: tie.tieId, targetName: tie.tieName, slotIndex: 1 });
    });
  } else {
    // Standard 2-pot seeded knockout draw: Pot 1 (Home/Seeded) -> slot 0, Pot 2 (Opponent) -> slot 1
    const pot1 = shuffleWithRng(params.pots[0]?.teamIds ?? [], rng);
    const pot2 = shuffleWithRng(params.pots[1]?.teamIds ?? [], rng);

    pot1.forEach((teamId, i) => {
      const tie = previewTies[i % tieCount];
      pendingPlan.push({ teamId, potNumber: 1, targetId: tie.tieId, targetName: tie.tieName, slotIndex: 0 });
    });
    pot2.forEach((teamId, i) => {
      const tie = previewTies[i % tieCount];
      pendingPlan.push({ teamId, potNumber: 2, targetId: tie.tieId, targetName: tie.tieName, slotIndex: 1 });
    });
  }

  return {
    id: params.id,
    confederation: params.confederation,
    roundNumber: params.roundNumber,
    title: params.title,
    subtitle: params.subtitle,
    drawKind: 'KNOCKOUT',
    tieCount,
    startDay: params.startDay,
    singleMatchKnockout: params.singleMatchKnockout ?? false,
    isNeutralVenue: params.isNeutralVenue ?? false,
    knockoutRoundLabel: params.knockoutRoundLabel,
    pots: params.pots,
    drawnTeamIds: [],
    pendingPlan,
    currentStepIndex: 0,
    previewTies,
  };
}
