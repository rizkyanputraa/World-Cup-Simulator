export type Confederation = 'UEFA' | 'CONMEBOL' | 'CAF' | 'AFC' | 'CONCACAF' | 'OFC';

export type PlayerPosition = 'GK' | 'DEF' | 'MID' | 'FWD';

export interface Player {
  id: string;
  teamId: string;
  name: string;
  position: PlayerPosition;
  rating: number; // 55..95
  marketValueEurM: number;
  goals: number;
  assists: number;
  matchesPlayed: number;
  motmCount: number;
  yellowCards: number;
  redCards: number;
  totalRatingPoints: number;
}

export interface Team {
  id: string; // FIFA 3-letter code
  name: string;
  flag: string;
  confederation: Confederation;
  isHost?: boolean;
  fifaPoints: number; // Official start-of-day FIFA points
  pendingPointsDelta: number; // Accumulated during current day, applied on day change
  initialFifaPoints: number;
  rank: number; // Official global rank (1..N)
  previousRank: number;
  marketValueEurM: number; // Total squad market value in € Millions
  stadium: string;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  qualifiedForWorldCup: boolean;
  qualificationNote?: string;
}

export type MatchStage =
  | 'QUAL_AFC'
  | 'QUAL_CAF'
  | 'QUAL_CONCACAF'
  | 'QUAL_CONMEBOL'
  | 'QUAL_OFC'
  | 'QUAL_UEFA'
  | 'INTER_PLAYOFF'
  | 'WC_GROUP'
  | 'WC_R32'
  | 'WC_R16'
  | 'WC_QF'
  | 'WC_SF'
  | 'WC_THIRD'
  | 'WC_FINAL';

export interface MatchEvent {
  minute: number;
  type: 'GOAL' | 'ASSIST' | 'YELLOW' | 'RED' | 'PENALTY_GOAL';
  playerId: string;
  playerName: string;
  teamId: string;
  detail?: string;
}

export interface PlayerMatchStat {
  playerId: string;
  playerName: string;
  teamId: string;
  position: PlayerPosition;
  goals: number;
  assists: number;
  rating: number;
  yellowCard: boolean;
  redCard: boolean;
  isMotm: boolean;
}

export interface Match {
  id: string;
  simDay: number;
  matchDate: string; // ISO YYYY-MM-DD
  kickoffTime: string; // Local kickoff HH:mm
  stage: MatchStage;
  confederation?: Confederation | 'INTER' | 'FIFA';
  roundNumber: number;
  roundName: string;
  groupId?: string;
  tieId?: string;
  leg?: 1 | 2;
  homeTeamId: string;
  awayTeamId: string;
  isNeutralVenue: boolean;
  venueName?: string;
  venueCountry?: string;
  played: boolean;
  homeScore: number | null;
  awayScore: number | null;
  homePenalties?: number | null;
  awayPenalties?: number | null;
  winnerId: string | null; // null for draw in group/league
  importanceCoeff: number; // FIFA I coefficient (25, 50, 60)
  homePointsDelta: number;
  awayPointsDelta: number;
  motmPlayerName?: string;
  events: MatchEvent[];
  playerStats: PlayerMatchStat[];
}

export interface GroupStandingRow {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
}

export interface Group {
  id: string;
  name: string;
  confederation: Confederation | 'FIFA';
  roundNumber: number;
  teamIds: string[];
  standings: GroupStandingRow[];
}

export interface DrawPot {
  potNumber: number;
  teamIds: string[];
}

export interface DrawAssignmentStep {
  teamId: string;
  potNumber: number;
  groupId: string;
  groupName: string;
  slotIndex: number;
}

export type QualificationDrawKind = 'GROUP' | 'KNOCKOUT';

export interface QualificationDrawStep {
  teamId: string;
  potNumber: number;
  targetId: string; // groupId or tieId
  targetName: string; // e.g., 'Grup A' or 'Jalur 1'
  slotIndex: number;
}

export interface PendingQualificationTie {
  tieId: string;
  tieName: string;
  team1Id: string | null;
  team2Id: string | null;
}

export interface PendingQualificationDraw {
  id: string;
  confederation: Confederation | 'INTER';
  roundNumber: number;
  title: string;
  subtitle: string;
  drawKind: QualificationDrawKind;
  groupCount?: number;
  tieCount?: number;
  startDay: number;
  doubleRoundRobin?: boolean;
  isNeutralVenue?: boolean;
  singleMatchKnockout?: boolean;
  knockoutRoundLabel?: string;
  pots: DrawPot[];
  drawnTeamIds: string[];
  pendingPlan: QualificationDrawStep[];
  currentStepIndex: number;
  lastDrawn?: QualificationDrawStep;
  previewGroups?: Group[];
  previewTies?: PendingQualificationTie[];
}

export interface ConfederationConfig {
  confederation: Confederation;
  fullName: string;
  directSlots: number;
  playoffSlots: number;
  hostSlots: number;
  totalRounds: number;
  formatSummary: string;
}

export interface QualificationRoundArchive {
  roundNumber: number;
  roundName: string;
  ruleText: string;
  completed: boolean;
  groups: Group[];
  advancedTeamIds: string[];
  worldCupQualifiedIds: string[];
  playoffQualifiedIds: string[];
  summaryNote?: string;
}

export interface ConfederationState {
  confederation: Confederation;
  currentRound: number;
  totalRounds: number;
  completed: boolean;
  groups: Group[];
  pots: DrawPot[];
  directQualifiedIds: string[];
  playoffQualifiedIds: string[];
  roundDescription: string;
  roundHistory?: Record<number, QualificationRoundArchive>;
}

export interface NotificationItem {
  id: string;
  simDay: number;
  title: string;
  message: string;
  category: 'MATCH_WIN' | 'DRAW' | 'QUALIFICATION' | 'RANKING' | 'CHAMPION';
  createdAt: string;
  read: boolean;
}

export interface RankingSnapshot {
  simDay: number;
  teamId: string;
  rank: number;
  fifaPoints: number;
  delta: number;
}

export type TournamentPhase =
  | 'QUALIFICATION'
  | 'WC_DRAW_READY'
  | 'WC_DRAW_IN_PROGRESS'
  | 'WC_GROUP_STAGE'
  | 'WC_KNOCKOUT'
  | 'COMPLETED';

export interface WorldCupDrawState {
  pots: DrawPot[]; // 4 pots of 12 teams
  drawnTeamIds: string[];
  pendingPlan: DrawAssignmentStep[]; // Pre-solved fair assignment sequence so visual step-by-step draw never deadlocks
  currentStepIndex: number;
  lastDrawn?: DrawAssignmentStep;
}

export interface TournamentState {
  currentDay: number;
  hasStarted: boolean; // Remains false until user clicks "Mulai Pertandingan" on dashboard
  dayMatchesCompleted: boolean;
  phase: TournamentPhase;
  teams: Record<string, Team>;
  players: Record<string, Player[]>; // keyed by teamId
  confederations: Record<Confederation, ConfederationState>;
  interPlayoff: {
    active: boolean;
    completed: boolean;
    teamIds: string[];
    qualifiedIds: string[];
    stageName: string;
  };
  matches: Match[];
  pendingQualDraws: PendingQualificationDraw[];
  worldCupGroups: Group[];
  worldCupDraw: WorldCupDrawState | null;
  championTeamId: string | null;
  runnerUpTeamId: string | null;
  thirdPlaceTeamId: string | null;
}
