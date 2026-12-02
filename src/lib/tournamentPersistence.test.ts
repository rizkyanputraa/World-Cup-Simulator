import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialTournamentState } from '../engine/qualificationSystem.ts';
import {
  buildNewSlotId,
  buildTournamentSlotSummary,
  diffChunks,
  extractPlayerDeltas,
  hydratePlayersWithDeltas,
  isValidSlotId,
  queryInMemoryHistory,
  sanitizeSlotName,
  stripUndefinedDeep,
} from './tournamentPersistence.ts';

test('stripUndefinedDeep removes undefined properties without dropping nulls', () => {
  const input = {
    a: 1,
    b: undefined,
    c: null,
    nested: { x: 'ok', y: undefined },
    list: [{ id: '1', note: undefined }, { id: '2', note: 'win' }],
  };
  const cleaned = stripUndefinedDeep(input) as Record<string, unknown>;
  assert.equal('b' in cleaned, false);
  assert.equal(cleaned.c, null);
  assert.deepEqual(cleaned.nested, { x: 'ok' });
  assert.deepEqual(cleaned.list, [{ id: '1' }, { id: '2', note: 'win' }]);
});

test('extractPlayerDeltas and hydratePlayersWithDeltas round-trip mutated player stats cleanly', () => {
  const { state } = createInitialTournamentState();
  const idnSquad = state.players.IDN;
  assert.ok(idnSquad && idnSquad.length > 0);
  const firstPlayer = idnSquad[0];
  firstPlayer.goals = 3;
  firstPlayer.assists = 2;
  firstPlayer.matchesPlayed = 4;
  firstPlayer.motmCount = 1;
  firstPlayer.yellowCards = 1;
  firstPlayer.totalRatingPoints = 31.2;

  const deltas = extractPlayerDeltas(state.players);
  assert.equal(Object.keys(deltas).length, 1);
  assert.deepEqual(deltas[firstPlayer.id], {
    g: 3,
    a: 2,
    mp: 4,
    motm: 1,
    yc: 1,
    rc: 0,
    trp: 31.2,
  });

  const hydrated = hydratePlayersWithDeltas(deltas);
  const rehydratedPlayer = hydrated.IDN.find((p) => p.id === firstPlayer.id);
  assert.ok(rehydratedPlayer);
  assert.equal(rehydratedPlayer.goals, 3);
  assert.equal(rehydratedPlayer.assists, 2);
  assert.equal(rehydratedPlayer.matchesPlayed, 4);
  assert.equal(rehydratedPlayer.motmCount, 1);
  assert.equal(rehydratedPlayer.yellowCards, 1);
  assert.equal(rehydratedPlayer.totalRatingPoints, 31.2);
});

test('diffChunks identifies only modified chunks and deleted tail chunks on reset', () => {
  const prev = Array.from({ length: 130 }, (_, i) => ({ id: i, val: i }));
  const next = [...prev];
  next[65] = { id: 65, val: 999 };
  next.push({ id: 130, val: 130 });

  const diff = diffChunks(prev, next, 60, 3);
  assert.equal(diff.chunks.length, 3);
  assert.deepEqual(diff.dirtyIndices, [1, 2]);
  assert.deepEqual(diff.deletedIndices, []);

  const resetDiff = diffChunks(prev, [], 60, 3);
  assert.equal(resetDiff.chunks.length, 0);
  assert.deepEqual(resetDiff.dirtyIndices, []);
  assert.deepEqual(resetDiff.deletedIndices, [0, 1, 2]);
});

test('queryInMemoryHistory filters matches and team snapshots accurately', () => {
  const res = queryInMemoryHistory({
    matches: [
      {
        id: 'm1',
        simDay: 1,
        matchDate: '2025-03-17',
        kickoffTime: '19:00',
        stage: 'QUAL_AFC',
        confederation: 'AFC',
        roundNumber: 1,
        roundName: 'Putaran 1 AFC · Leg 1',
        homeTeamId: 'IDN',
        awayTeamId: 'BRU',
        isNeutralVenue: false,
        played: true,
        homeScore: 3,
        awayScore: 0,
        winnerId: 'IDN',
        importanceCoeff: 25,
        homePointsDelta: 5.5,
        awayPointsDelta: -5.5,
        motmPlayerName: 'Marselino Ferdinan',
        events: [],
        playerStats: [],
      },
      {
        id: 'm2',
        simDay: 2,
        matchDate: '2025-03-18',
        kickoffTime: '19:00',
        stage: 'QUAL_CAF',
        confederation: 'CAF',
        roundNumber: 1,
        roundName: 'Putaran 1 CAF',
        homeTeamId: 'SEN',
        awayTeamId: 'EGY',
        isNeutralVenue: false,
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
    ],
    snapshots: [
      { simDay: 0, teamId: 'IDN', rank: 127, fifaPoints: 1130, delta: 0 },
      { simDay: 7, teamId: 'IDN', rank: 125, fifaPoints: 1135.5, delta: 5.5 },
      { simDay: 0, teamId: 'ARG', rank: 1, fifaPoints: 1867, delta: 0 },
    ],
    teamId: 'IDN',
  });

  assert.equal(res.matches.length, 1);
  assert.equal(res.matches[0].id, 'm1');
  assert.equal(res.teamSnapshots.length, 2);
  assert.equal(res.teamSnapshots[1].fifa_points, 1135.5);
});

test('slot persistence helpers sanitize names, build valid unique slot IDs, and summarize slots', () => {
  assert.equal(sanitizeSlotName('  Skenario   Indonesia  2026  '), 'Skenario Indonesia 2026');
  const id1 = buildNewSlotId(['main'], 'Skenario Indonesia!!');
  assert.equal(id1, 'slot_skenario_indonesia');
  assert.equal(isValidSlotId(id1), true);

  const id2 = buildNewSlotId(['main', id1], 'Skenario Indonesia');
  assert.equal(id2, 'slot_skenario_indonesia_2');
  assert.equal(isValidSlotId(id2), true);
  assert.equal(isValidSlotId('bad slot/id'), false);

  const { state } = createInitialTournamentState();
  state.teams.IDN.qualifiedForWorldCup = true;
  state.teams.ARG.qualifiedForWorldCup = true;
  state.championTeamId = 'IDN';
  state.phase = 'COMPLETED';
  const summary = buildTournamentSlotSummary({
    slotId: id1,
    slotName: 'Skenario Indonesia',
    state,
  });
  assert.equal(summary.slotId, id1);
  assert.equal(summary.slotName, 'Skenario Indonesia');
  assert.equal(summary.championTeamId, 'IDN');
  assert.equal(summary.qualifiedCount, 2);
});

test('diffChunks handles sequential rapid match transitions cleanly for create-then-update ordering', () => {
  const mkMatch = (idx: number, played = false) => ({ id: `m_${idx}`, played });
  const initial: Array<{ id: string; played: boolean }> = [];
  const step1 = Array.from({ length: 10 }, (_, i) => mkMatch(i, i === 0));
  const diff1 = diffChunks(initial, step1, 8, 0);
  assert.equal(diff1.chunks.length, 2);
  assert.deepEqual(diff1.dirtyIndices, [0, 1]);

  const step2 = step1.map((m, i) => (i === 1 ? { ...m, played: true } : m));
  const diff2 = diffChunks(step1, step2, 8, diff1.chunks.length);
  assert.equal(diff2.chunks.length, 2);
  assert.deepEqual(diff2.dirtyIndices, [0]);
  assert.deepEqual(diff2.deletedIndices, []);
});

