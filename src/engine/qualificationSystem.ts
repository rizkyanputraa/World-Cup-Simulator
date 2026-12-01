import {
  allocateQualMatchdayDays,
  getKickoffTime,
  getWeekIndex,
  simDayToIsoDate,
  WORLD_CUP_START_DAY,
} from './calendar.ts';
import {
  buildQualificationGroupDraw,
  buildQualificationKnockoutDraw,
  createDynamicSeededPots,
  createEmptyGroup,
  createWorldCupSeededPots,
  solveFairWorldCupDraw,
  sortTeamsByFifaRank,
  WORLD_CUP_GROUP_LETTERS,
} from './drawEngine.ts';
import { applyDailyRankingUpdate, getFifaImportanceCoefficient } from './fifaFormula.ts';
import { simulateSingleMatch, type SimulationRng } from './matchSimulator.ts';
import { getQualificationRoundRule, resolveMatchVenue } from './qualificationRules.ts';
import { CONFEDERATION_CONFIGS, createInitialTeamsAndPlayers } from './teamsData.ts';
import type {
  Confederation,
  ConfederationState,
  Group,
  GroupStandingRow,
  Match,
  MatchStage,
  NotificationItem,
  PendingQualificationDraw,
  RankingSnapshot,
  Team,
  TournamentState,
} from './types.ts';

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Generates balanced Home & Away round-robin fixtures using the circle method.
 * Returns array of matchdays, where each matchday is an array of [homeTeamId, awayTeamId].
 */
export function generateDoubleRoundRobinSchedule(teamIds: string[]): Array<Array<[string, string]>> {
  const list = [...teamIds];
  if (list.length < 2) return [];
  if (list.length % 2 === 1) {
    list.push('BYE');
  }
  const n = list.length;
  const roundsFirstLeg: Array<Array<[string, string]>> = [];
  const rot = [...list];

  for (let r = 0; r < n - 1; r++) {
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < n / 2; i++) {
      const t1 = rot[i];
      const t2 = rot[n - 1 - i];
      if (t1 !== 'BYE' && t2 !== 'BYE') {
        pairs.push(r % 2 === 0 ? [t1, t2] : [t2, t1]);
      }
    }
    roundsFirstLeg.push(pairs);
    const fixed = rot[0];
    const last = rot.pop()!;
    rot.splice(1, 0, last);
    rot[0] = fixed;
  }

  const roundsSecondLeg = roundsFirstLeg.map((pairs) =>
    pairs.map(([h, a]): [string, string] => [a, h])
  );

  return [...roundsFirstLeg, ...roundsSecondLeg];
}

function generateSingleRoundRobinSchedule(teamIds: string[]): Array<Array<[string, string]>> {
  const dbl = generateDoubleRoundRobinSchedule(teamIds);
  return dbl.slice(0, Math.ceil(dbl.length / 2));
}

function getStageForConfed(conf: Confederation): MatchStage {
  return `QUAL_${conf}` as MatchStage;
}

function scheduleGroupMatches(
  groups: Group[],
  startDay: number,
  stage: MatchStage,
  confederation: Confederation | 'FIFA',
  roundNumber: number,
  roundName: string,
  teams: Record<string, Team>,
  isNeutralVenue = false,
  doubleRoundRobin = true
): Match[] {
  const matches: Match[] = [];

  if (stage === 'WC_GROUP') {
    // Realistic FIFA World Cup 2026 staggered schedule:
    // 3 groups/day (6 matches/day) across 4 days per matchday, 5 days cycle per group
    groups.forEach((group, groupIdx) => {
      const days = generateSingleRoundRobinSchedule(group.teamIds);
      days.forEach((pairs, mdIdx) => {
        const simDay = startDay + mdIdx * 5 + Math.floor(groupIdx / 3);
        pairs.forEach(([homeTeamId, awayTeamId], pairIdx) => {
          const venue = resolveMatchVenue({
            stage,
            confederation,
            isNeutralVenue,
            homeTeamId,
            teams,
            matchIndex: groupIdx * 6 + mdIdx * 2 + pairIdx,
          });
          matches.push({
            id: `${group.id}_D${simDay}_${pairIdx}_${homeTeamId}_${awayTeamId}`,
            simDay,
            matchDate: simDayToIsoDate(simDay),
            kickoffTime: getKickoffTime(pairIdx + groupIdx, 'FIFA'),
            stage,
            confederation,
            roundNumber,
            roundName: `${roundName} · ${group.name} · Pekan ${mdIdx + 1}`,
            groupId: group.id,
            homeTeamId,
            awayTeamId,
            isNeutralVenue,
            venueName: venue.venueName,
            venueCountry: venue.venueCountry,
            played: false,
            homeScore: null,
            awayScore: null,
            winnerId: null,
            importanceCoeff: getFifaImportanceCoefficient(stage),
            homePointsDelta: 0,
            awayPointsDelta: 0,
            events: [],
            playerStats: [],
          });
        });
      });
    });
    return matches;
  }

  // Qualification groups: allocate realistic FIFA Window matchday slots
  const maxMatchdays = Math.max(
    ...groups.map((g) =>
      (doubleRoundRobin
        ? generateDoubleRoundRobinSchedule(g.teamIds)
        : generateSingleRoundRobinSchedule(g.teamIds)
      ).length
    ),
    0
  );
  const slotDays = allocateQualMatchdayDays(startDay, maxMatchdays);
  const staggerSpan = groups.length >= 6 ? 3 : groups.length >= 2 ? 2 : 1;

  groups.forEach((group, groupIdx) => {
    const days = doubleRoundRobin
      ? generateDoubleRoundRobinSchedule(group.teamIds)
      : generateSingleRoundRobinSchedule(group.teamIds);
    days.forEach((pairs, mdIdx) => {
      const baseSlot = slotDays[mdIdx] ?? startDay + mdIdx * 5;
      pairs.forEach(([homeTeamId, awayTeamId], pairIdx) => {
        // For single-league CONMEBOL (1 group, 5 pairs/week), stagger pairs across 2 days!
        const dayOffset =
          groups.length === 1 && pairs.length >= 4
            ? pairIdx % 2
            : groupIdx % staggerSpan;
        const simDay = baseSlot + dayOffset;
        const venue = resolveMatchVenue({
          stage,
          confederation,
          isNeutralVenue,
          homeTeamId,
          teams,
          matchIndex: groupIdx * 6 + mdIdx * 2 + pairIdx,
        });
        matches.push({
          id: `${group.id}_D${simDay}_${pairIdx}_${homeTeamId}_${awayTeamId}`,
          simDay,
          matchDate: simDayToIsoDate(simDay),
          kickoffTime: getKickoffTime(pairIdx + groupIdx, confederation),
          stage,
          confederation,
          roundNumber,
          roundName: `${roundName} · ${group.name} · Pekan ${mdIdx + 1}`,
          groupId: group.id,
          homeTeamId,
          awayTeamId,
          isNeutralVenue,
          venueName: venue.venueName,
          venueCountry: venue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: getFifaImportanceCoefficient(stage),
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        });
      });
    });
  });
  return matches;
}

function scheduleTwoLeggedTies(
  pairs: Array<[string, string]>,
  startDay: number,
  stage: MatchStage,
  confederation: Confederation | 'INTER',
  roundNumber: number,
  roundName: string,
  teams: Record<string, Team>
): Match[] {
  const matches: Match[] = [];
  const [leg1Base, leg2Base] = allocateQualMatchdayDays(startDay, 2);
  const stagger = pairs.length >= 4 ? 2 : 1;

  pairs.forEach(([t1, t2], idx) => {
    const tieId = `${confederation}_R${roundNumber}_D${leg1Base}_TIE${idx + 1}`;
    const d1 = leg1Base + (idx % stagger);
    const d2 = leg2Base + (idx % stagger);
    const leg1Venue = resolveMatchVenue({
      stage,
      confederation,
      isNeutralVenue: false,
      homeTeamId: t1,
      teams,
      matchIndex: idx * 2,
    });
    const leg2Venue = resolveMatchVenue({
      stage,
      confederation,
      isNeutralVenue: false,
      homeTeamId: t2,
      teams,
      matchIndex: idx * 2 + 1,
    });
    matches.push({
      id: `${tieId}_L1`,
      simDay: d1,
      matchDate: simDayToIsoDate(d1),
      kickoffTime: getKickoffTime(idx, confederation),
      stage,
      confederation,
      roundNumber,
      roundName: `${roundName} · Leg 1`,
      tieId,
      leg: 1,
      homeTeamId: t1,
      awayTeamId: t2,
      isNeutralVenue: false,
      venueName: leg1Venue.venueName,
      venueCountry: leg1Venue.venueCountry,
      played: false,
      homeScore: null,
      awayScore: null,
      winnerId: null,
      importanceCoeff: getFifaImportanceCoefficient(stage),
      homePointsDelta: 0,
      awayPointsDelta: 0,
      events: [],
      playerStats: [],
    });
    matches.push({
      id: `${tieId}_L2`,
      simDay: d2,
      matchDate: simDayToIsoDate(d2),
      kickoffTime: getKickoffTime(idx + 1, confederation),
      stage,
      confederation,
      roundNumber,
      roundName: `${roundName} · Leg 2`,
      tieId,
      leg: 2,
      homeTeamId: t2,
      awayTeamId: t1,
      isNeutralVenue: false,
      venueName: leg2Venue.venueName,
      venueCountry: leg2Venue.venueCountry,
      played: false,
      homeScore: null,
      awayScore: null,
      winnerId: null,
      importanceCoeff: getFifaImportanceCoefficient(stage),
      homePointsDelta: 0,
      awayPointsDelta: 0,
      events: [],
      playerStats: [],
    });
  });
  return matches;
}

export function sortStandings(rows: GroupStandingRow[], teamsMap: Record<string, Team>): GroupStandingRow[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    const ta = teamsMap[a.teamId];
    const tb = teamsMap[b.teamId];
    return (tb?.fifaPoints ?? 0) - (ta?.fifaPoints ?? 0);
  });
}

function updateGroupStandingsFromMatch(groups: Group[], match: Match, teamsMap: Record<string, Team>): void {
  if (!match.groupId || !match.played || match.homeScore == null || match.awayScore == null) return;
  const group = groups.find((g) => g.id === match.groupId);
  if (!group) return;

  const hRow = group.standings.find((s) => s.teamId === match.homeTeamId);
  const aRow = group.standings.find((s) => s.teamId === match.awayTeamId);
  if (!hRow || !aRow) return;

  hRow.played += 1;
  aRow.played += 1;
  hRow.gf += match.homeScore;
  hRow.ga += match.awayScore;
  hRow.gd = hRow.gf - hRow.ga;
  aRow.gf += match.awayScore;
  aRow.ga += match.homeScore;
  aRow.gd = aRow.gf - aRow.ga;

  if (match.homeScore > match.awayScore) {
    hRow.won += 1;
    hRow.points += 3;
    aRow.lost += 1;
  } else if (match.awayScore > match.homeScore) {
    aRow.won += 1;
    aRow.points += 3;
    hRow.lost += 1;
  } else {
    hRow.drawn += 1;
    aRow.drawn += 1;
    hRow.points += 1;
    aRow.points += 1;
  }

  group.standings = sortStandings(group.standings, teamsMap);
}

/**
 * Resolves winners of 2-legged Home & Away ties using aggregate score (with penalties on leg 2 if aggregate tied).
 */
function resolveTwoLeggedTieWinner(leg1: Match, leg2: Match, rng: () => number = Math.random): {
  winnerId: string;
  loserId: string;
  tieNote: string;
} {
  const t1 = leg1.homeTeamId;
  const t2 = leg1.awayTeamId;
  const t1Goals = (leg1.homeScore ?? 0) + (leg2.awayScore ?? 0);
  const t2Goals = (leg1.awayScore ?? 0) + (leg2.homeScore ?? 0);

  if (t1Goals > t2Goals) return { winnerId: t1, loserId: t2, tieNote: `Agregat ${t1Goals}-${t2Goals}` };
  if (t2Goals > t1Goals) return { winnerId: t2, loserId: t1, tieNote: `Agregat ${t2Goals}-${t1Goals}` };

  // Away goals tiebreaker or penalties
  const t1Away = leg2.awayScore ?? 0;
  const t2Away = leg1.awayScore ?? 0;
  if (t1Away !== t2Away) {
    return t1Away > t2Away
      ? { winnerId: t1, loserId: t2, tieNote: `Agregat ${t1Goals}-${t2Goals} (Gol Tandang)` }
      : { winnerId: t2, loserId: t1, tieNote: `Agregat ${t2Goals}-${t1Goals} (Gol Tandang)` };
  }

  if (
    leg2.homePenalties != null &&
    leg2.awayPenalties != null &&
    leg2.homePenalties !== leg2.awayPenalties
  ) {
    const leg2Winner = leg2.homePenalties > leg2.awayPenalties ? leg2.homeTeamId : leg2.awayTeamId;
    const leg2Loser = leg2Winner === t1 ? t2 : t1;
    const wPen = leg2Winner === leg2.homeTeamId ? leg2.homePenalties : leg2.awayPenalties;
    const lPen = leg2Winner === leg2.homeTeamId ? leg2.awayPenalties : leg2.homePenalties;
    return {
      winnerId: leg2Winner,
      loserId: leg2Loser,
      tieNote: `Adu Penalti ${wPen}-${lPen} (Agregat ${t1Goals}-${t2Goals})`,
    };
  }

  const winT1 = rng() < 0.5;
  return winT1
    ? { winnerId: t1, loserId: t2, tieNote: `Adu Penalti setelah agregat ${t1Goals}-${t2Goals}` }
    : { winnerId: t2, loserId: t1, tieNote: `Adu Penalti setelah agregat ${t2Goals}-${t1Goals}` };
}

/**
 * Initializes the FIFA World Cup 2026 Qualification & Tournament state on Day 1.
 * No qualification groups or schedules are revealed before their official draw is executed.
 */
export function createInitialTournamentState(rng: () => number = Math.random): {
  state: TournamentState;
  initialSnapshots: RankingSnapshot[];
} {
  const { teams, players } = createInitialTeamsAndPlayers();
  // All 210 countries participate in qualification (no World Cup host exemptions)
  const byConf = (c: Confederation) =>
    sortTeamsByFifaRank(Object.values(teams).filter((t) => t.confederation === c));

  const conmebolTeams = byConf('CONMEBOL');
  const uefaTeams = byConf('UEFA');
  const cafTeams = byConf('CAF');
  const afcTeams = byConf('AFC');
  const concacafTeams = byConf('CONCACAF');
  const ofcTeams = byConf('OFC');

  const conmebolDraw = buildQualificationGroupDraw({
    id: 'QDRAW_CONMEBOL_R1',
    confederation: 'CONMEBOL',
    roundNumber: 1,
    title: 'Undian Jadwal Liga CONMEBOL',
    subtitle: '10 Negara Amerika Selatan diundi ke posisi jadwal 18 pekan kandang-tandang',
    teams: conmebolTeams,
    groupCount: 1,
    startDay: 1,
    doubleRoundRobin: true,
    rng,
  });

  const uefaDraw = buildQualificationGroupDraw({
    id: 'QDRAW_UEFA_R1',
    confederation: 'UEFA',
    roundNumber: 1,
    title: 'Undian Grup UEFA Putaran 1',
    subtitle: '54 Negara UEFA diundi dari 5 pot unggulan ke dalam 12 Grup Kandang-Tandang',
    teams: uefaTeams,
    groupCount: 12,
    startDay: 1,
    doubleRoundRobin: true,
    rng,
  });

  const cafDraw = buildQualificationGroupDraw({
    id: 'QDRAW_CAF_R1',
    confederation: 'CAF',
    roundNumber: 1,
    title: 'Undian Grup CAF Putaran 1',
    subtitle: '54 Negara Afrika diundi dari 6 pot unggulan ke dalam 9 Grup x 6 Tim',
    teams: cafTeams,
    groupCount: 9,
    startDay: 1,
    doubleRoundRobin: true,
    rng,
  });

  const afcBottom20 = afcTeams.slice(26);
  const afcPots = [
    { potNumber: 1, teamIds: afcBottom20.slice(0, 10).map((t) => t.id) },
    { potNumber: 2, teamIds: afcBottom20.slice(10, 20).map((t) => t.id) },
  ];
  const afcDraw = buildQualificationKnockoutDraw({
    id: 'QDRAW_AFC_R1',
    confederation: 'AFC',
    roundNumber: 1,
    title: 'Undian Gugur AFC Putaran 1',
    subtitle: '20 Negara Peringkat 27-46 AFC diundi menjadi 10 Pasang Play-off Kandang-Tandang',
    pots: afcPots,
    tieNames: Array.from({ length: 10 }, (_, i) => `Play-off AFC Putaran 1 · Laga ${i + 1}`),
    startDay: 1,
    knockoutRoundLabel: 'Kualifikasi AFC Putaran 1',
    rng,
  });

  const concBottom10 = concacafTeams.slice(25);
  const concPots = [
    { potNumber: 1, teamIds: concBottom10.slice(0, 5).map((t) => t.id) },
    { potNumber: 2, teamIds: concBottom10.slice(5, 10).map((t) => t.id) },
  ];
  const concacafDraw = buildQualificationKnockoutDraw({
    id: 'QDRAW_CONCACAF_R1',
    confederation: 'CONCACAF',
    roundNumber: 1,
    title: 'Undian Gugur CONCACAF Putaran 1',
    subtitle: '10 Negara CONCACAF diundi menjadi 5 Pasang Play-off Kandang-Tandang',
    pots: concPots,
    tieNames: Array.from({ length: 5 }, (_, i) => `Play-off CONCACAF Putaran 1 · Laga ${i + 1}`),
    startDay: 1,
    knockoutRoundLabel: 'Kualifikasi CONCACAF Putaran 1',
    rng,
  });

  const ofcBottom4 = ofcTeams.slice(7);
  const ofcPots = [
    { potNumber: 1, teamIds: ofcBottom4.slice(0, 2).map((t) => t.id) },
    { potNumber: 2, teamIds: ofcBottom4.slice(2, 4).map((t) => t.id) },
  ];
  const ofcDraw = buildQualificationKnockoutDraw({
    id: 'QDRAW_OFC_R1',
    confederation: 'OFC',
    roundNumber: 1,
    title: 'Undian Gugur OFC Putaran 1',
    subtitle: '4 Negara OFC diundi ke 2 Laga Semifinal Putaran 1',
    pots: ofcPots,
    tieNames: ['Kualifikasi OFC Putaran 1 · Semifinal 1', 'Kualifikasi OFC Putaran 1 · Semifinal 2'],
    startDay: 1,
    singleMatchKnockout: true,
    isNeutralVenue: true,
    knockoutRoundLabel: 'Kualifikasi OFC Putaran 1',
    rng,
  });

  const confederations: Record<Confederation, ConfederationState> = {
    CONMEBOL: {
      confederation: 'CONMEBOL',
      currentRound: 1,
      totalRounds: CONFEDERATION_CONFIGS.CONMEBOL.totalRounds,
      completed: false,
      groups: [],
      pots: conmebolDraw.pots,
      directQualifiedIds: [],
      playoffQualifiedIds: [],
      roundDescription: 'Putaran 1: Menunggu Pengundian Jadwal Liga (10 Tim)',
      roundHistory: {},
    },
    UEFA: {
      confederation: 'UEFA',
      currentRound: 1,
      totalRounds: CONFEDERATION_CONFIGS.UEFA.totalRounds,
      completed: false,
      groups: [],
      pots: uefaDraw.pots,
      directQualifiedIds: [],
      playoffQualifiedIds: [],
      roundDescription: 'Putaran 1: Menunggu Pengundian 12 Grup (54 Tim)',
      roundHistory: {},
    },
    CAF: {
      confederation: 'CAF',
      currentRound: 1,
      totalRounds: CONFEDERATION_CONFIGS.CAF.totalRounds,
      completed: false,
      groups: [],
      pots: cafDraw.pots,
      directQualifiedIds: [],
      playoffQualifiedIds: [],
      roundDescription: 'Putaran 1: Menunggu Pengundian 9 Grup x 6 Tim',
      roundHistory: {},
    },
    AFC: {
      confederation: 'AFC',
      currentRound: 1,
      totalRounds: CONFEDERATION_CONFIGS.AFC.totalRounds,
      completed: false,
      groups: [],
      pots: afcPots,
      directQualifiedIds: [],
      playoffQualifiedIds: [],
      roundDescription: 'Putaran 1: Menunggu Undian Gugur 10 Pasang (20 Tim)',
      roundHistory: {},
    },
    CONCACAF: {
      confederation: 'CONCACAF',
      currentRound: 1,
      totalRounds: CONFEDERATION_CONFIGS.CONCACAF.totalRounds,
      completed: false,
      groups: [],
      pots: concPots,
      directQualifiedIds: [],
      playoffQualifiedIds: [],
      roundDescription: 'Putaran 1: Menunggu Undian Gugur 5 Pasang (10 Tim)',
      roundHistory: {},
    },
    OFC: {
      confederation: 'OFC',
      currentRound: 1,
      totalRounds: CONFEDERATION_CONFIGS.OFC.totalRounds,
      completed: false,
      groups: [],
      pots: ofcPots,
      directQualifiedIds: [],
      playoffQualifiedIds: [],
      roundDescription: 'Putaran 1: Menunggu Undian Mini-Turnamen 4 Tim',
      roundHistory: {},
    },
  };

  const initialSnapshots: RankingSnapshot[] = Object.values(teams).map((t) => ({
    simDay: 0,
    teamId: t.id,
    rank: t.rank,
    fifaPoints: t.fifaPoints,
    delta: 0,
  }));

  const state: TournamentState = {
    currentDay: 1,
    hasStarted: false,
    dayMatchesCompleted: true,
    phase: 'QUALIFICATION',
    teams,
    players,
    confederations,
    interPlayoff: {
      active: false,
      completed: false,
      teamIds: [],
      qualifiedIds: [],
      stageName: 'Menunggu Hasil Konfederasi',
    },
    matches: [],
    pendingQualDraws: [afcDraw, cafDraw, concacafDraw, conmebolDraw, ofcDraw, uefaDraw],
    worldCupGroups: [],
    worldCupDraw: null,
    championTeamId: null,
    runnerUpTeamId: null,
    thirdPlaceTeamId: null,
  };

  return { state, initialSnapshots };
}

function cloneStateForMutation(prevState: TournamentState): TournamentState {
  return {
    currentDay: prevState.currentDay,
    hasStarted: prevState.hasStarted,
    dayMatchesCompleted: prevState.dayMatchesCompleted,
    phase: prevState.phase,
    teams: structuredClone(prevState.teams),
    players: { ...prevState.players },
    confederations: structuredClone(prevState.confederations),
    interPlayoff: structuredClone(prevState.interPlayoff),
    matches: [...prevState.matches],
    pendingQualDraws: structuredClone(prevState.pendingQualDraws),
    worldCupGroups: structuredClone(prevState.worldCupGroups),
    worldCupDraw: prevState.worldCupDraw ? structuredClone(prevState.worldCupDraw) : null,
    championTeamId: prevState.championTeamId,
    runnerUpTeamId: prevState.runnerUpTeamId,
    thirdPlaceTeamId: prevState.thirdPlaceTeamId,
  };
}

/**
 * Simulates all unplayed matches scheduled for `currentDay` (or a specific matchId).
 * IMPORTANT: Official FIFA ranking points are NOT modified here — only `pendingPointsDelta` accumulates!
 */
export function simulateMatchesForCurrentDay(
  prevState: TournamentState,
  options?: { matchId?: string; rng?: SimulationRng; mutateInPlace?: boolean }
): {
  nextState: TournamentState;
  simulatedMatches: Match[];
  newNotifications: NotificationItem[];
} {
  const state: TournamentState = options?.mutateInPlace ? prevState : cloneStateForMutation(prevState);
  state.hasStarted = true;
  const rngNext = options?.rng?.next ?? Math.random;

  const targetIndices: number[] = [];
  for (let i = 0; i < state.matches.length; i++) {
    const m = state.matches[i];
    if (!m.played && m.simDay === state.currentDay && (!options?.matchId || m.id === options.matchId)) {
      targetIndices.push(i);
    }
  }

  const simulatedMatches: Match[] = [];
  const newNotifications: NotificationItem[] = [];

  for (const idx of targetIndices) {
    const match = state.matches[idx];
    const homeTeam = state.teams[match.homeTeamId];
    const awayTeam = state.teams[match.awayTeamId];
    if (!homeTeam || !awayTeam) continue;

    const homeSquad = state.players[homeTeam.id] ?? [];
    const awaySquad = state.players[awayTeam.id] ?? [];

    // Check if this is leg 2 of a 2-legged tie where aggregate could tie (force winner via ET/penalties if aggregate & away goals tied)
    let forceKnockoutWinner = false;
    let previousLegMatch: Match | undefined;
    if (match.stage === 'QUAL_OFC' && match.roundNumber === 1) {
      forceKnockoutWinner = true;
    } else if (match.leg === 2 && match.tieId) {
      previousLegMatch = state.matches.find(
        (m) => m.tieId === match.tieId && m.leg === 1 && m.played
      );
    }

    const outcome = simulateSingleMatch(match, homeTeam, awayTeam, homeSquad, awaySquad, {
      forceKnockoutWinner,
      previousLegMatch,
      rng: options?.rng,
    });

    state.matches[idx] = outcome.updatedMatch;
    simulatedMatches.push(outcome.updatedMatch);

    // Accumulate pending FIFA ranking delta (locked until day changes!)
    homeTeam.pendingPointsDelta = Math.round((homeTeam.pendingPointsDelta + outcome.homeTeamDelta) * 100) / 100;
    awayTeam.pendingPointsDelta = Math.round((awayTeam.pendingPointsDelta + outcome.awayTeamDelta) * 100) / 100;

    // Update W/D/L and Goals stats
    const hs = outcome.updatedMatch.homeScore ?? 0;
    const as = outcome.updatedMatch.awayScore ?? 0;
    homeTeam.goalsFor += hs;
    homeTeam.goalsAgainst += as;
    awayTeam.goalsFor += as;
    awayTeam.goalsAgainst += hs;
    if (hs > as) {
      homeTeam.wins += 1;
      awayTeam.losses += 1;
    } else if (as > hs) {
      awayTeam.wins += 1;
      homeTeam.losses += 1;
    } else {
      homeTeam.draws += 1;
      awayTeam.draws += 1;
    }

    state.players[homeTeam.id] = outcome.updatedHomePlayers;
    state.players[awayTeam.id] = outcome.updatedAwayPlayers;

    // Update group standings if group match
    if (outcome.updatedMatch.groupId) {
      if (outcome.updatedMatch.stage === 'WC_GROUP') {
        updateGroupStandingsFromMatch(state.worldCupGroups, outcome.updatedMatch, state.teams);
      } else if (outcome.updatedMatch.confederation && outcome.updatedMatch.confederation !== 'INTER' && outcome.updatedMatch.confederation !== 'FIFA') {
        const confState = state.confederations[outcome.updatedMatch.confederation];
        updateGroupStandingsFromMatch(confState.groups, outcome.updatedMatch, state.teams);
      }
    }

    // Check OFC Round 1 Final creation immediately if both SF1 and SF2 finished
    if (
      (match.confederation === 'OFC' && match.roundNumber === 1 && match.id !== 'OFC_R1_FINAL')
    ) {
      const ofcR1Sfs = state.matches.filter(
        (m) => m.confederation === 'OFC' && m.roundNumber === 1 && m.id !== 'OFC_R1_FINAL'
      );
      const finalExists = state.matches.some((m) => m.id === 'OFC_R1_FINAL');
      if (ofcR1Sfs.length === 2 && ofcR1Sfs.every((m) => m.played && m.winnerId) && !finalExists) {
        const finalDay = allocateQualMatchdayDays(state.currentDay + 4, 1)[0];
        const ofcFinalVenue = resolveMatchVenue({
          stage: 'QUAL_OFC',
          confederation: 'OFC',
          isNeutralVenue: true,
          homeTeamId: ofcR1Sfs[0].winnerId!,
          teams: state.teams,
          matchIndex: 1,
        });
        state.matches.push({
          id: 'OFC_R1_FINAL',
          simDay: finalDay,
          matchDate: simDayToIsoDate(finalDay),
          kickoffTime: getKickoffTime(0, 'OFC'),
          stage: 'QUAL_OFC',
          confederation: 'OFC',
          roundNumber: 1,
          roundName: 'Kualifikasi OFC Putaran 1 · Final',
          tieId: 'OFC_R1_FINAL',
          homeTeamId: ofcR1Sfs[0].winnerId!,
          awayTeamId: ofcR1Sfs[1].winnerId!,
          isNeutralVenue: true,
          venueName: ofcFinalVenue.venueName,
          venueCountry: ofcFinalVenue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 25,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        });
      }
    }

    // Winner notification
    const penText =
      outcome.updatedMatch.homePenalties != null
        ? ` (Pen ${outcome.updatedMatch.homePenalties}-${outcome.updatedMatch.awayPenalties})`
        : '';
    const winnerTeam = outcome.updatedMatch.winnerId ? state.teams[outcome.updatedMatch.winnerId] : null;
    const title = winnerTeam
      ? `Pemenang: ${winnerTeam.flag} ${winnerTeam.name}`
      : `Hasil Seri: ${homeTeam.flag} ${homeTeam.name} vs ${awayTeam.flag} ${awayTeam.name}`;
    const message = `${homeTeam.name} ${hs} - ${as} ${awayTeam.name}${penText} (${outcome.updatedMatch.roundName}). Poin FIFA tertunda: ${homeTeam.id} ${outcome.homeTeamDelta >= 0 ? '+' : ''}${outcome.homeTeamDelta.toFixed(2)}, ${awayTeam.id} ${outcome.awayTeamDelta >= 0 ? '+' : ''}${outcome.awayTeamDelta.toFixed(2)}.`;

    // Limit notification flood on busy days while always notifying high-profile, Indonesia, World Cup, or top winners
    const isHighlight =
      homeTeam.id === 'IDN' ||
      awayTeam.id === 'IDN' ||
      homeTeam.rank <= 20 ||
      awayTeam.rank <= 20 ||
      outcome.updatedMatch.stage.startsWith('WC_') ||
      outcome.updatedMatch.stage === 'INTER_PLAYOFF' ||
      simulatedMatches.length <= 6;

    if (isHighlight) {
      newNotifications.push({
        id: makeId('NOTIF'),
        simDay: state.currentDay,
        title,
        message,
        category: outcome.updatedMatch.stage === 'WC_FINAL' ? 'CHAMPION' : 'MATCH_WIN',
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
  }

  // If multiple matches simulated in a batch, ensure a summary winner alert exists
  if (simulatedMatches.length > 6) {
    const winsCount = simulatedMatches.filter((m) => m.winnerId !== null).length;
    newNotifications.unshift({
      id: makeId('NOTIF_SUM'),
      simDay: state.currentDay,
      title: `Hari ke-${state.currentDay}: ${simulatedMatches.length} Laga Selesai`,
      message: `${winsCount} pemenang ditentukan & ${simulatedMatches.length - winsCount} hasil seri tercatat ke basis data. Poin FIFA tertunda akan diperbarui saat pergantian minggu.`,
      category: 'MATCH_WIN',
      createdAt: new Date().toISOString(),
      read: false,
    });
  }

  const remainingToday = state.matches.some((m) => m.simDay === state.currentDay && !m.played);
  state.dayMatchesCompleted = !remainingToday;

  // Check if World Cup Final just finished
  const wcFinal = simulatedMatches.find((m) => m.stage === 'WC_FINAL');
  const wcThird = simulatedMatches.find((m) => m.stage === 'WC_THIRD');
  if (wcThird?.played && wcThird.winnerId) {
    state.thirdPlaceTeamId = wcThird.winnerId;
  }
  if (wcFinal?.played && wcFinal.winnerId) {
    state.championTeamId = wcFinal.winnerId;
    state.runnerUpTeamId =
      wcFinal.winnerId === wcFinal.homeTeamId ? wcFinal.awayTeamId : wcFinal.homeTeamId;
    state.phase = 'COMPLETED';
    const champ = state.teams[wcFinal.winnerId];
    newNotifications.unshift({
      id: makeId('NOTIF_CHAMP'),
      simDay: state.currentDay,
      title: `JUARA PIALA DUNIA 2026: ${champ.flag} ${champ.name}!`,
      message: `${champ.name} menjuarai Piala Dunia FIFA 2026 setelah mengalahkan ${state.teams[state.runnerUpTeamId]?.name} di partai Final!`,
      category: 'CHAMPION',
      createdAt: new Date().toISOString(),
      read: false,
    });
  }

  // Suppress unused warning
  void rngNext;

  return { nextState: state, simulatedMatches, newNotifications };
}

function queueDrawIfMissing(
  state: TournamentState,
  draw: PendingQualificationDraw,
  notifications: NotificationItem[],
  simDay: number
): void {
  if (state.pendingQualDraws.some((d) => d.id === draw.id)) return;
  state.pendingQualDraws.push(draw);
  notifications.push({
    id: makeId('NOTIF_QDRAW'),
    simDay,
    title: `Undian Siap: ${draw.title}`,
    message: `${draw.subtitle}. Buka menu Pengundian untuk menarik bola pot secara visual.`,
    category: 'DRAW',
    createdAt: new Date().toISOString(),
    read: false,
  });
}

function advanceConfederationRoundIfReady(
  state: TournamentState,
  conf: Confederation,
  nextDay: number,
  notifications: NotificationItem[],
  rng: () => number = Math.random
): void {
  const cs = state.confederations[conf];
  if (cs.completed) return;

  // If this confederation already has a pending draw waiting to be executed, don't advance yet
  if (state.pendingQualDraws.some((d) => d.confederation === conf)) {
    return;
  }

  const roundMatches = state.matches.filter(
    (m) => m.confederation === conf && m.roundNumber === cs.currentRound
  );
  if (roundMatches.length === 0 || roundMatches.some((m) => !m.played)) {
    return;
  }

  if (!cs.roundHistory) cs.roundHistory = {};

  const saveRoundArchive = (
    roundNum: number,
    payload: {
      advancedTeamIds: string[];
      worldCupQualifiedIds: string[];
      playoffQualifiedIds: string[];
      summaryNote: string;
    }
  ) => {
    const ruleInfo = getQualificationRoundRule(conf, roundNum);
    cs.roundHistory![roundNum] = {
      roundNumber: roundNum,
      roundName: ruleInfo.title,
      ruleText: ruleInfo.ruleText,
      completed: true,
      groups: structuredClone(cs.groups),
      advancedTeamIds: Array.from(new Set(payload.advancedTeamIds)),
      worldCupQualifiedIds: Array.from(new Set(payload.worldCupQualifiedIds)),
      playoffQualifiedIds: Array.from(new Set(payload.playoffQualifiedIds)),
      summaryNote: payload.summaryNote,
    };
  };

  const markQualified = (teamId: string, note: string) => {
    const t = state.teams[teamId];
    if (t) {
      t.qualifiedForWorldCup = true;
      t.qualificationNote = note;
    }
    if (!cs.directQualifiedIds.includes(teamId)) {
      cs.directQualifiedIds.push(teamId);
    }
  };

  const nextWindowDay = allocateQualMatchdayDays(nextDay + 3, 1)[0];

  if (conf === 'CONMEBOL') {
    const standings = sortStandings(cs.groups[0].standings, state.teams);
    const directIds = standings.slice(0, 6).map((r) => r.teamId);
    const playoffId = standings[6].teamId;
    directIds.forEach((id) => markQualified(id, 'Lolos Langsung CONMEBOL'));
    cs.playoffQualifiedIds = [playoffId];
    cs.completed = true;
    cs.roundDescription = 'Selesai: 6 Lolos Langsung + 1 ke Play-off Antarkonfederasi';
    saveRoundArchive(1, {
      advancedTeamIds: [...directIds, playoffId],
      worldCupQualifiedIds: directIds,
      playoffQualifiedIds: [playoffId],
      summaryNote: 'Peringkat 1–6 Lolos Piala Dunia 2026 · Peringkat 7 ke Play-off Antarkonfederasi',
    });
  } else if (conf === 'CAF') {
    if (cs.currentRound === 1) {
      const runnersUp: GroupStandingRow[] = [];
      const directR1: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        markQualified(sorted[0].teamId, `Juara ${g.name} CAF`);
        directR1.push(sorted[0].teamId);
        runnersUp.push(sorted[1]);
      });
      const top4Runners = sortStandings(runnersUp, state.teams).slice(0, 4).map((r) => r.teamId);
      saveRoundArchive(1, {
        advancedTeamIds: [...directR1, ...top4Runners],
        worldCupQualifiedIds: directR1,
        playoffQualifiedIds: [],
        summaryNote: '9 Juara Grup Lolos Piala Dunia · 4 Runner-up Terbaik melaju ke Putaran 2 Play-off CAF',
      });
      const pots = createDynamicSeededPots(
        top4Runners.map((id) => state.teams[id]),
        2
      );
      cs.currentRound = 2;
      cs.pots = pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 2: Menunggu Undian Play-off 4 Runner-up Terbaik CAF';

      queueDrawIfMissing(
        state,
        buildQualificationKnockoutDraw({
          id: 'QDRAW_CAF_R2',
          confederation: 'CAF',
          roundNumber: 2,
          title: 'Undian Gugur CAF Putaran 2',
          subtitle: 'Play-off 4 Runner-up Terbaik (2 Semifinal Kandang-Tandang)',
          pots,
          tieNames: ['Semifinal Play-off CAF 1', 'Semifinal Play-off CAF 2'],
          startDay: nextWindowDay,
          knockoutRoundLabel: 'Play-off CAF Semifinal',
          rng,
        }),
        notifications,
        nextDay - 1
      );
    } else if (cs.currentRound === 2) {
      const finals = roundMatches.filter((m) => m.roundName.includes('Final Play-off CAF'));
      if (finals.length === 0) {
        const tieIds = Array.from(new Set(roundMatches.map((m) => m.tieId!)));
        const winners = tieIds.map((tid) => {
          const l1 = roundMatches.find((m) => m.tieId === tid && m.leg === 1)!;
          const l2 = roundMatches.find((m) => m.tieId === tid && m.leg === 2)!;
          return resolveTwoLeggedTieWinner(l1, l2, rng).winnerId;
        });
        state.matches.push(
          ...scheduleTwoLeggedTies(
            [[winners[0], winners[1]]],
            nextWindowDay,
            'QUAL_CAF',
            'CAF',
            2,
            'Final Play-off CAF',
            state.teams
          )
        );
      } else {
        const l1 = finals.find((m) => m.leg === 1)!;
        const l2 = finals.find((m) => m.leg === 2)!;
        const { winnerId } = resolveTwoLeggedTieWinner(l1, l2, rng);
        cs.playoffQualifiedIds = [winnerId];
        cs.completed = true;
        cs.roundDescription = 'Selesai: 9 Lolos Langsung + 1 ke Play-off Antarkonfederasi';
        saveRoundArchive(2, {
          advancedTeamIds: [winnerId],
          worldCupQualifiedIds: [],
          playoffQualifiedIds: [winnerId],
          summaryNote: '1 Pemenang Final Play-off CAF lolos ke Play-off Antarkonfederasi',
        });
      }
    }
  } else if (conf === 'UEFA') {
    if (cs.currentRound === 1) {
      const runnersUp: string[] = [];
      const directR1: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        markQualified(sorted[0].teamId, `Juara ${g.name} UEFA`);
        directR1.push(sorted[0].teamId);
        runnersUp.push(sorted[1].teamId);
      });
      const remainingUefa = sortTeamsByFifaRank(
        Object.values(state.teams).filter(
          (t) => t.confederation === 'UEFA' && !cs.directQualifiedIds.includes(t.id) && !runnersUp.includes(t.id)
        )
      ).slice(0, 4);
      const playoff16 = [...runnersUp, ...remainingUefa.map((t) => t.id)];
      saveRoundArchive(1, {
        advancedTeamIds: [...directR1, ...playoff16],
        worldCupQualifiedIds: directR1,
        playoffQualifiedIds: [],
        summaryNote: '12 Juara Grup Lolos Piala Dunia · 16 Tim (12 Runner-up + 4 FIFA Rank) ke Putaran 2 Play-off UEFA',
      });
      const pots = createDynamicSeededPots(
        playoff16.map((id) => state.teams[id]),
        4
      );
      cs.currentRound = 2;
      cs.pots = pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 2: Menunggu Undian Play-off UEFA (16 Tim · 4 Jalur)';

      queueDrawIfMissing(
        state,
        buildQualificationKnockoutDraw({
          id: 'QDRAW_UEFA_R2',
          confederation: 'UEFA',
          roundNumber: 2,
          title: 'Undian Play-off UEFA Putaran 2',
          subtitle: '16 Tim diundi ke dalam 4 Jalur Gugur (8 Semifinal Kandang-Tandang)',
          pots,
          tieNames: [
            'Jalur A · Semifinal 1',
            'Jalur A · Semifinal 2',
            'Jalur B · Semifinal 1',
            'Jalur B · Semifinal 2',
            'Jalur C · Semifinal 1',
            'Jalur C · Semifinal 2',
            'Jalur D · Semifinal 1',
            'Jalur D · Semifinal 2',
          ],
          startDay: nextWindowDay,
          knockoutRoundLabel: 'Play-off UEFA Semifinal',
          rng,
        }),
        notifications,
        nextDay - 1
      );
    } else if (cs.currentRound === 2) {
      const finals = roundMatches.filter((m) => m.roundName.includes('Play-off UEFA Final'));
      if (finals.length === 0) {
        const tieIds = Array.from(new Set(roundMatches.map((m) => m.tieId!)));
        const sfWinners = tieIds.map((tid) => {
          const l1 = roundMatches.find((m) => m.tieId === tid && m.leg === 1)!;
          const l2 = roundMatches.find((m) => m.tieId === tid && m.leg === 2)!;
          return resolveTwoLeggedTieWinner(l1, l2, rng).winnerId;
        });
        const finalPairs: Array<[string, string]> = [
          [sfWinners[0], sfWinners[1]],
          [sfWinners[2], sfWinners[3]],
          [sfWinners[4], sfWinners[5]],
          [sfWinners[6], sfWinners[7]],
        ];
        state.matches.push(
          ...scheduleTwoLeggedTies(finalPairs, nextWindowDay, 'QUAL_UEFA', 'UEFA', 2, 'Play-off UEFA Final', state.teams)
        );
      } else {
        const tieIds = Array.from(new Set(finals.map((m) => m.tieId!)));
        const pathWinners: string[] = [];
        tieIds.forEach((tid, idx) => {
          const l1 = finals.find((m) => m.tieId === tid && m.leg === 1)!;
          const l2 = finals.find((m) => m.tieId === tid && m.leg === 2)!;
          const { winnerId } = resolveTwoLeggedTieWinner(l1, l2, rng);
          markQualified(winnerId, `Pemenang Play-off UEFA Jalur ${String.fromCharCode(65 + idx)}`);
          pathWinners.push(winnerId);
        });
        cs.completed = true;
        cs.roundDescription = 'Selesai: 16 Tim UEFA Lolos ke Piala Dunia 2026';
        saveRoundArchive(2, {
          advancedTeamIds: pathWinners,
          worldCupQualifiedIds: pathWinners,
          playoffQualifiedIds: [],
          summaryNote: '4 Juara Jalur Play-off A–D Lolos ke Piala Dunia 2026',
        });
      }
    }
  } else if (conf === 'AFC') {
    if (cs.currentRound === 1) {
      const tieIds = Array.from(new Set(roundMatches.map((m) => m.tieId!)));
      const winners = tieIds.map((tid) => {
        const l1 = roundMatches.find((m) => m.tieId === tid && m.leg === 1)!;
        const l2 = roundMatches.find((m) => m.tieId === tid && m.leg === 2)!;
        return resolveTwoLeggedTieWinner(l1, l2, rng).winnerId;
      });
      saveRoundArchive(1, {
        advancedTeamIds: winners,
        worldCupQualifiedIds: [],
        playoffQualifiedIds: [],
        summaryNote: '10 Pemenang Agregat Putaran 1 lolos ke Putaran 2 AFC',
      });
      const top26 = sortTeamsByFifaRank(
        Object.values(state.teams).filter((t) => t.confederation === 'AFC')
      )
        .slice(0, 26)
        .map((t) => t.id);
      const r2Pool = Array.from(new Set([...top26, ...winners])).slice(0, 36);
      const draw = buildQualificationGroupDraw({
        id: 'QDRAW_AFC_R2',
        confederation: 'AFC',
        roundNumber: 2,
        title: 'Undian Grup AFC Putaran 2',
        subtitle: '36 Tim diundi ke dalam 9 Grup (9x4) berdasarkan peringkat FIFA terbaru',
        teams: r2Pool.map((id) => state.teams[id]),
        groupCount: 9,
        startDay: nextWindowDay,
        doubleRoundRobin: true,
        rng,
      });
      cs.currentRound = 2;
      cs.pots = draw.pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 2: Menunggu Undian 9 Grup x 4 Tim';
      queueDrawIfMissing(state, draw, notifications, nextDay - 1);
    } else if (cs.currentRound === 2) {
      const r3Pool: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        r3Pool.push(sorted[0].teamId, sorted[1].teamId);
      });
      saveRoundArchive(2, {
        advancedTeamIds: r3Pool,
        worldCupQualifiedIds: [],
        playoffQualifiedIds: [],
        summaryNote: '18 Tim (Juara & Runner-up dari 9 Grup) lolos ke Putaran 3 AFC',
      });
      const draw = buildQualificationGroupDraw({
        id: 'QDRAW_AFC_R3',
        confederation: 'AFC',
        roundNumber: 3,
        title: 'Undian Grup AFC Putaran 3',
        subtitle: '18 Tim diundi ke dalam 3 Grup (3x6) · Juara & Runner-up Lolos Langsung',
        teams: r3Pool.map((id) => state.teams[id]),
        groupCount: 3,
        startDay: nextWindowDay,
        doubleRoundRobin: true,
        rng,
      });
      cs.currentRound = 3;
      cs.pots = draw.pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 3: Menunggu Undian 3 Grup x 6 Tim';
      queueDrawIfMissing(state, draw, notifications, nextDay - 1);
    } else if (cs.currentRound === 3) {
      const r4Pool: string[] = [];
      const directR3: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        markQualified(sorted[0].teamId, `Juara ${g.name} AFC Putaran 3`);
        markQualified(sorted[1].teamId, `Runner-up ${g.name} AFC Putaran 3`);
        directR3.push(sorted[0].teamId, sorted[1].teamId);
        r4Pool.push(sorted[2].teamId, sorted[3].teamId);
      });
      saveRoundArchive(3, {
        advancedTeamIds: [...directR3, ...r4Pool],
        worldCupQualifiedIds: directR3,
        playoffQualifiedIds: [],
        summaryNote: '6 Tim (Posisi 1–2) Lolos Piala Dunia 2026 · 6 Tim (Posisi 3–4) melaju ke Putaran 4 AFC',
      });
      const draw = buildQualificationGroupDraw({
        id: 'QDRAW_AFC_R4',
        confederation: 'AFC',
        roundNumber: 4,
        title: 'Undian Grup AFC Putaran 4',
        subtitle: '6 Tim diundi ke dalam 2 Grup x 3 Tim (Turnamen Tunggal 3 Pekan)',
        teams: r4Pool.map((id) => state.teams[id]),
        groupCount: 2,
        startDay: nextWindowDay,
        doubleRoundRobin: false,
        isNeutralVenue: true,
        rng,
      });
      cs.currentRound = 4;
      cs.pots = draw.pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 4: Menunggu Undian 2 Grup x 3 Tim';
      queueDrawIfMissing(state, draw, notifications, nextDay - 1);
    } else if (cs.currentRound === 4) {
      const runners: string[] = [];
      const directR4: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        markQualified(sorted[0].teamId, `Juara ${g.name} AFC Putaran 4`);
        directR4.push(sorted[0].teamId);
        runners.push(sorted[1].teamId);
      });
      saveRoundArchive(4, {
        advancedTeamIds: [...directR4, ...runners],
        worldCupQualifiedIds: directR4,
        playoffQualifiedIds: [],
        summaryNote: '2 Juara Grup Lolos Piala Dunia 2026 · 2 Runner-up melaju ke Putaran 5 AFC',
      });
      const pots = createDynamicSeededPots(
        runners.map((id) => state.teams[id]),
        2
      );
      cs.currentRound = 5;
      cs.pots = pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 5: Menunggu Undian Play-off AFC (Penentuan Tuan Rumah Leg 1)';
      queueDrawIfMissing(
        state,
        buildQualificationKnockoutDraw({
          id: 'QDRAW_AFC_R5',
          confederation: 'AFC',
          roundNumber: 5,
          title: 'Undian Gugur AFC Putaran 5',
          subtitle: 'Penentuan tuan rumah Leg 1 & Leg 2 menuju Play-off Antarkonfederasi',
          pots,
          tieNames: ['Play-off AFC Putaran 5'],
          startDay: nextWindowDay,
          knockoutRoundLabel: 'Kualifikasi AFC Putaran 5 Play-off',
          rng,
        }),
        notifications,
        nextDay - 1
      );
    } else if (cs.currentRound === 5) {
      const l1 = roundMatches.find((m) => m.leg === 1)!;
      const l2 = roundMatches.find((m) => m.leg === 2)!;
      const { winnerId } = resolveTwoLeggedTieWinner(l1, l2, rng);
      cs.playoffQualifiedIds = [winnerId];
      cs.completed = true;
      cs.roundDescription = 'Selesai: 8 Lolos Langsung + 1 ke Play-off Antarkonfederasi';
      saveRoundArchive(5, {
        advancedTeamIds: [winnerId],
        worldCupQualifiedIds: [],
        playoffQualifiedIds: [winnerId],
        summaryNote: '1 Pemenang Play-off Putaran 5 mewakili AFC di Play-off Antarkonfederasi',
      });
    }
  } else if (conf === 'CONCACAF') {
    if (cs.currentRound === 1) {
      const tieIds = Array.from(new Set(roundMatches.map((m) => m.tieId!)));
      const winners = tieIds.map((tid) => {
        const l1 = roundMatches.find((m) => m.tieId === tid && m.leg === 1)!;
        const l2 = roundMatches.find((m) => m.tieId === tid && m.leg === 2)!;
        return resolveTwoLeggedTieWinner(l1, l2, rng).winnerId;
      });
      saveRoundArchive(1, {
        advancedTeamIds: winners,
        worldCupQualifiedIds: [],
        playoffQualifiedIds: [],
        summaryNote: '5 Pemenang Agregat Putaran 1 lolos ke Putaran 2 CONCACAF',
      });
      const top25 = sortTeamsByFifaRank(
        Object.values(state.teams).filter((t) => t.confederation === 'CONCACAF')
      )
        .slice(0, 25)
        .map((t) => t.id);
      const r2Pool = Array.from(new Set([...top25, ...winners])).slice(0, 30);
      const draw = buildQualificationGroupDraw({
        id: 'QDRAW_CONCACAF_R2',
        confederation: 'CONCACAF',
        roundNumber: 2,
        title: 'Undian Grup CONCACAF Putaran 2',
        subtitle: '30 Tim (termasuk USA, Meksiko & Kanada) diundi ke 6 Grup x 5 Tim',
        teams: r2Pool.map((id) => state.teams[id]),
        groupCount: 6,
        startDay: nextWindowDay,
        doubleRoundRobin: true,
        rng,
      });
      cs.currentRound = 2;
      cs.pots = draw.pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 2: Menunggu Undian 6 Grup x 5 Tim';
      queueDrawIfMissing(state, draw, notifications, nextDay - 1);
    } else if (cs.currentRound === 2) {
      const r3Pool: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        r3Pool.push(sorted[0].teamId, sorted[1].teamId);
      });
      saveRoundArchive(2, {
        advancedTeamIds: r3Pool,
        worldCupQualifiedIds: [],
        playoffQualifiedIds: [],
        summaryNote: '12 Tim (Top 2 dari 6 Grup) lolos ke Putaran 3 Final CONCACAF',
      });
      const draw = buildQualificationGroupDraw({
        id: 'QDRAW_CONCACAF_R3',
        confederation: 'CONCACAF',
        roundNumber: 3,
        title: 'Undian Grup CONCACAF Putaran 3',
        subtitle: '12 Tim diundi ke 3 Grup x 4 Tim · Top 2 Lolos Langsung (6 Tim) + 2 Peringkat 3 Terbaik ke Inter-Playoff',
        teams: r3Pool.map((id) => state.teams[id]),
        groupCount: 3,
        startDay: nextWindowDay,
        doubleRoundRobin: true,
        rng,
      });
      cs.currentRound = 3;
      cs.pots = draw.pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 3: Menunggu Undian 3 Grup x 4 Tim';
      queueDrawIfMissing(state, draw, notifications, nextDay - 1);
    } else if (cs.currentRound === 3) {
      const thirds: GroupStandingRow[] = [];
      const directR3: string[] = [];
      cs.groups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        markQualified(sorted[0].teamId, `Juara ${g.name} CONCACAF Putaran 3`);
        markQualified(sorted[1].teamId, `Runner-up ${g.name} CONCACAF Putaran 3`);
        directR3.push(sorted[0].teamId, sorted[1].teamId);
        thirds.push(sorted[2]);
      });
      const top2Thirds = sortStandings(thirds, state.teams).slice(0, 2);
      const top2ThirdIds = top2Thirds.map((r) => r.teamId);
      cs.playoffQualifiedIds = top2ThirdIds;
      cs.completed = true;
      cs.roundDescription = 'Selesai: 6 Lolos Langsung + 2 ke Inter-Playoff';
      saveRoundArchive(3, {
        advancedTeamIds: [...directR3, ...top2ThirdIds],
        worldCupQualifiedIds: directR3,
        playoffQualifiedIds: top2ThirdIds,
        summaryNote: '6 Tim (Posisi 1–2) Lolos Piala Dunia 2026 · 2 Peringkat 3 Terbaik ke Play-off Antarkonfederasi',
      });
    }
  } else if (conf === 'OFC') {
    if (cs.currentRound === 1) {
      const finalMatch = roundMatches.find((m) => m.id === 'OFC_R1_FINAL');
      if (finalMatch?.winnerId) {
        saveRoundArchive(1, {
          advancedTeamIds: [finalMatch.winnerId],
          worldCupQualifiedIds: [],
          playoffQualifiedIds: [],
          summaryNote: '1 Juara Mini-Turnamen Putaran 1 lolos ke Putaran 2 OFC',
        });
        const top7 = sortTeamsByFifaRank(
          Object.values(state.teams).filter((t) => t.confederation === 'OFC')
        )
          .slice(0, 7)
          .map((t) => t.id);
        const r2Pool = Array.from(new Set([...top7, finalMatch.winnerId])).slice(0, 8);
        const draw = buildQualificationGroupDraw({
          id: 'QDRAW_OFC_R2',
          confederation: 'OFC',
          roundNumber: 2,
          title: 'Undian Grup OFC Putaran 2',
          subtitle: '8 Tim diundi ke dalam 2 Grup x 4 Tim Kandang-Tandang',
          teams: r2Pool.map((id) => state.teams[id]),
          groupCount: 2,
          startDay: nextWindowDay,
          doubleRoundRobin: true,
          rng,
        });
        cs.currentRound = 2;
        cs.pots = draw.pots;
        cs.groups = [];
        cs.roundDescription = 'Putaran 2: Menunggu Undian 2 Grup x 4 Tim';
        queueDrawIfMissing(state, draw, notifications, nextDay - 1);
      }
    } else if (cs.currentRound === 2) {
      const gA = sortStandings(cs.groups[0].standings, state.teams);
      const gB = sortStandings(cs.groups[1].standings, state.teams);
      const sfTeams = [gA[0].teamId, gB[0].teamId, gA[1].teamId, gB[1].teamId];
      saveRoundArchive(2, {
        advancedTeamIds: sfTeams,
        worldCupQualifiedIds: [],
        playoffQualifiedIds: [],
        summaryNote: '4 Tim (Top 2 dari 2 Grup) lolos ke Semifinal Putaran 3 OFC',
      });
      const pots: [{ potNumber: number; teamIds: string[] }, { potNumber: number; teamIds: string[] }] = [
        { potNumber: 1, teamIds: [gA[0].teamId, gB[0].teamId] },
        { potNumber: 2, teamIds: [gA[1].teamId, gB[1].teamId] },
      ];
      cs.currentRound = 3;
      cs.pots = pots;
      cs.groups = [];
      cs.roundDescription = 'Putaran 3: Menunggu Undian Semifinal OFC (4 Tim)';
      queueDrawIfMissing(
        state,
        buildQualificationKnockoutDraw({
          id: 'QDRAW_OFC_R3',
          confederation: 'OFC',
          roundNumber: 3,
          title: 'Undian Gugur OFC Putaran 3',
          subtitle: 'Semifinal Kandang-Tandang (Juara Grup Pot 1 vs Runner-up Pot 2)',
          pots,
          tieNames: ['Semifinal OFC 1', 'Semifinal OFC 2'],
          startDay: nextWindowDay,
          knockoutRoundLabel: 'Kualifikasi OFC Putaran 3 Semifinal',
          rng,
        }),
        notifications,
        nextDay - 1
      );
    } else if (cs.currentRound === 3) {
      const finals = roundMatches.filter((m) => m.roundName.includes('Putaran 3 Final'));
      if (finals.length === 0) {
        const tieIds = Array.from(new Set(roundMatches.map((m) => m.tieId!)));
        const winners = tieIds.map((tid) => {
          const l1 = roundMatches.find((m) => m.tieId === tid && m.leg === 1)!;
          const l2 = roundMatches.find((m) => m.tieId === tid && m.leg === 2)!;
          return resolveTwoLeggedTieWinner(l1, l2, rng).winnerId;
        });
        state.matches.push(
          ...scheduleTwoLeggedTies(
            [[winners[0], winners[1]]],
            nextWindowDay,
            'QUAL_OFC',
            'OFC',
            3,
            'Kualifikasi OFC Putaran 3 Final',
            state.teams
          )
        );
      } else {
        const l1 = finals.find((m) => m.leg === 1)!;
        const l2 = finals.find((m) => m.leg === 2)!;
        const { winnerId, loserId } = resolveTwoLeggedTieWinner(l1, l2, rng);
        markQualified(winnerId, 'Juara Kualifikasi OFC');
        cs.playoffQualifiedIds = [loserId];
        cs.completed = true;
        cs.roundDescription = 'Selesai: 1 Lolos Langsung + 1 ke Play-off Antarkonfederasi';
        saveRoundArchive(3, {
          advancedTeamIds: [winnerId, loserId],
          worldCupQualifiedIds: [winnerId],
          playoffQualifiedIds: [loserId],
          summaryNote: '1 Juara Final Lolos Piala Dunia 2026 · 1 Runner-up ke Play-off Antarkonfederasi',
        });
      }
    }
  }

  if (cs.completed) {
    notifications.push({
      id: makeId('NOTIF_CONF'),
      simDay: nextDay - 1,
      title: `Kualifikasi ${conf} Selesai`,
      message: `${CONFEDERATION_CONFIGS[conf].fullName}: ${cs.directQualifiedIds.length} tim lolos langsung ke Piala Dunia 2026.`,
      category: 'QUALIFICATION',
      createdAt: new Date().toISOString(),
      read: false,
    });
  }
}

function advanceInterPlayoffOrWorldCup(
  state: TournamentState,
  nextDay: number,
  notifications: NotificationItem[],
  rng: () => number = Math.random
): void {
  const allConfDone = Object.values(state.confederations).every((c) => c.completed);
  if (state.phase === 'QUALIFICATION' && allConfDone) {
    if (!state.interPlayoff.active) {
      const playoffTeams = Object.values(state.confederations).flatMap((c) => c.playoffQualifiedIds);
      const sorted = sortTeamsByFifaRank(playoffTeams.map((id) => state.teams[id]));
      const interStart = allocateQualMatchdayDays(nextDay + 3, 1)[0];
      state.interPlayoff.active = true;
      state.interPlayoff.teamIds = sorted.map((t) => t.id);
      state.interPlayoff.stageName = 'Menunggu Undian Semifinal Play-off Antarkonfederasi (6 Tim)';
      queueDrawIfMissing(
        state,
        buildQualificationKnockoutDraw({
          id: 'QDRAW_INTER_SF',
          confederation: 'INTER',
          roundNumber: 1,
          title: 'Undian Gugur Play-off Antarkonfederasi',
          subtitle: '2 tim unggulan teratas menunggu di Final; peringkat 3-6 diundi ke 2 laga Semifinal',
          pots: [
            { potNumber: 1, teamIds: [sorted[2].id, sorted[3].id] },
            { potNumber: 2, teamIds: [sorted[4].id, sorted[5].id] },
          ],
          tieNames: ['Semifinal Jalur 1', 'Semifinal Jalur 2'],
          startDay: interStart,
          singleMatchKnockout: true,
          isNeutralVenue: true,
          knockoutRoundLabel: 'Play-off Antarkonfederasi Semifinal',
          rng,
        }),
        notifications,
        nextDay - 1
      );
      return;
    }

    if (state.interPlayoff.active && !state.interPlayoff.completed) {
      if (state.pendingQualDraws.some((d) => d.confederation === 'INTER')) {
        return;
      }
      const round1Matches = state.matches.filter(
        (m) => m.stage === 'INTER_PLAYOFF' && m.roundNumber === 1
      );
      const f1 = state.matches.find((m) => m.id === 'INTER_F1');
      const f2 = state.matches.find((m) => m.id === 'INTER_F2');

      if (
        round1Matches.length === 2 &&
        round1Matches.every((m) => m.played && m.winnerId) &&
        !f1 &&
        !f2
      ) {
        const top2 = state.interPlayoff.teamIds.slice(0, 2);
        const finalDay = allocateQualMatchdayDays(nextDay + 3, 1)[0];
        state.interPlayoff.stageName = 'Final Play-off Antarkonfederasi (Perebutan 2 Tiket Terakhir)';
        const interVenue1 = resolveMatchVenue({
          stage: 'INTER_PLAYOFF',
          confederation: 'INTER',
          isNeutralVenue: true,
          homeTeamId: top2[0],
          teams: state.teams,
          matchIndex: 0,
        });
        const interVenue2 = resolveMatchVenue({
          stage: 'INTER_PLAYOFF',
          confederation: 'INTER',
          isNeutralVenue: true,
          homeTeamId: top2[1],
          teams: state.teams,
          matchIndex: 1,
        });
        state.matches.push(
          {
            id: 'INTER_F1',
            simDay: finalDay,
            matchDate: simDayToIsoDate(finalDay),
            kickoffTime: getKickoffTime(0, 'INTER'),
            stage: 'INTER_PLAYOFF',
            confederation: 'INTER',
            roundNumber: 2,
            roundName: 'Play-off Antarkonfederasi · Final Jalur 1',
            tieId: 'INTER_F1',
            homeTeamId: top2[0],
            awayTeamId: round1Matches[1].winnerId!,
            isNeutralVenue: true,
            venueName: interVenue1.venueName,
            venueCountry: interVenue1.venueCountry,
            played: false,
            homeScore: null,
            awayScore: null,
            winnerId: null,
            importanceCoeff: 25,
            homePointsDelta: 0,
            awayPointsDelta: 0,
            events: [],
            playerStats: [],
          },
          {
            id: 'INTER_F2',
            simDay: finalDay + 1,
            matchDate: simDayToIsoDate(finalDay + 1),
            kickoffTime: getKickoffTime(1, 'INTER'),
            stage: 'INTER_PLAYOFF',
            confederation: 'INTER',
            roundNumber: 2,
            roundName: 'Play-off Antarkonfederasi · Final Jalur 2',
            tieId: 'INTER_F2',
            homeTeamId: top2[1],
            awayTeamId: round1Matches[0].winnerId!,
            isNeutralVenue: true,
            venueName: interVenue2.venueName,
            venueCountry: interVenue2.venueCountry,
            played: false,
            homeScore: null,
            awayScore: null,
            winnerId: null,
            importanceCoeff: 25,
            homePointsDelta: 0,
            awayPointsDelta: 0,
            events: [],
            playerStats: [],
          }
        );
        return;
      }

      if (f1?.played && f2?.played && f1.winnerId && f2.winnerId) {
        state.interPlayoff.completed = true;
        state.interPlayoff.qualifiedIds = [f1.winnerId, f2.winnerId];
        [f1.winnerId, f2.winnerId].forEach((id) => {
          state.teams[id].qualifiedForWorldCup = true;
          state.teams[id].qualificationNote = 'Pemenang Play-off Antarkonfederasi';
        });
        state.interPlayoff.stageName = 'Selesai: 2 Tim Lolos ke Piala Dunia 2026';

        // Prepare World Cup 48-team Draw (groups stay empty until drawn!)
        const all48 = Object.values(state.teams)
          .filter((t) => t.qualifiedForWorldCup)
          .map((t) => t.id);
        const pots = createWorldCupSeededPots(all48, state.teams);
        const pendingPlan = solveFairWorldCupDraw(pots, state.teams, rng);
        state.worldCupGroups = [];
        state.worldCupDraw = {
          pots,
          drawnTeamIds: [],
          pendingPlan,
          currentStepIndex: 0,
        };
        state.phase = 'WC_DRAW_READY';
        notifications.push({
          id: makeId('NOTIF_WC_READY'),
          simDay: nextDay - 1,
          title: '48 Tim Piala Dunia 2026 Lengkap!',
          message: 'Semua babak kualifikasi selesai. Pengundian Grup Piala Dunia 2026 (4 Pot Unggulan) siap dimulai!',
          category: 'DRAW',
          createdAt: new Date().toISOString(),
          read: false,
        });
      }
    }
  }

  // Advance World Cup Group Stage -> Knockout Bracket (staggered over multiple days)
  if (state.phase === 'WC_GROUP_STAGE') {
    const wcGroupMatches = state.matches.filter((m) => m.stage === 'WC_GROUP');
    if (wcGroupMatches.length > 0 && wcGroupMatches.every((m) => m.played)) {
      const top2: string[] = [];
      const thirds: GroupStandingRow[] = [];

      state.worldCupGroups.forEach((g) => {
        const sorted = sortStandings(g.standings, state.teams);
        top2.push(sorted[0].teamId, sorted[1].teamId);
        thirds.push(sorted[2]);
      });

      const best8Thirds = sortStandings(thirds, state.teams)
        .slice(0, 8)
        .map((r) => r.teamId);

      const all32 = [...top2, ...best8Thirds];
      const top16Seed = all32.slice(0, 16);
      const bottom16Seed = all32.slice(16, 32).reverse();

      const r32Matches: Match[] = top16Seed.map((t1, idx) => {
        const simDay = nextDay + 2 + Math.floor(idx / 4); // 4 matches/day across 4 days
        const venue = resolveMatchVenue({
          stage: 'WC_R32',
          confederation: 'FIFA',
          isNeutralVenue: true,
          homeTeamId: t1,
          teams: state.teams,
          matchIndex: idx,
        });
        return {
          id: `WC_R32_${idx + 1}`,
          simDay,
          matchDate: simDayToIsoDate(simDay),
          kickoffTime: getKickoffTime(idx, 'FIFA'),
          stage: 'WC_R32',
          confederation: 'FIFA',
          roundNumber: 1,
          roundName: `Babak 32 Besar · Laga ${idx + 1}`,
          tieId: `WC_R32_${idx + 1}`,
          homeTeamId: t1,
          awayTeamId: bottom16Seed[idx],
          isNeutralVenue: true,
          venueName: venue.venueName,
          venueCountry: venue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 50,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        };
      });

      state.matches.push(...r32Matches);
      state.phase = 'WC_KNOCKOUT';
      notifications.push({
        id: makeId('NOTIF_R32'),
        simDay: nextDay - 1,
        title: 'Babak 32 Besar Piala Dunia 2026 Dimulai!',
        message: '24 tim juara/runner-up grup dan 8 peringkat ketiga terbaik melaju ke fase gugur.',
        category: 'QUALIFICATION',
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
  } else if (state.phase === 'WC_KNOCKOUT') {
    const r32 = state.matches.filter((m) => m.stage === 'WC_R32');
    const r16 = state.matches.filter((m) => m.stage === 'WC_R16');
    const qf = state.matches.filter((m) => m.stage === 'WC_QF');
    const sf = state.matches.filter((m) => m.stage === 'WC_SF');
    const finalM = state.matches.filter((m) => m.stage === 'WC_FINAL');

    if (r32.length === 16 && r32.every((m) => m.played) && r16.length === 0) {
      for (let i = 0; i < 8; i++) {
        const simDay = nextDay + 2 + Math.floor(i / 3); // 3, 3, 2 matches/day
        const hId = r32[i * 2].winnerId!;
        const venue = resolveMatchVenue({
          stage: 'WC_R16',
          confederation: 'FIFA',
          isNeutralVenue: true,
          homeTeamId: hId,
          teams: state.teams,
          matchIndex: i + 4,
        });
        state.matches.push({
          id: `WC_R16_${i + 1}`,
          simDay,
          matchDate: simDayToIsoDate(simDay),
          kickoffTime: getKickoffTime(i, 'FIFA'),
          stage: 'WC_R16',
          confederation: 'FIFA',
          roundNumber: 2,
          roundName: `Babak 16 Besar · Laga ${i + 1}`,
          tieId: `WC_R16_${i + 1}`,
          homeTeamId: hId,
          awayTeamId: r32[i * 2 + 1].winnerId!,
          isNeutralVenue: true,
          venueName: venue.venueName,
          venueCountry: venue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 50,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        });
      }
    } else if (r16.length === 8 && r16.every((m) => m.played) && qf.length === 0) {
      for (let i = 0; i < 4; i++) {
        const simDay = nextDay + 2 + Math.floor(i / 2); // 2 matches/day
        const hId = r16[i * 2].winnerId!;
        const venue = resolveMatchVenue({
          stage: 'WC_QF',
          confederation: 'FIFA',
          isNeutralVenue: true,
          homeTeamId: hId,
          teams: state.teams,
          matchIndex: i + 8,
        });
        state.matches.push({
          id: `WC_QF_${i + 1}`,
          simDay,
          matchDate: simDayToIsoDate(simDay),
          kickoffTime: getKickoffTime(i, 'FIFA'),
          stage: 'WC_QF',
          confederation: 'FIFA',
          roundNumber: 3,
          roundName: `Perempat Final · Laga ${i + 1}`,
          tieId: `WC_QF_${i + 1}`,
          homeTeamId: hId,
          awayTeamId: r16[i * 2 + 1].winnerId!,
          isNeutralVenue: true,
          venueName: venue.venueName,
          venueCountry: venue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 60,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        });
      }
    } else if (qf.length === 4 && qf.every((m) => m.played) && sf.length === 0) {
      for (let i = 0; i < 2; i++) {
        const simDay = nextDay + 2 + i; // 1 match/day
        const hId = qf[i * 2].winnerId!;
        const venue = resolveMatchVenue({
          stage: 'WC_SF',
          confederation: 'FIFA',
          isNeutralVenue: true,
          homeTeamId: hId,
          teams: state.teams,
          matchIndex: i,
        });
        state.matches.push({
          id: `WC_SF_${i + 1}`,
          simDay,
          matchDate: simDayToIsoDate(simDay),
          kickoffTime: '20:00',
          stage: 'WC_SF',
          confederation: 'FIFA',
          roundNumber: 4,
          roundName: `Semifinal · Laga ${i + 1}`,
          tieId: `WC_SF_${i + 1}`,
          homeTeamId: hId,
          awayTeamId: qf[i * 2 + 1].winnerId!,
          isNeutralVenue: true,
          venueName: venue.venueName,
          venueCountry: venue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 60,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        });
      }
    } else if (sf.length === 2 && sf.every((m) => m.played) && finalM.length === 0) {
      const sf1Winner = sf[0].winnerId!;
      const sf1Loser = sf1Winner === sf[0].homeTeamId ? sf[0].awayTeamId : sf[0].homeTeamId;
      const sf2Winner = sf[1].winnerId!;
      const sf2Loser = sf2Winner === sf[1].homeTeamId ? sf[1].awayTeamId : sf[1].homeTeamId;
      const thirdDay = nextDay + 3;
      const finalDay = nextDay + 4;
      const thirdVenue = resolveMatchVenue({
        stage: 'WC_THIRD',
        confederation: 'FIFA',
        isNeutralVenue: true,
        homeTeamId: sf1Loser,
        teams: state.teams,
        matchIndex: 0,
      });
      const finalVenue = resolveMatchVenue({
        stage: 'WC_FINAL',
        confederation: 'FIFA',
        isNeutralVenue: true,
        homeTeamId: sf1Winner,
        teams: state.teams,
        matchIndex: 0,
      });

      state.matches.push(
        {
          id: 'WC_THIRD_1',
          simDay: thirdDay,
          matchDate: simDayToIsoDate(thirdDay),
          kickoffTime: '18:00',
          stage: 'WC_THIRD',
          confederation: 'FIFA',
          roundNumber: 5,
          roundName: 'Perebutan Tempat Ke-3',
          tieId: 'WC_THIRD_1',
          homeTeamId: sf1Loser,
          awayTeamId: sf2Loser,
          isNeutralVenue: true,
          venueName: thirdVenue.venueName,
          venueCountry: thirdVenue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 60,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        },
        {
          id: 'WC_FINAL_1',
          simDay: finalDay,
          matchDate: simDayToIsoDate(finalDay),
          kickoffTime: '20:00',
          stage: 'WC_FINAL',
          confederation: 'FIFA',
          roundNumber: 6,
          roundName: 'FINAL PIALA DUNIA FIFA 2026',
          tieId: 'WC_FINAL_1',
          homeTeamId: sf1Winner,
          awayTeamId: sf2Winner,
          isNeutralVenue: true,
          venueName: finalVenue.venueName,
          venueCountry: finalVenue.venueCountry,
          played: false,
          homeScore: null,
          awayScore: null,
          winnerId: null,
          importanceCoeff: 60,
          homePointsDelta: 0,
          awayPointsDelta: 0,
          events: [],
          playerStats: [],
        }
      );
    }
  }
}

/**
 * Advances simulation to the next day:
 * 1. Advances completed qualification rounds & tournament brackets
 * 2. Determines next active simulation day
 * 3. Commits accumulated FIFA ranking points strictly WEEKLY (when crossing Monday-Sunday week boundary or reaching WC_DRAW_READY / COMPLETED)
 */
export function advanceSimulationDay(
  prevState: TournamentState,
  rng: () => number = Math.random,
  mutateInPlace = false
): {
  nextState: TournamentState;
  snapshots: RankingSnapshot[];
  newNotifications: NotificationItem[];
} {
  const state: TournamentState = mutateInPlace ? prevState : cloneStateForMutation(prevState);
  const completedDay = state.currentDay;
  const completedWeek = getWeekIndex(completedDay);
  const newNotifications: NotificationItem[] = [];
  const nextDay = completedDay + 1;

  // 1. Check all confederations for round completion & dynamic pot draws
  (['AFC', 'CAF', 'CONCACAF', 'CONMEBOL', 'OFC', 'UEFA'] as Confederation[]).forEach((conf) => {
    advanceConfederationRoundIfReady(state, conf, nextDay, newNotifications, rng);
  });

  // 2. Check Inter-confederation Play-off or World Cup Knockout progression
  advanceInterPlayoffOrWorldCup(state, nextDay, newNotifications, rng);

  // 3. Determine next simulation day
  if (state.phase === 'WC_DRAW_READY' || state.phase === 'WC_DRAW_IN_PROGRESS') {
    state.currentDay = Math.max(nextDay, WORLD_CUP_START_DAY - 6);
    state.dayMatchesCompleted = true;
  } else if (state.phase === 'COMPLETED') {
    state.currentDay = nextDay;
    state.dayMatchesCompleted = true;
  } else {
    const futureDays = state.matches
      .filter((m) => !m.played && m.simDay >= nextDay)
      .map((m) => m.simDay);
    if (futureDays.length > 0) {
      state.currentDay = Math.min(...futureDays);
      state.dayMatchesCompleted = false;
    } else if (state.pendingQualDraws.length > 0) {
      const nextDrawDay = Math.min(...state.pendingQualDraws.map((d) => d.startDay));
      state.currentDay = Math.max(nextDay, nextDrawDay);
      state.dayMatchesCompleted = true;
    } else {
      state.currentDay = nextDay;
      state.dayMatchesCompleted = true;
    }
  }

  // 4. Commit FIFA ranking points WEEKLY when advancing into a new week (or finalizing draw/tournament)
  const targetWeek = getWeekIndex(state.currentDay);
  const shouldCommitWeeklyRankings =
    targetWeek > completedWeek || state.phase === 'WC_DRAW_READY' || state.phase === 'COMPLETED';

  let snapshots: RankingSnapshot[] = [];
  if (shouldCommitWeeklyRankings) {
    const { updatedTeams, changes } = applyDailyRankingUpdate(state.teams);
    state.teams = updatedTeams;

    snapshots = changes
      .filter((c) => c.delta !== 0 || c.rank !== c.previousRank)
      .map((c) => ({
        simDay: completedDay,
        teamId: c.teamId,
        rank: c.rank,
        fifaPoints: c.fifaPoints,
        delta: c.delta,
      }));

    if (snapshots.length > 0) {
      const topGainer = [...snapshots].sort((a, b) => b.delta - a.delta)[0];
      if (topGainer && topGainer.delta > 0) {
        const t = state.teams[topGainer.teamId];
        newNotifications.push({
          id: makeId('NOTIF_RANK'),
          simDay: completedDay,
          title: `Peringkat FIFA Mingguan Diperbarui (Pekan ke-${completedWeek})`,
          message: `Pembaruan mingguan selesai. Lonjakan tertinggi pekan ini: ${t.flag} ${t.name} (+${topGainer.delta.toFixed(2)} poin, kini peringkat #${t.rank}).`,
          category: 'RANKING',
          createdAt: new Date().toISOString(),
          read: false,
        });
      }
    }

    // Re-seed World Cup Draw pots if WC_DRAW_READY just unlocked on this weekly commit
    if (state.phase === 'WC_DRAW_READY' && state.worldCupDraw && state.worldCupDraw.currentStepIndex === 0) {
      const all48 = Object.values(state.teams)
        .filter((t) => t.qualifiedForWorldCup)
        .map((t) => t.id);
      const pots = createWorldCupSeededPots(all48, state.teams);
      const pendingPlan = solveFairWorldCupDraw(pots, state.teams, rng);
      state.worldCupDraw = {
        pots,
        drawnTeamIds: [],
        pendingPlan,
        currentStepIndex: 0,
      };
    }
  }

  return { nextState: state, snapshots, newNotifications };
}

/**
 * Allows user to visually re-draw Round 1 (Group or Knockout) of a confederation before any Round 1 match is played.
 */
export function startRound1VisualRedraw(
  prevState: TournamentState,
  confederation: Confederation,
  rng: () => number = Math.random
): TournamentState {
  const state: TournamentState = cloneStateForMutation(prevState);
  const cs = state.confederations[confederation];
  if (!cs || cs.currentRound !== 1 || cs.completed) return state;

  const r1Matches = state.matches.filter(
    (m) => m.confederation === confederation && m.roundNumber === 1
  );
  if (r1Matches.some((m) => m.played)) {
    return state;
  }
  if (state.pendingQualDraws.some((d) => d.confederation === confederation && d.roundNumber === 1)) {
    return state;
  }

  // Remove unplayed Round 1 matches for this confederation
  state.matches = state.matches.filter(
    (m) => !(m.confederation === confederation && m.roundNumber === 1)
  );
  cs.groups = [];
  const startDay = Math.max(1, state.currentDay);

  if (confederation === 'UEFA') {
    const teams = sortTeamsByFifaRank(Object.values(state.teams).filter((t) => t.confederation === 'UEFA'));
    const draw = buildQualificationGroupDraw({
      id: 'QDRAW_UEFA_R1',
      confederation: 'UEFA',
      roundNumber: 1,
      title: 'Undian Grup UEFA Putaran 1',
      subtitle: '54 Negara UEFA diundi dari 5 pot unggulan ke dalam 12 Grup Kandang-Tandang',
      teams,
      groupCount: 12,
      startDay,
      doubleRoundRobin: true,
      rng,
    });
    cs.pots = draw.pots;
    cs.roundDescription = 'Putaran 1: Menunggu Undian Visual 12 Grup UEFA';
    state.pendingQualDraws.push(draw);
  } else if (confederation === 'CAF') {
    const teams = sortTeamsByFifaRank(Object.values(state.teams).filter((t) => t.confederation === 'CAF'));
    const draw = buildQualificationGroupDraw({
      id: 'QDRAW_CAF_R1',
      confederation: 'CAF',
      roundNumber: 1,
      title: 'Undian Grup CAF Putaran 1',
      subtitle: '54 Negara Afrika diundi dari 6 pot unggulan ke dalam 9 Grup x 6 Tim',
      teams,
      groupCount: 9,
      startDay,
      doubleRoundRobin: true,
      rng,
    });
    cs.pots = draw.pots;
    cs.roundDescription = 'Putaran 1: Menunggu Undian Visual 9 Grup CAF';
    state.pendingQualDraws.push(draw);
  } else if (confederation === 'AFC') {
    const bottom20 = sortTeamsByFifaRank(Object.values(state.teams).filter((t) => t.confederation === 'AFC')).slice(26);
    const pots = [
      { potNumber: 1, teamIds: bottom20.slice(0, 10).map((t) => t.id) },
      { potNumber: 2, teamIds: bottom20.slice(10, 20).map((t) => t.id) },
    ];
    cs.pots = pots;
    cs.roundDescription = 'Putaran 1: Menunggu Undian Gugur 10 Pasang AFC';
    state.pendingQualDraws.push(
      buildQualificationKnockoutDraw({
        id: 'QDRAW_AFC_R1',
        confederation: 'AFC',
        roundNumber: 1,
        title: 'Undian Gugur AFC Putaran 1',
        subtitle: '20 Negara Peringkat 27-46 AFC diundi menjadi 10 Pasang Play-off Kandang-Tandang',
        pots,
        tieNames: Array.from({ length: 10 }, (_, i) => `Play-off AFC Putaran 1 · Laga ${i + 1}`),
        startDay,
        knockoutRoundLabel: 'Kualifikasi AFC Putaran 1',
        rng,
      })
    );
  } else if (confederation === 'CONCACAF') {
    const bottom10 = sortTeamsByFifaRank(Object.values(state.teams).filter((t) => t.confederation === 'CONCACAF')).slice(25);
    const pots = [
      { potNumber: 1, teamIds: bottom10.slice(0, 5).map((t) => t.id) },
      { potNumber: 2, teamIds: bottom10.slice(5, 10).map((t) => t.id) },
    ];
    cs.pots = pots;
    cs.roundDescription = 'Putaran 1: Menunggu Undian Gugur 5 Pasang CONCACAF';
    state.pendingQualDraws.push(
      buildQualificationKnockoutDraw({
        id: 'QDRAW_CONCACAF_R1',
        confederation: 'CONCACAF',
        roundNumber: 1,
        title: 'Undian Gugur CONCACAF Putaran 1',
        subtitle: '10 Negara CONCACAF diundi menjadi 5 Pasang Play-off Kandang-Tandang',
        pots,
        tieNames: Array.from({ length: 5 }, (_, i) => `Play-off CONCACAF Putaran 1 · Laga ${i + 1}`),
        startDay,
        knockoutRoundLabel: 'Kualifikasi CONCACAF Putaran 1',
        rng,
      })
    );
  } else if (confederation === 'OFC') {
    const bottom4 = sortTeamsByFifaRank(Object.values(state.teams).filter((t) => t.confederation === 'OFC')).slice(7);
    const pots = [
      { potNumber: 1, teamIds: bottom4.slice(0, 2).map((t) => t.id) },
      { potNumber: 2, teamIds: bottom4.slice(2, 4).map((t) => t.id) },
    ];
    cs.pots = pots;
    cs.roundDescription = 'Putaran 1: Menunggu Undian Semifinal OFC';
    state.pendingQualDraws.push(
      buildQualificationKnockoutDraw({
        id: 'QDRAW_OFC_R1',
        confederation: 'OFC',
        roundNumber: 1,
        title: 'Undian Gugur OFC Putaran 1',
        subtitle: '4 Negara OFC diundi ke 2 Laga Semifinal Putaran 1',
        pots,
        tieNames: ['Kualifikasi OFC Putaran 1 · Semifinal 1', 'Kualifikasi OFC Putaran 1 · Semifinal 2'],
        startDay,
        singleMatchKnockout: true,
        isNeutralVenue: true,
        knockoutRoundLabel: 'Kualifikasi OFC Putaran 1',
        rng,
      })
    );
  }

  return state;
}

/**
 * Executes 1 ball step (or all remaining steps) of a Qualification Group or Knockout Draw.
 * When finished, automatically schedules staggered Home & Away matches on FIFA calendar dates.
 */
export function executeQualificationDrawStep(
  prevState: TournamentState,
  drawId: string,
  completeAll = false,
  mutateInPlace = false
): {
  nextState: TournamentState;
  newNotifications: NotificationItem[];
} {
  const state: TournamentState = mutateInPlace ? prevState : cloneStateForMutation(prevState);
  const drawIdx = state.pendingQualDraws.findIndex((d) => d.id === drawId);
  if (drawIdx < 0) return { nextState: state, newNotifications: [] };

  const draw = state.pendingQualDraws[drawIdx];
  const newNotifications: NotificationItem[] = [];
  const targetEnd = completeAll
    ? draw.pendingPlan.length
    : Math.min(draw.pendingPlan.length, draw.currentStepIndex + 1);

  while (draw.currentStepIndex < targetEnd) {
    const step = draw.pendingPlan[draw.currentStepIndex];
    if (draw.drawKind === 'GROUP' && draw.previewGroups) {
      const grp = draw.previewGroups.find((g) => g.id === step.targetId);
      if (grp && !grp.teamIds.includes(step.teamId)) {
        grp.teamIds.push(step.teamId);
        grp.standings.push({
          teamId: step.teamId,
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          gf: 0,
          ga: 0,
          gd: 0,
          points: 0,
        });
      }
    } else if (draw.drawKind === 'KNOCKOUT' && draw.previewTies) {
      const tie = draw.previewTies.find((t) => t.tieId === step.targetId);
      if (tie) {
        if (step.slotIndex === 0) tie.team1Id = step.teamId;
        else tie.team2Id = step.teamId;
      }
    }
    if (!draw.drawnTeamIds.includes(step.teamId)) {
      draw.drawnTeamIds.push(step.teamId);
    }
    draw.lastDrawn = step;
    draw.currentStepIndex += 1;
  }

  if (draw.currentStepIndex >= draw.pendingPlan.length) {
    // Draw complete! Schedule matches and remove from queue.
    const existingIds = new Set(state.matches.map((m) => m.id));
    const effectiveStartDay = Math.max(draw.startDay, state.currentDay);
    let newMatches: Match[] = [];

    if (draw.drawKind === 'GROUP' && draw.previewGroups && draw.confederation !== 'INTER') {
      const conf = draw.confederation;
      const cs = state.confederations[conf];
      cs.groups = draw.previewGroups;
      cs.pots = draw.pots;
      cs.roundDescription =
        draw.previewGroups.length === 1
          ? `Liga Kandang & Tandang ${draw.previewGroups[0].teamIds.length} Tim`
          : `Putaran ${draw.roundNumber}: ${draw.previewGroups.length} Grup Berlangsung`;
      newMatches = scheduleGroupMatches(
        draw.previewGroups,
        effectiveStartDay,
        getStageForConfed(conf),
        conf,
        draw.roundNumber,
        draw.previewGroups.length === 1
          ? `Liga Kualifikasi ${conf}`
          : `Kualifikasi ${conf} Putaran ${draw.roundNumber}`,
        state.teams,
        draw.isNeutralVenue ?? false,
        draw.doubleRoundRobin ?? true
      );
    } else if (draw.drawKind === 'KNOCKOUT' && draw.previewTies) {
      if (draw.singleMatchKnockout) {
        newMatches = draw.previewTies.map((tie, idx) => {
          const simDay = effectiveStartDay + idx; // staggered 1 per day
          const isInter = draw.confederation === 'INTER';
          const stage: MatchStage = isInter ? 'INTER_PLAYOFF' : getStageForConfed(draw.confederation as Confederation);
          const isNeutral = draw.isNeutralVenue ?? true;
          const venue = resolveMatchVenue({
            stage,
            confederation: draw.confederation,
            isNeutralVenue: isNeutral,
            homeTeamId: tie.team1Id!,
            teams: state.teams,
            matchIndex: idx,
          });
          return {
            id: isInter ? `INTER_SF${idx + 1}` : `OFC_R1_SF${idx + 1}`,
            simDay,
            matchDate: simDayToIsoDate(simDay),
            kickoffTime: getKickoffTime(idx, draw.confederation),
            stage,
            confederation: draw.confederation,
            roundNumber: draw.roundNumber,
            roundName: tie.tieName,
            tieId: tie.tieId,
            homeTeamId: tie.team1Id!,
            awayTeamId: tie.team2Id!,
            isNeutralVenue: isNeutral,
            venueName: venue.venueName,
            venueCountry: venue.venueCountry,
            played: false,
            homeScore: null,
            awayScore: null,
            winnerId: null,
            importanceCoeff: 25,
            homePointsDelta: 0,
            awayPointsDelta: 0,
            events: [],
            playerStats: [],
          };
        });
        if (draw.confederation === 'INTER') {
          state.interPlayoff.stageName = 'Semifinal Play-off Antarkonfederasi (6 Tim)';
        } else {
          const cs = state.confederations[draw.confederation];
          cs.roundDescription = `Putaran ${draw.roundNumber}: Mini-Turnamen Berlangsung`;
        }
      } else {
        const conf = draw.confederation;
        const pairs = draw.previewTies
          .filter((t) => t.team1Id && t.team2Id)
          .map((t): [string, string] => [t.team1Id!, t.team2Id!]);
        if (conf !== 'INTER') {
          state.confederations[conf].roundDescription = `Putaran ${draw.roundNumber}: ${pairs.length} Pasang Sistem Gugur Kandang-Tandang`;
        }
        newMatches = scheduleTwoLeggedTies(
          pairs,
          effectiveStartDay,
          conf === 'INTER' ? 'INTER_PLAYOFF' : getStageForConfed(conf),
          conf,
          draw.roundNumber,
          draw.knockoutRoundLabel ?? `Kualifikasi ${conf} Putaran ${draw.roundNumber}`,
          state.teams
        );
      }
    }

    state.matches.push(...newMatches.filter((m) => !existingIds.has(m.id)));
    state.pendingQualDraws.splice(drawIdx, 1);

    // Jump to earliest unplayed matchday if currentDay has no matches yet
    const unplayedToday = state.matches.some((m) => !m.played && m.simDay === state.currentDay);
    if (unplayedToday) {
      state.dayMatchesCompleted = false;
    } else {
      const futureDays = state.matches.filter((m) => !m.played).map((m) => m.simDay);
      if (futureDays.length > 0) {
        state.currentDay = Math.min(...futureDays);
        state.dayMatchesCompleted = false;
      }
    }

    newNotifications.push({
      id: makeId('NOTIF_QDRAW_DONE'),
      simDay: state.currentDay,
      title: `Undian Selesai: ${draw.title}`,
      message: `${newMatches.length} jadwal pertandingan kandang-tandang telah disusun ke dalam kalender FIFA.`,
      category: 'DRAW',
      createdAt: new Date().toISOString(),
      read: false,
    });
  }

  return { nextState: state, newNotifications };
}

/**
 * Completes all currently queued qualification draws in sequence.
 */
export function executeAllQualificationDraws(
  prevState: TournamentState,
  mutateInPlace = false
): {
  nextState: TournamentState;
  newNotifications: NotificationItem[];
} {
  let working = mutateInPlace ? prevState : cloneStateForMutation(prevState);
  const allNotifs: NotificationItem[] = [];
  while (working.pendingQualDraws.length > 0) {
    const nextDraw = working.pendingQualDraws[0];
    const res = executeQualificationDrawStep(working, nextDraw.id, true, true);
    working = res.nextState;
    allNotifs.push(...res.newNotifications);
  }
  return { nextState: working, newNotifications: allNotifs };
}

/**
 * Fast-forwards multiple simulation days in a single state clone to avoid repeated deep-copy overhead.
 */
export function fastForwardSimulation(
  prevState: TournamentState,
  options?: {
    mode?: 'TO_WORLD_CUP_DRAW' | 'TO_FINAL' | 'DAYS';
    days?: number;
    rng?: SimulationRng;
  }
): {
  nextState: TournamentState;
  simulatedMatches: Match[];
  snapshots: RankingSnapshot[];
  newNotifications: NotificationItem[];
  daysSimulated: number;
} {
  const mode = options?.mode ?? 'DAYS';
  const days = options?.days ?? 5;
  const rng = options?.rng;
  const rngFn = rng?.next ?? Math.random;
  let working = cloneStateForMutation(prevState);
  const allMatches: Match[] = [];
  const allSnapshots: RankingSnapshot[] = [];
  const allNotifs: NotificationItem[] = [];
  let steps = 0;
  const maxSteps = mode === 'DAYS' ? Math.min(30, Math.max(1, days)) : 240;

  while (steps < maxSteps) {
    if (mode === 'TO_WORLD_CUP_DRAW' && working.phase !== 'QUALIFICATION') break;
    if (mode === 'TO_FINAL' && working.phase === 'COMPLETED') break;
    if (
      working.phase === 'WC_DRAW_READY' ||
      working.phase === 'WC_DRAW_IN_PROGRESS' ||
      working.phase === 'COMPLETED'
    ) {
      break;
    }

    if (working.pendingQualDraws.length > 0) {
      const drawRes = executeAllQualificationDraws(working, true);
      working = drawRes.nextState;
      allNotifs.push(...drawRes.newNotifications);
    }

    const simRes = simulateMatchesForCurrentDay(working, { rng, mutateInPlace: true });
    working = simRes.nextState;
    allMatches.push(...simRes.simulatedMatches);

    const advRes = advanceSimulationDay(working, rngFn, true);
    working = advRes.nextState;
    allSnapshots.push(...advRes.snapshots);

    if (working.pendingQualDraws.length > 0) {
      const drawRes = executeAllQualificationDraws(working, true);
      working = drawRes.nextState;
      allNotifs.push(...drawRes.newNotifications);
    }

    allNotifs.push(
      ...advRes.newNotifications,
      ...simRes.newNotifications.filter((n) => n.category === 'CHAMPION' || n.title.includes('Indonesia'))
    );
    steps++;
  }

  return {
    nextState: working,
    simulatedMatches: allMatches,
    snapshots: allSnapshots,
    newNotifications: allNotifs,
    daysSimulated: steps,
  };
}

/**
 * Executes 1 step (or remaining steps) of the visual World Cup 2026 Group Draw.
 * When the 48th team is drawn, automatically generates the 72 staggered Group Stage matches!
 */
export function executeWorldCupDrawStep(
  prevState: TournamentState,
  completeAll = false
): {
  nextState: TournamentState;
  newNotifications: NotificationItem[];
} {
  const state: TournamentState = cloneStateForMutation(prevState);
  if (
    !state.worldCupDraw ||
    (state.phase !== 'WC_DRAW_READY' && state.phase !== 'WC_DRAW_IN_PROGRESS') ||
    state.worldCupDraw.currentStepIndex >= state.worldCupDraw.pendingPlan.length
  ) {
    return { nextState: state, newNotifications: [] };
  }

  const draw = state.worldCupDraw;
  const newNotifications: NotificationItem[] = [];
  const targetEnd = completeAll ? draw.pendingPlan.length : Math.min(draw.pendingPlan.length, draw.currentStepIndex + 1);

  if (draw.currentStepIndex < targetEnd) {
    state.phase = 'WC_DRAW_IN_PROGRESS';
    if (state.worldCupGroups.length === 0) {
      state.worldCupGroups = WORLD_CUP_GROUP_LETTERS.map((letter) =>
        createEmptyGroup(`WC_G_${letter}`, `Grup ${letter}`, 'FIFA', 1, [])
      );
    }
  }

  while (draw.currentStepIndex < targetEnd) {
    const step = draw.pendingPlan[draw.currentStepIndex];
    const group = state.worldCupGroups.find((g) => g.id === step.groupId);
    if (group && !group.teamIds.includes(step.teamId)) {
      group.teamIds.push(step.teamId);
      group.standings.push({
        teamId: step.teamId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        gd: 0,
        points: 0,
      });
    }
    if (!draw.drawnTeamIds.includes(step.teamId)) {
      draw.drawnTeamIds.push(step.teamId);
    }
    draw.lastDrawn = step;
    draw.currentStepIndex += 1;
  }

  if (draw.currentStepIndex >= draw.pendingPlan.length) {
    state.phase = 'WC_GROUP_STAGE';
    const wcStartDay = Math.max(WORLD_CUP_START_DAY, state.currentDay + 4);
    const wcMatches = scheduleGroupMatches(
      state.worldCupGroups,
      wcStartDay,
      'WC_GROUP',
      'FIFA',
      1,
      'Fase Grup Piala Dunia',
      state.teams,
      true,
      false
    );
    const existingIds = new Set(state.matches.map((m) => m.id));
    state.matches.push(...wcMatches.filter((m) => !existingIds.has(m.id)));
    state.currentDay = wcStartDay;
    state.dayMatchesCompleted = false;
    newNotifications.push({
      id: makeId('NOTIF_DRAW_DONE'),
      simDay: state.currentDay,
      title: 'Pengundian Grup Piala Dunia 2026 Selesai!',
      message: `12 Grup (Grup A – Grup L) telah resmi terisi 48 negara peserta. Laga pembuka dimulai ${simDayToIsoDate(wcStartDay)}.`,
      category: 'DRAW',
      createdAt: new Date().toISOString(),
      read: false,
    });
  }

  return { nextState: state, newNotifications };
}
