import test from 'node:test';
import assert from 'node:assert/strict';
import { formatIndonesianDate, getWeekIndex, simDayToIsoDate, WORLD_CUP_START_DAY } from './calendar.ts';
import {
  applyDailyRankingUpdate,
  calculateExpectedScore,
  calculateFifaPointsDelta,
} from './fifaFormula.ts';
import { computeCompositeStrength, createSeededRng, simulateSingleMatch } from './matchSimulator.ts';
import {
  getMatchScheduleContext,
  getQualificationRoundRule,
  resolveKnockoutTieWinnerId,
  resolveSyncedMatchDay,
} from './qualificationRules.ts';
import type { Match } from './types.ts';
import {
  advanceSimulationDay,
  createInitialTournamentState,
  executeAllQualificationDraws,
  executeQualificationDrawStep,
  executeWorldCupDrawStep,
  simulateMatchesForCurrentDay,
} from './qualificationSystem.ts';
import { CONFEDERATION_CONFIGS } from './teamsData.ts';

test('Official FIFA 2026 slot allocation sums to 48 teams without automatic host qualification', () => {
  assert.equal(CONFEDERATION_CONFIGS.CONCACAF.hostSlots, 0);
  assert.equal(CONFEDERATION_CONFIGS.CONCACAF.directSlots, 6);
  const direct = Object.values(CONFEDERATION_CONFIGS).reduce(
    (sum, c) => sum + c.directSlots + c.hostSlots,
    0
  );
  const interPlayoffWinners = 2;
  assert.equal(direct, 46);
  assert.equal(direct + interPlayoffWinners, 48);

  const { state } = createInitialTournamentState();
  assert.equal(state.teams['USA'].qualifiedForWorldCup, false);
  assert.equal(state.teams['CAN'].qualifiedForWorldCup, false);
  assert.equal(state.teams['MEX'].qualifiedForWorldCup, false);
  assert.equal(state.teams['USA'].isHost, false);
});

test('All 210 teams have 11 real players with calibrated Transfermarkt market values', () => {
  const { state } = createInitialTournamentState();
  const teams = Object.values(state.teams);
  assert.equal(teams.length, 210);

  const allPlayerNames = new Set<string>();
  for (const team of teams) {
    const squad = state.players[team.id];
    assert.ok(squad, `Missing squad for ${team.id}`);
    assert.equal(squad.length, 11, `${team.id} should have 11 players`);
    let starterSum = 0;
    for (const p of squad) {
      assert.ok(p.name.trim().length >= 3, `Invalid player name for ${team.id}`);
      assert.ok(!/^Pemain\s+\d+/i.test(p.name), `Synthetic placeholder name detected: ${p.name}`);
      assert.ok(p.marketValueEurM > 0, `Player ${p.name} should have positive market value`);
      starterSum += p.marketValueEurM;
      allPlayerNames.add(p.name);
    }
    assert.ok(
      team.marketValueEurM >= Math.round(starterSum * 10) / 10,
      `${team.id} team value (${team.marketValueEurM}) should be >= starter sum (${starterSum})`
    );
  }

  for (const star of [
    'Kylian Mbappe',
    'Jay Idzes',
    'Lionel Messi',
    'Erling Haaland',
    'Son Heung-min',
    'Titouan Richard',
  ]) {
    assert.ok(allPlayerNames.has(star), `Expected real player ${star} in dataset`);
  }
});

test('Schedules and groups stay hidden until qualification draws are executed, and all matches have venues', () => {
  const { state: initialState } = createInitialTournamentState(() => 0.42);
  assert.equal(initialState.matches.length, 0);
  assert.equal(initialState.worldCupGroups.length, 0);
  assert.equal(initialState.pendingQualDraws.length, 6);
  for (const cs of Object.values(initialState.confederations)) {
    assert.equal(cs.groups.length, 0);
  }

  // Step 1 ball of CAF Group Draw keeps CAF matches unscheduled until draw completes
  const cafStep1 = executeQualificationDrawStep(initialState, 'QDRAW_CAF_R1', false).nextState;
  assert.equal(cafStep1.confederations.CAF.groups.length, 0);
  assert.equal(cafStep1.matches.filter((m) => m.confederation === 'CAF').length, 0);

  // Execute all 6 initial draws -> schedules & groups become populated across staggered FIFA dates
  const { nextState: drawnState } = executeAllQualificationDraws(cafStep1);
  assert.equal(drawnState.pendingQualDraws.length, 0);
  assert.ok(drawnState.matches.length > 0);
  assert.equal(drawnState.confederations.CAF.groups.length, 9);
  assert.equal(drawnState.confederations.UEFA.groups.length, 12);
  assert.equal(drawnState.confederations.CONMEBOL.groups.length, 1);

  assert.equal(simDayToIsoDate(1), '2025-03-17');
  assert.equal(simDayToIsoDate(WORLD_CUP_START_DAY), '2026-06-11');
  assert.ok(formatIndonesianDate(1).includes('17 Maret 2025'));

  const uniqueRound1Dates = new Set(drawnState.matches.map((m) => m.matchDate));
  assert.ok(uniqueRound1Dates.size >= 10, `Expected staggered dates, got ${uniqueRound1Dates.size}`);
  assert.ok(drawnState.matches.every((m) => /^\d{2}:\d{2}$/.test(m.kickoffTime)));
  assert.ok(
    drawnState.matches.every((m) => Boolean(m.venueName?.trim()) && Boolean(m.venueCountry?.trim())),
    'Every qualification match must include stadium name and country'
  );

  // Home & Away two-legged ties remain intact in AFC Round 1
  const afcLeg1 = drawnState.matches.find((m) => m.confederation === 'AFC' && m.roundNumber === 1 && m.leg === 1);
  const afcLeg2 = drawnState.matches.find(
    (m) => m.confederation === 'AFC' && m.roundNumber === 1 && m.leg === 2 && m.tieId === afcLeg1?.tieId
  );
  assert.ok(afcLeg1 && afcLeg2);
  assert.equal(afcLeg1.homeTeamId, afcLeg2.awayTeamId);
  assert.equal(afcLeg1.awayTeamId, afcLeg2.homeTeamId);
  assert.equal(afcLeg1.isNeutralVenue, false);
});

test('FIFA Elo formula calculates expected score, win/draw/loss, shootout, and knockout protection', () => {
  const equalWe = calculateExpectedScore(1500, 1500);
  assert.ok(Math.abs(equalWe - 0.5) < 1e-6);

  const qualWin = calculateFifaPointsDelta({
    homePoints: 1500,
    awayPoints: 1500,
    homeScore: 2,
    awayScore: 1,
    stage: 'QUAL_AFC',
  });
  assert.equal(qualWin.importance, 25);
  assert.equal(qualWin.homeDelta, 12.5);
  assert.equal(qualWin.awayDelta, -12.5);

  const koPen = calculateFifaPointsDelta({
    homePoints: 1600,
    awayPoints: 1600,
    homeScore: 1,
    awayScore: 1,
    homePenalties: 5,
    awayPenalties: 4,
    stage: 'WC_R16',
  });
  assert.equal(koPen.homeDelta, 12.5);
  assert.equal(koPen.awayDelta, 0);

  const finalLoss = calculateFifaPointsDelta({
    homePoints: 1850,
    awayPoints: 1700,
    homeScore: 0,
    awayScore: 2,
    stage: 'WC_FINAL',
  });
  assert.equal(finalLoss.homeDelta, 0);
  assert.ok(finalLoss.awayDelta > 30);
});

test('Composite strength rewards higher FIFA rank, higher market value, and home advantage', () => {
  const { state } = createInitialTournamentState();
  const arg = state.teams['ARG'];
  const idn = state.teams['IDN'];

  assert.ok(computeCompositeStrength(arg, false, true) > computeCompositeStrength(idn, false, true));
  assert.ok(computeCompositeStrength(idn, true, false) > computeCompositeStrength(idn, false, false));
});

test('Weekly FIFA ranking update: points stay locked across days in the same week and commit once week changes', () => {
  const { state: rawState } = createInitialTournamentState(() => 0.42);
  let state = executeAllQualificationDraws(rawState).nextState;
  assert.equal(state.hasStarted, false);
  assert.equal(state.currentDay, 1);
  assert.equal(getWeekIndex(state.currentDay), 1);

  const day1Matches = state.matches.filter((m) => m.simDay === 1);
  assert.ok(day1Matches.length >= 2);
  const firstMatch = day1Matches[0];

  const rng = createSeededRng(12345);
  const singleRes = simulateMatchesForCurrentDay(state, { matchId: firstMatch.id, rng });
  assert.equal(singleRes.simulatedMatches.length, 1);
  assert.equal(singleRes.nextState.hasStarted, true);
  assert.equal(singleRes.nextState.dayMatchesCompleted, false);

  const initialHomePts = singleRes.nextState.teams[firstMatch.homeTeamId].fifaPoints;
  const batchRes = simulateMatchesForCurrentDay(singleRes.nextState, { rng });
  assert.equal(batchRes.nextState.dayMatchesCompleted, true);
  assert.equal(batchRes.nextState.teams[firstMatch.homeTeamId].fifaPoints, initialHomePts);

  // Advance Day 1 -> Day 2 (still inside Week 1!): pendingPointsDelta MUST stay locked (not committed yet!)
  const advDay2 = advanceSimulationDay(batchRes.nextState);
  state = advDay2.nextState;
  assert.equal(getWeekIndex(state.currentDay), 1);
  assert.equal(advDay2.snapshots.length, 0);
  assert.equal(state.teams[firstMatch.homeTeamId].fifaPoints, initialHomePts);
  assert.ok(Object.values(state.teams).some((t) => t.pendingPointsDelta !== 0));

  // Finish remaining matchdays in Week 1 until crossing into Week 2
  let guard = 0;
  let crossedWeekSnapshots = 0;
  while (getWeekIndex(state.currentDay) === 1 && guard < 10) {
    const s = simulateMatchesForCurrentDay(state, { rng });
    const a = advanceSimulationDay(s.nextState, () => 0.42);
    state = a.nextState;
    if (getWeekIndex(state.currentDay) > 1) {
      crossedWeekSnapshots = a.snapshots.length;
    }
    guard++;
  }

  assert.ok(getWeekIndex(state.currentDay) >= 2);
  assert.ok(crossedWeekSnapshots > 0, 'Expected weekly snapshots to be recorded on week change');
  const anyPendingLeft = Object.values(state.teams).some((t) => t.pendingPointsDelta !== 0);
  assert.equal(anyPendingLeft, false);
});

test('Full qualification archives every round, enforces venues, and completes with 48 teams & World Cup champion', () => {
  let { state } = createInitialTournamentState(() => 0.37);
  const rng = createSeededRng(9999);

  let safety = 0;
  while (state.phase === 'QUALIFICATION' && safety < 240) {
    if (state.pendingQualDraws.length > 0) {
      state = executeAllQualificationDraws(state).nextState;
    }
    const simRes = simulateMatchesForCurrentDay(state, { rng });
    const advRes = advanceSimulationDay(simRes.nextState, () => 0.37);
    state = advRes.nextState;
    if (state.pendingQualDraws.length > 0) {
      state = executeAllQualificationDraws(state).nextState;
    }
    safety++;
  }

  assert.equal(state.phase, 'WC_DRAW_READY');
  // Before World Cup Draw starts, groups must stay hidden/empty!
  assert.equal(state.worldCupGroups.length, 0);

  // Verify roundHistory archived all rounds for every confederation
  for (const [conf, expectedRounds] of [
    ['AFC', [1, 2, 3, 4, 5]],
    ['CAF', [1, 2]],
    ['UEFA', [1, 2]],
    ['CONMEBOL', [1]],
    ['CONCACAF', [1, 2, 3]],
    ['OFC', [1, 2, 3]],
  ] as const) {
    const cs = state.confederations[conf];
    for (const r of expectedRounds) {
      const archive = cs.roundHistory?.[r];
      assert.ok(archive, `Missing roundHistory[${r}] for ${conf}`);
      assert.equal(archive.completed, true);
      assert.ok(archive.ruleText.length > 10);
    }
  }
  assert.equal(state.confederations.CONMEBOL.roundHistory?.[1]?.worldCupQualifiedIds.length, 6);
  assert.equal(state.confederations.CONMEBOL.roundHistory?.[1]?.playoffQualifiedIds.length, 1);

  const qualifiedTeams = Object.values(state.teams).filter((t) => t.qualifiedForWorldCup);
  assert.equal(qualifiedTeams.length, 48, `Expected 48 qualified teams, got ${qualifiedTeams.length}`);

  assert.ok(state.worldCupDraw);
  assert.equal(state.worldCupDraw.pots.length, 4);
  assert.equal(state.worldCupDraw.pendingPlan.length, 48);

  const { nextState: drawnState } = executeWorldCupDrawStep(state, true);
  assert.equal(drawnState.phase, 'WC_GROUP_STAGE');
  assert.equal(drawnState.worldCupGroups.length, 12);

  for (const g of drawnState.worldCupGroups) {
    assert.equal(g.teamIds.length, 4);
    const confCounts: Record<string, number> = {};
    for (const tid of g.teamIds) {
      const c = drawnState.teams[tid].confederation;
      confCounts[c] = (confCounts[c] ?? 0) + 1;
    }
    for (const [c, count] of Object.entries(confCounts)) {
      if (c === 'UEFA') {
        assert.ok(count <= 2, `UEFA count in ${g.name} is ${count}`);
      } else {
        assert.ok(count <= 1, `Non-UEFA (${c}) count in ${g.name} is ${count}`);
      }
    }
  }

  const wcGroupMatches = drawnState.matches.filter((m) => m.stage === 'WC_GROUP');
  assert.equal(wcGroupMatches.length, 72);
  const wcGroupDates = new Set(wcGroupMatches.map((m) => m.matchDate));
  assert.ok(wcGroupDates.size >= 6, 'World Cup group matches should span multiple days');

  let wcState = drawnState;
  let wcSafety = 0;
  while (wcState.phase !== 'COMPLETED' && wcSafety < 60) {
    const sRes = simulateMatchesForCurrentDay(wcState, { rng });
    const aRes = advanceSimulationDay(sRes.nextState, () => 0.37);
    wcState = aRes.nextState;
    wcSafety++;
  }

  assert.equal(wcState.phase, 'COMPLETED');
  assert.ok(wcState.championTeamId);
  assert.ok(wcState.runnerUpTeamId);
  assert.ok(wcState.thirdPlaceTeamId);

  // Verify every single match in the full tournament (qual + inter + WC) has stadium & host country
  for (const m of wcState.matches) {
    assert.ok(m.venueName && m.venueName.length > 2, `Missing venueName on ${m.id}`);
    assert.ok(m.venueCountry && m.venueCountry.length > 2, `Missing venueCountry on ${m.id}`);
  }
  const wcFinal = wcState.matches.find((m) => m.stage === 'WC_FINAL');
  assert.ok(wcFinal);
  assert.equal(wcFinal.venueName, 'MetLife Stadium, New York/New Jersey');
  assert.equal(wcFinal.venueCountry, 'Amerika Serikat');

  // Verify schedule context for World Cup group, World Cup Final knockout, and Qualification 2-legged tie
  const wcGroupMatch = wcState.matches.find((m) => m.stage === 'WC_GROUP');
  assert.ok(wcGroupMatch);
  const wcGroupCtx = getMatchScheduleContext(wcGroupMatch, wcState);
  assert.equal(wcGroupCtx?.kind, 'GROUP');
  if (wcGroupCtx?.kind === 'GROUP') {
    assert.ok(wcGroupCtx.groupName.includes('Putaran Final'));
    assert.ok(wcGroupCtx.homePos !== null && wcGroupCtx.homePos >= 1 && wcGroupCtx.homePos <= 4);
    assert.ok(wcGroupCtx.awayPos !== null && wcGroupCtx.awayPos >= 1 && wcGroupCtx.awayPos <= 4);
  }

  const wcFinalCtx = getMatchScheduleContext(wcFinal, wcState);
  assert.equal(wcFinalCtx?.kind, 'KNOCKOUT');
  if (wcFinalCtx?.kind === 'KNOCKOUT') {
    assert.equal(wcFinalCtx.isTwoLegged, false);
    assert.equal(wcFinalCtx.advancingTeamId, wcState.championTeamId);
    assert.ok(wcFinalCtx.advancingNote.includes('Juara Piala Dunia 2026'));
  }

  const afcR1Leg2 = wcState.matches.find(
    (m) => m.confederation === 'AFC' && m.roundNumber === 1 && m.leg === 2
  );
  assert.ok(afcR1Leg2);
  const afcTieCtx = getMatchScheduleContext(afcR1Leg2, wcState);
  assert.equal(afcTieCtx?.kind, 'KNOCKOUT');
  if (afcTieCtx?.kind === 'KNOCKOUT') {
    assert.equal(afcTieCtx.isTwoLegged, true);
    assert.equal(afcTieCtx.leg, 2);
    assert.equal(afcTieCtx.legLabel, 'Leg 2 dari 2');
    assert.ok(afcTieCtx.aggregateLabel?.startsWith('Agregat '));
    assert.ok(afcTieCtx.advancingTeamId);
    assert.ok(afcTieCtx.advancingNote.includes('Putaran 2 AFC'));
  }

  const afcR2Match = wcState.matches.find(
    (m) => m.confederation === 'AFC' && m.roundNumber === 2 && m.groupId
  );
  assert.ok(afcR2Match);
  const afcR2Ctx = getMatchScheduleContext(afcR2Match, wcState);
  assert.equal(afcR2Ctx?.kind, 'GROUP');
  if (afcR2Ctx?.kind === 'GROUP') {
    assert.ok(afcR2Ctx.homePos !== null && afcR2Ctx.homePos >= 1);
    assert.ok(afcR2Ctx.homePoints !== null);
  }
});

test('resolveSyncedMatchDay anchors active rounds to currentDay without jumping to future matchdays', () => {
  // Active AFC R1 has matchdays [1, 2, 6, 7]; when calendar is on Day 3 (19 Mar), stay on Day 3 (not Day 6 / 22 Mar)
  assert.equal(resolveSyncedMatchDay([1, 2, 6, 7], 3, false), 3);
  // Active CAF R1 has matchday 3; returns Day 3
  assert.equal(resolveSyncedMatchDay([1, 2, 3, 6, 7], 3, false), 3);
  // Archived/completed past round jumps to its final matchday
  assert.equal(resolveSyncedMatchDay([1, 2, 6, 7], 50, true), 7);
  // Empty round before draw returns null
  assert.equal(resolveSyncedMatchDay([], 3, false), null);
});

test('Qualification rule metadata covers every confederation round, Inter-Playoff, and FIFA World Cup', () => {
  const checks: Array<[Parameters<typeof getQualificationRoundRule>[0], number]> = [
    ['AFC', 1], ['AFC', 2], ['AFC', 3], ['AFC', 4], ['AFC', 5],
    ['CAF', 1], ['CAF', 2],
    ['CONCACAF', 1], ['CONCACAF', 2], ['CONCACAF', 3],
    ['CONMEBOL', 1],
    ['OFC', 1], ['OFC', 2], ['OFC', 3],
    ['UEFA', 1], ['UEFA', 2],
    ['INTER', 1],
    ['FIFA', 1],
  ];
  for (const [conf, round] of checks) {
    const info = getQualificationRoundRule(conf, round);
    assert.ok(info.title.length > 5, `Empty title for ${conf} R${round}`);
    assert.ok(info.ruleText.length > 15, `Empty ruleText for ${conf} R${round}`);
    assert.ok(info.advancementSummary.length > 5, `Empty advancementSummary for ${conf} R${round}`);
    assert.ok(info.tiebreakerText.length > 5, `Empty tiebreakerText for ${conf} R${round}`);
  }
});

test('applyDailyRankingUpdate updates ranks consistently', () => {
  const { state } = createInitialTournamentState();
  state.teams['IDN'].pendingPointsDelta = 250;
  const { updatedTeams } = applyDailyRankingUpdate(state.teams);
  assert.equal(updatedTeams['IDN'].pendingPointsDelta, 0);
  assert.ok(updatedTeams['IDN'].rank < updatedTeams['IDN'].previousRank);
});

test('Two-legged knockout ties with identical home/away goals resolve via Extra Time or Penalty Shootout', () => {
  const { state: rawState } = createInitialTournamentState(() => 0.42);
  let state = executeAllQualificationDraws(rawState).nextState;

  const afcLeg1 = state.matches.find(
    (m) => m.confederation === 'AFC' && m.roundNumber === 1 && m.leg === 1
  );
  assert.ok(afcLeg1 && afcLeg1.tieId);
  const afcLeg2 = state.matches.find(
    (m) => m.tieId === afcLeg1.tieId && m.leg === 2
  );
  assert.ok(afcLeg2);

  // Force identical Leg 1 score (home 1 - 0 away)
  const playedLeg1: Match = {
    ...afcLeg1,
    played: true,
    homeScore: 1,
    awayScore: 0,
    winnerId: afcLeg1.homeTeamId,
  };

  const homeTeam = state.teams[afcLeg2.homeTeamId];
  const awayTeam = state.teams[afcLeg2.awayTeamId];
  const homeSquad = state.players[homeTeam.id] ?? [];
  const awaySquad = state.players[awayTeam.id] ?? [];

  let sawPenaltyShootout = false;
  let sawExtraTimeGoal = false;

  // Test across multiple seeds: whenever Leg 2 ends in an aggregate + away-goals deadlock,
  // it MUST either break deadlock in ET or record a non-tied Penalty Shootout.
  for (let seed = 1; seed <= 120; seed++) {
    const outcome = simulateSingleMatch(
      afcLeg2,
      homeTeam,
      awayTeam,
      homeSquad,
      awaySquad,
      {
        previousLegMatch: playedLeg1,
        rng: createSeededRng(seed),
      }
    );
    const m2 = outcome.updatedMatch;
    const t1Agg = (playedLeg1.homeScore ?? 0) + (m2.awayScore ?? 0);
    const t2Agg = (playedLeg1.awayScore ?? 0) + (m2.homeScore ?? 0);
    const t1Away = m2.awayScore ?? 0;
    const t2Away = playedLeg1.awayScore ?? 0;

    if (t1Agg === t2Agg && t1Away === t2Away) {
      assert.ok(
        m2.homePenalties != null &&
          m2.awayPenalties != null &&
          m2.homePenalties !== m2.awayPenalties,
        `Seed ${seed}: deadlocked 2-leg tie must be decided by non-tied penalties`
      );
      const expectedPenWinner =
        m2.homePenalties > m2.awayPenalties ? m2.homeTeamId : m2.awayTeamId;
      assert.equal(m2.winnerId, expectedPenWinner);
      sawPenaltyShootout = true;

      // Verify UI/rule helpers resolve the exact penalty winner & label alignment
      const stateWithTie: typeof state = structuredClone(state);
      stateWithTie.matches = stateWithTie.matches.map((m) =>
        m.id === playedLeg1.id ? playedLeg1 : m.id === m2.id ? m2 : m
      );
      assert.equal(resolveKnockoutTieWinnerId(playedLeg1, m2, stateWithTie), expectedPenWinner);
      const ctx = getMatchScheduleContext(m2, stateWithTie);
      assert.equal(ctx?.kind, 'KNOCKOUT');
      if (ctx?.kind === 'KNOCKOUT') {
        assert.equal(ctx.advancingTeamId, expectedPenWinner);
        assert.ok(
          ctx.aggregateLabel?.includes(`(Pen ${m2.awayPenalties}-${m2.homePenalties})`),
          `Expected aggregateLabel to include penalty score, got: ${ctx.aggregateLabel}`
        );
      }
    } else if (m2.homePenalties == null && m2.awayPenalties == null && t1Agg !== t2Agg) {
      sawExtraTimeGoal = true;
    }
  }

  assert.ok(sawPenaltyShootout, 'Expected at least one seed to trigger a 2-leg penalty shootout');
  assert.ok(sawExtraTimeGoal, 'Expected at least one seed to resolve via aggregate difference');
});

test('simulateMatchesForCurrentDay passes Leg 1 context to Leg 2 and advances the shootout winner', () => {
  const { state: rawState } = createInitialTournamentState(() => 0.42);
  let state = executeAllQualificationDraws(rawState).nextState;

  const afcLeg1 = state.matches.find(
    (m) => m.confederation === 'AFC' && m.roundNumber === 1 && m.leg === 1
  );
  assert.ok(afcLeg1 && afcLeg1.tieId);
  const afcLeg2 = state.matches.find(
    (m) => m.tieId === afcLeg1.tieId && m.leg === 2
  );
  assert.ok(afcLeg2);

  // Put Leg 1 as 1-0 and move currentDay to Leg 2's simDay so simulateMatchesForCurrentDay runs Leg 2
  state = {
    ...state,
    currentDay: afcLeg2.simDay,
    matches: state.matches.map((m) =>
      m.id === afcLeg1.id
        ? { ...m, played: true, homeScore: 1, awayScore: 0, winnerId: m.homeTeamId }
        : m
    ),
  };

  // Find a seed where simulateMatchesForCurrentDay triggers penalties on afcLeg2
  let foundPenMatch: Match | undefined;
  let stateAfterSim = state;
  for (let seed = 1; seed <= 150; seed++) {
    const res = simulateMatchesForCurrentDay(state, {
      matchId: afcLeg2.id,
      rng: createSeededRng(seed),
    });
    const m2 = res.simulatedMatches.find((m) => m.id === afcLeg2.id);
    if (m2 && m2.homePenalties != null && m2.awayPenalties != null) {
      foundPenMatch = m2;
      stateAfterSim = res.nextState;
      break;
    }
  }

  assert.ok(foundPenMatch, 'Expected simulateMatchesForCurrentDay to produce a Leg 2 penalty shootout');
  const expectedWinner =
    foundPenMatch.homePenalties! > foundPenMatch.awayPenalties!
      ? foundPenMatch.homeTeamId
      : foundPenMatch.awayTeamId;
  assert.equal(resolveKnockoutTieWinnerId(
    stateAfterSim.matches.find((m) => m.id === afcLeg1.id)!,
    foundPenMatch,
    stateAfterSim
  ), expectedWinner);
});
