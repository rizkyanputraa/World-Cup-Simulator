import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHallOfFameEditionKey,
  buildHallOfFameEntry,
  computeTournamentAwards,
} from './awards.ts';
import { createInitialTournamentState } from './qualificationSystem.ts';
import type { Match } from './types.ts';

function makePlayedMatch(params: {
  id: string;
  simDay: number;
  stage: Match['stage'];
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  playerStats: Match['playerStats'];
}): Match {
  return {
    id: params.id,
    simDay: params.simDay,
    matchDate: '2026-06-15',
    kickoffTime: '20:00',
    stage: params.stage,
    confederation: params.stage.startsWith('WC_') ? 'FIFA' : 'AFC',
    roundNumber: 1,
    roundName: params.stage,
    homeTeamId: params.homeTeamId,
    awayTeamId: params.awayTeamId,
    isNeutralVenue: params.stage.startsWith('WC_'),
    played: true,
    homeScore: params.homeScore,
    awayScore: params.awayScore,
    winnerId:
      params.homeScore > params.awayScore
        ? params.homeTeamId
        : params.awayScore > params.homeScore
          ? params.awayTeamId
          : null,
    importanceCoeff: params.stage.startsWith('WC_') ? 50 : 25,
    homePointsDelta: 5,
    awayPointsDelta: -5,
    motmPlayerName: params.playerStats.find((s) => s.isMotm)?.playerName,
    events: [],
    playerStats: params.playerStats,
  };
}

test('computeTournamentAwards separates ALL, QUALIFICATION, and WORLD_CUP scopes accurately', () => {
  const { state } = createInitialTournamentState();
  const idnP1 = state.players.IDN[0];
  const idnP2 = state.players.IDN[1];
  const argP1 = state.players.ARG[0];
  const argP2 = state.players.ARG[1];

  const qualMatch = makePlayedMatch({
    id: 'qual_1',
    simDay: 5,
    stage: 'QUAL_AFC',
    homeTeamId: 'IDN',
    awayTeamId: 'BRU',
    homeScore: 4,
    awayScore: 0,
    playerStats: [
      {
        playerId: idnP1.id,
        playerName: idnP1.name,
        teamId: 'IDN',
        position: idnP1.position,
        goals: 4,
        assists: 0,
        rating: 9.5,
        yellowCard: false,
        redCard: false,
        isMotm: true,
      },
      {
        playerId: idnP2.id,
        playerName: idnP2.name,
        teamId: 'IDN',
        position: idnP2.position,
        goals: 0,
        assists: 3,
        rating: 8.4,
        yellowCard: true,
        redCard: false,
        isMotm: false,
      },
    ],
  });

  const wcMatch1 = makePlayedMatch({
    id: 'wc_1',
    simDay: 450,
    stage: 'WC_GROUP',
    homeTeamId: 'ARG',
    awayTeamId: 'IDN',
    homeScore: 3,
    awayScore: 1,
    playerStats: [
      {
        playerId: argP1.id,
        playerName: argP1.name,
        teamId: 'ARG',
        position: argP1.position,
        goals: 2,
        assists: 1,
        rating: 9.2,
        yellowCard: false,
        redCard: false,
        isMotm: true,
      },
      {
        playerId: argP2.id,
        playerName: argP2.name,
        teamId: 'ARG',
        position: argP2.position,
        goals: 1,
        assists: 2,
        rating: 8.8,
        yellowCard: false,
        redCard: false,
        isMotm: false,
      },
      {
        playerId: idnP1.id,
        playerName: idnP1.name,
        teamId: 'IDN',
        position: idnP1.position,
        goals: 1,
        assists: 0,
        rating: 7.4,
        yellowCard: true,
        redCard: false,
        isMotm: false,
      },
    ],
  });

  const wcMatch2 = makePlayedMatch({
    id: 'wc_2',
    simDay: 455,
    stage: 'WC_FINAL',
    homeTeamId: 'ARG',
    awayTeamId: 'BRA',
    homeScore: 2,
    awayScore: 1,
    playerStats: [
      {
        playerId: argP1.id,
        playerName: argP1.name,
        teamId: 'ARG',
        position: argP1.position,
        goals: 1,
        assists: 0,
        rating: 9.4,
        yellowCard: false,
        redCard: false,
        isMotm: true,
      },
      {
        playerId: argP2.id,
        playerName: argP2.name,
        teamId: 'ARG',
        position: argP2.position,
        goals: 1,
        assists: 2,
        rating: 8.9,
        yellowCard: false,
        redCard: true,
        isMotm: false,
      },
    ],
  });

  state.matches = [qualMatch, wcMatch1, wcMatch2];

  const allAwards = computeTournamentAwards(state, 'ALL');
  assert.equal(allAwards.totalPlayedMatches, 3);
  assert.equal(allAwards.goldenBoot?.playerId, idnP1.id);
  assert.equal(allAwards.goldenBoot?.goals, 5); // 4 in qual + 1 in WC
  assert.equal(allAwards.topAssist?.playerId, argP2.id);
  assert.equal(allAwards.topAssist?.assists, 4);
  assert.equal(allAwards.bestPlayer?.playerId, argP1.id);
  assert.equal(allAwards.bestPlayer?.avgRating, 9.3);

  const qualAwards = computeTournamentAwards(state, 'QUALIFICATION');
  assert.equal(qualAwards.totalPlayedMatches, 1);
  assert.equal(qualAwards.goldenBoot?.playerId, idnP1.id);
  assert.equal(qualAwards.goldenBoot?.goals, 4);
  assert.equal(qualAwards.topAssist?.playerId, idnP2.id);
  assert.equal(qualAwards.topAssist?.assists, 3);

  const wcAwards = computeTournamentAwards(state, 'WORLD_CUP');
  assert.equal(wcAwards.totalPlayedMatches, 2);
  assert.equal(wcAwards.goldenBoot?.playerId, argP1.id);
  assert.equal(wcAwards.goldenBoot?.goals, 3);
  assert.equal(wcAwards.topAssist?.playerId, argP2.id);
  assert.equal(wcAwards.topAssist?.assists, 4);
  assert.equal(wcAwards.bestPlayer?.playerId, argP1.id);
  assert.equal(wcAwards.leaderboardByCards[0]?.playerId, argP2.id);
  assert.equal(wcAwards.leaderboardByCards[0]?.redCards, 1);
});

test('computeTournamentAwards returns empty winners gracefully before any matches are played', () => {
  const { state } = createInitialTournamentState();
  const empty = computeTournamentAwards(state, 'ALL');
  assert.equal(empty.totalPlayedMatches, 0);
  assert.equal(empty.goldenBoot, null);
  assert.equal(empty.topAssist, null);
  assert.equal(empty.bestPlayer, null);
  assert.equal(empty.allPlayers.length, 0);
});

test('buildHallOfFameEntry extracts completed champion, podium, and World Cup awards', () => {
  const { state } = createInitialTournamentState();
  const argP1 = state.players.ARG[0];
  const argP2 = state.players.ARG[1];
  state.phase = 'COMPLETED';
  state.currentDay = 485;
  state.championTeamId = 'ARG';
  state.runnerUpTeamId = 'FRA';
  state.thirdPlaceTeamId = 'BRA';
  state.matches = [
    makePlayedMatch({
      id: 'wc_final',
      simDay: 485,
      stage: 'WC_FINAL',
      homeTeamId: 'ARG',
      awayTeamId: 'FRA',
      homeScore: 2,
      awayScore: 1,
      playerStats: [
        {
          playerId: argP1.id,
          playerName: argP1.name,
          teamId: 'ARG',
          position: argP1.position,
          goals: 2,
          assists: 0,
          rating: 9.6,
          yellowCard: false,
          redCard: false,
          isMotm: true,
        },
        {
          playerId: argP2.id,
          playerName: argP2.name,
          teamId: 'ARG',
          position: argP2.position,
          goals: 0,
          assists: 2,
          rating: 8.7,
          yellowCard: false,
          redCard: false,
          isMotm: false,
        },
      ],
    }),
  ];

  const key = buildHallOfFameEditionKey('main', state);
  assert.equal(key, 'main_485_ARG_1');

  const entry = buildHallOfFameEntry({
    id: `hof_${key}`,
    slotId: 'main',
    slotName: '  Karier Utama  ',
    state,
    createdAt: '2026-07-19T00:00:00.000Z',
  });

  assert.ok(entry);
  assert.equal(entry.slotName, 'Karier Utama');
  assert.equal(entry.championTeamId, 'ARG');
  assert.equal(entry.runnerUpTeamId, 'FRA');
  assert.equal(entry.thirdPlaceTeamId, 'BRA');
  assert.equal(entry.goldenBoot?.playerId, argP1.id);
  assert.equal(entry.goldenBoot?.value, 2);
  assert.equal(entry.topAssist?.playerId, argP2.id);
  assert.equal(entry.topAssist?.value, 2);
  assert.equal(entry.bestPlayer?.playerId, argP1.id);
  assert.equal(entry.bestPlayer?.value, 9.6);
});
