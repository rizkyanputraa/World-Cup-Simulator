import type {
  Confederation,
  Group,
  GroupStandingRow,
  Match,
  MatchStage,
  Team,
  TournamentState,
} from './types.ts';

export interface QualificationRoundRuleInfo {
  title: string;
  format: 'GROUP' | 'KNOCKOUT' | 'LEAGUE';
  ruleText: string;
  advancementSummary: string;
  tiebreakerText: string;
}

export interface GroupMatchContext {
  kind: 'GROUP';
  groupName: string;
  homePos: number | null;
  homePoints: number | null;
  homePlayed: number | null;
  homeGd: number | null;
  awayPos: number | null;
  awayPoints: number | null;
  awayPlayed: number | null;
  awayGd: number | null;
}

export interface KnockoutMatchContext {
  kind: 'KNOCKOUT';
  isTwoLegged: boolean;
  leg: 1 | 2 | null;
  legLabel: string;
  targetRoundLabel: string;
  aggregateLabel: string | null;
  advancingTeamId: string | null;
  advancingNote: string;
}

export type MatchScheduleContext = GroupMatchContext | KnockoutMatchContext | null;

export interface StadiumVenue {
  venueName: string;
  venueCountry: string;
}

export const WORLD_CUP_2026_VENUES: StadiumVenue[] = [
  { venueName: 'Estadio Azteca, Mexico City', venueCountry: 'Meksiko' },
  { venueName: 'MetLife Stadium, New York/New Jersey', venueCountry: 'Amerika Serikat' },
  { venueName: 'SoFi Stadium, Los Angeles', venueCountry: 'Amerika Serikat' },
  { venueName: 'AT&T Stadium, Dallas', venueCountry: 'Amerika Serikat' },
  { venueName: 'Hard Rock Stadium, Miami', venueCountry: 'Amerika Serikat' },
  { venueName: 'BMO Field, Toronto', venueCountry: 'Kanada' },
  { venueName: 'BC Place, Vancouver', venueCountry: 'Kanada' },
  { venueName: 'Mercedes-Benz Stadium, Atlanta', venueCountry: 'Amerika Serikat' },
  { venueName: 'Lumen Field, Seattle', venueCountry: 'Amerika Serikat' },
  { venueName: 'NRG Stadium, Houston', venueCountry: 'Amerika Serikat' },
  { venueName: 'Lincoln Financial Field, Philadelphia', venueCountry: 'Amerika Serikat' },
  { venueName: 'Arrowhead Stadium, Kansas City', venueCountry: 'Amerika Serikat' },
  { venueName: 'Gillette Stadium, Boston', venueCountry: 'Amerika Serikat' },
  { venueName: 'Levi’s Stadium, San Francisco Bay Area', venueCountry: 'Amerika Serikat' },
  { venueName: 'Estadio BBVA, Monterrey', venueCountry: 'Meksiko' },
  { venueName: 'Estadio Akron, Guadalajara', venueCountry: 'Meksiko' },
];

export const NEUTRAL_INTER_PLAYOFF_VENUES: StadiumVenue[] = [
  { venueName: 'Estadio BBVA, Monterrey', venueCountry: 'Meksiko' },
  { venueName: 'Estadio Akron, Guadalajara', venueCountry: 'Meksiko' },
];

export const NEUTRAL_AFC_R4_VENUES: StadiumVenue[] = [
  { venueName: 'Lusail Stadium, Lusail', venueCountry: 'Qatar' },
  { venueName: 'King Abdullah Sports City, Jeddah', venueCountry: 'Arab Saudi' },
];

export const NEUTRAL_OFC_R1_VENUES: StadiumVenue[] = [
  { venueName: 'Eden Park, Auckland', venueCountry: 'Selandia Baru' },
  { venueName: 'HFC Bank Stadium, Suva', venueCountry: 'Fiji' },
];

export function resolveMatchVenue(params: {
  stage: MatchStage;
  confederation?: Confederation | 'INTER' | 'FIFA';
  isNeutralVenue: boolean;
  homeTeamId: string;
  teams: Record<string, Team>;
  matchIndex?: number;
}): StadiumVenue {
  const { stage, confederation, isNeutralVenue, homeTeamId, teams, matchIndex = 0 } = params;

  if (!isNeutralVenue) {
    const home = teams[homeTeamId];
    return {
      venueName: home?.stadium ?? 'Stadion Nasional',
      venueCountry: home?.name ?? homeTeamId,
    };
  }

  if (stage === 'WC_FINAL') {
    return { venueName: 'MetLife Stadium, New York/New Jersey', venueCountry: 'Amerika Serikat' };
  }
  if (stage === 'WC_THIRD') {
    return { venueName: 'Hard Rock Stadium, Miami', venueCountry: 'Amerika Serikat' };
  }
  if (stage === 'WC_SF') {
    return matchIndex % 2 === 0
      ? { venueName: 'AT&T Stadium, Dallas', venueCountry: 'Amerika Serikat' }
      : { venueName: 'Mercedes-Benz Stadium, Atlanta', venueCountry: 'Amerika Serikat' };
  }
  if (stage.startsWith('WC_')) {
    return WORLD_CUP_2026_VENUES[matchIndex % WORLD_CUP_2026_VENUES.length];
  }
  if (stage === 'INTER_PLAYOFF' || confederation === 'INTER') {
    return NEUTRAL_INTER_PLAYOFF_VENUES[matchIndex % NEUTRAL_INTER_PLAYOFF_VENUES.length];
  }
  if (confederation === 'AFC') {
    return NEUTRAL_AFC_R4_VENUES[matchIndex % NEUTRAL_AFC_R4_VENUES.length];
  }
  if (confederation === 'OFC') {
    return NEUTRAL_OFC_R1_VENUES[matchIndex % NEUTRAL_OFC_R1_VENUES.length];
  }

  return WORLD_CUP_2026_VENUES[matchIndex % WORLD_CUP_2026_VENUES.length];
}

export function getMatchVenueDisplay(match: Match, teams: Record<string, Team>): StadiumVenue {
  if (match.venueName && match.venueCountry) {
    return { venueName: match.venueName, venueCountry: match.venueCountry };
  }
  return resolveMatchVenue({
    stage: match.stage,
    confederation: match.confederation,
    isNeutralVenue: match.isNeutralVenue,
    homeTeamId: match.homeTeamId,
    teams,
    matchIndex: Math.abs(match.simDay + match.roundNumber),
  });
}

export function getQualificationRoundRule(
  confederation: Confederation | 'INTER' | 'FIFA',
  roundNumber: number
): QualificationRoundRuleInfo {
  const tiebreakGroup =
    'Penentuan peringkat grup: Poin -> Selisih Gol (SG) -> Produktivitas Gol (GF) -> Poin FIFA.';
  const tiebreakTwoLeg =
    'Format 2 Leg (Kandang & Tandang): Lolos berdasarkan skor agregat; jika imbang ditentukan gol tandang lalu adu penalti.';

  if (confederation === 'AFC') {
    switch (roundNumber) {
      case 1:
        return {
          title: 'Putaran 1 AFC · Sistem Gugur (20 Tim)',
          format: 'KNOCKOUT',
          ruleText:
            '20 tim peringkat terbawah AFC (peringkat 27–46) bertanding dalam 10 pasang laga kandang & tandang. 10 pemenang agregat lolos ke Putaran 2 bergabung dengan 26 unggulan teratas.',
          advancementSummary: '10 pemenang agregat lolos ke Putaran 2 AFC',
          tiebreakerText: tiebreakTwoLeg,
        };
      case 2:
        return {
          title: 'Putaran 2 AFC · Fase Grup (9 Grup x 4 Tim)',
          format: 'GROUP',
          ruleText:
            '36 tim dibagi ke 9 grup (kandang & tandang). Peringkat 1 dan 2 di setiap grup (18 tim) lolos ke Putaran 3. Peringkat 3 & 4 gugur.',
          advancementSummary: 'Top 2 tiap grup (18 tim) lolos ke Putaran 3 AFC',
          tiebreakerText: tiebreakGroup,
        };
      case 3:
        return {
          title: 'Putaran 3 AFC · Fase Grup Final (3 Grup x 6 Tim)',
          format: 'GROUP',
          ruleText:
            '18 tim dibagi ke 3 grup (kandang & tandang). Juara grup dan runner-up tiap grup (6 tim) Lolos Langsung ke Piala Dunia 2026! Peringkat 3 & 4 (6 tim) berlanjut ke Putaran 4.',
          advancementSummary: 'Posisi 1–2 Lolos Piala Dunia (6 tim) · Posisi 3–4 ke Putaran 4',
          tiebreakerText: tiebreakGroup,
        };
      case 4:
        return {
          title: 'Putaran 4 AFC · Mini-Turnamen Grup (2 Grup x 3 Tim)',
          format: 'GROUP',
          ruleText:
            '6 tim bermain dalam 2 grup berisi 3 tim di tempat netral (round-robin 1 leg). Juara masing-masing grup (2 tim) Lolos Langsung ke Piala Dunia 2026. Runner-up grup melaju ke Putaran 5.',
          advancementSummary: 'Posisi 1 Lolos Piala Dunia (2 tim) · Posisi 2 ke Putaran 5',
          tiebreakerText: tiebreakGroup,
        };
      default:
        return {
          title: 'Putaran 5 AFC · Play-off Konfederasi (2 Tim)',
          format: 'KNOCKOUT',
          ruleText:
            '2 runner-up dari Putaran 4 bertanding 2 leg kandang & tandang. Pemenang agregat mewakili AFC di Play-off Antarkonfederasi.',
          advancementSummary: '1 pemenang lolos ke Play-off Antarkonfederasi',
          tiebreakerText: tiebreakTwoLeg,
        };
    }
  }

  if (confederation === 'CAF') {
    if (roundNumber === 1) {
      return {
        title: 'Putaran 1 CAF · Fase Grup (9 Grup x 6 Tim)',
        format: 'GROUP',
        ruleText:
          '54 tim Afrika dibagi menjadi 9 grup (kandang & tandang). 9 juara grup Lolos Langsung ke Piala Dunia 2026. 4 runner-up terbaik lintas grup berlanjut ke Putaran 2 Play-off CAF.',
        advancementSummary: 'Posisi 1 Lolos Piala Dunia (9 tim) · 4 Runner-up Terbaik ke Putaran 2',
        tiebreakerText: tiebreakGroup,
      };
    }
    return {
      title: 'Putaran 2 CAF · Play-off Runner-up (4 Tim)',
      format: 'KNOCKOUT',
      ruleText:
        '4 runner-up terbaik bertanding di Semifinal & Final 2 leg kandang-tandang. Pemenang Final Play-off CAF lolos mewakili Afrika di Play-off Antarkonfederasi.',
      advancementSummary: '1 pemenang Final lolos ke Play-off Antarkonfederasi',
      tiebreakerText: tiebreakTwoLeg,
    };
  }

  if (confederation === 'CONCACAF') {
    if (roundNumber === 1) {
      return {
        title: 'Putaran 1 CONCACAF · Sistem Gugur (10 Tim)',
        format: 'KNOCKOUT',
        ruleText:
          '10 tim peringkat terbawah CONCACAF bertanding dalam 5 pasang laga 2 leg. 5 pemenang agregat melaju ke Putaran 2 bergabung dengan 25 unggulan teratas.',
        advancementSummary: '5 pemenang agregat lolos ke Putaran 2 CONCACAF',
        tiebreakerText: tiebreakTwoLeg,
      };
    }
    if (roundNumber === 2) {
      return {
        title: 'Putaran 2 CONCACAF · Fase Grup (6 Grup x 5 Tim)',
        format: 'GROUP',
        ruleText:
          '30 tim dibagi ke 6 grup. Peringkat 1 dan 2 di setiap grup (12 tim) melaju ke Putaran 3 Final. Peringkat 3–5 gugur.',
        advancementSummary: 'Top 2 tiap grup (12 tim) lolos ke Putaran 3 CONCACAF',
        tiebreakerText: tiebreakGroup,
      };
    }
    return {
      title: 'Putaran 3 CONCACAF · Fase Grup Final (3 Grup x 4 Tim)',
      format: 'GROUP',
      ruleText:
        '12 tim dibagi ke 3 grup (kandang & tandang). Peringkat 1 & 2 di tiap grup (6 tim) Lolos Langsung ke Piala Dunia 2026. 2 tim peringkat ketiga terbaik melaju ke Play-off Antarkonfederasi.',
      advancementSummary: 'Posisi 1–2 Lolos Piala Dunia (6 tim) · 2 Peringkat 3 Terbaik ke Inter-Playoff',
      tiebreakerText: tiebreakGroup,
    };
  }

  if (confederation === 'CONMEBOL') {
    return {
      title: 'Kualifikasi CONMEBOL · Liga Tunggal (10 Tim · 18 Pekan)',
      format: 'LEAGUE',
      ruleText:
        'Seluruh 10 negara Amerika Selatan bertanding dalam format liga tunggal kandang & tandang. Peringkat 1–6 klasemen akhir Lolos Langsung ke Piala Dunia 2026, sedangkan peringkat 7 melaju ke Play-off Antarkonfederasi.',
      advancementSummary: 'Peringkat 1–6 Lolos Piala Dunia · Peringkat 7 ke Inter-Playoff',
      tiebreakerText: tiebreakGroup,
    };
  }

  if (confederation === 'OFC') {
    if (roundNumber === 1) {
      return {
        title: 'Putaran 1 OFC · Mini-Turnamen Gugur (4 Tim)',
        format: 'KNOCKOUT',
        ruleText:
          '4 tim terbawah Oseania memainkan 2 Semifinal dan 1 Final sistem gugur tunggal di tempat netral. Juara Final lolos ke Putaran 2 bergabung dengan 7 unggulan OFC.',
        advancementSummary: '1 juara Final lolos ke Putaran 2 OFC',
        tiebreakerText: 'Sistem gugur tunggal 1 pertandingan: perpanjangan waktu & adu penalti jika imbang.',
      };
    }
    if (roundNumber === 2) {
      return {
        title: 'Putaran 2 OFC · Fase Grup (2 Grup x 4 Tim)',
        format: 'GROUP',
        ruleText:
          '8 tim dibagi ke 2 grup (kandang & tandang). Peringkat 1 dan 2 tiap grup (4 tim) melaju ke Putaran 3 Semifinal & Final OFC.',
        advancementSummary: 'Top 2 tiap grup (4 tim) lolos ke Putaran 3 OFC',
        tiebreakerText: tiebreakGroup,
      };
    }
    return {
      title: 'Putaran 3 OFC · Semifinal & Final (4 Tim)',
      format: 'KNOCKOUT',
      ruleText:
        '4 tim bertanding di Semifinal & Final kandang-tandang. Juara Final Lolos Langsung ke Piala Dunia 2026, sementara runner-up (kalah di Final) melaju ke Play-off Antarkonfederasi.',
      advancementSummary: 'Juara Lolos Piala Dunia (1 tim) · Runner-up ke Inter-Playoff',
      tiebreakerText: tiebreakTwoLeg,
    };
  }

  if (confederation === 'UEFA') {
    if (roundNumber === 1) {
      return {
        title: 'Putaran 1 UEFA · Fase Grup (12 Grup)',
        format: 'GROUP',
        ruleText:
          '54 tim Eropa dibagi ke 12 grup (kandang & tandang). 12 juara grup Lolos Langsung ke Piala Dunia 2026. 12 runner-up grup + 4 tim peringkat FIFA tertinggi tersisa melaju ke Putaran 2 Play-off UEFA.',
        advancementSummary: 'Posisi 1 Lolos Piala Dunia (12 tim) · Posisi 2 (+4 FIFA Rank) ke Play-off UEFA',
        tiebreakerText: tiebreakGroup,
      };
    }
    return {
      title: 'Putaran 2 UEFA · Play-off 4 Jalur (16 Tim)',
      format: 'KNOCKOUT',
      ruleText:
        '16 tim diundi ke dalam 4 Jalur (A, B, C, D). Setiap jalur terdiri dari 2 Semifinal dan 1 Final sistem gugur 2 leg. 4 juara jalur Lolos Langsung ke Piala Dunia 2026.',
      advancementSummary: '4 juara Jalur A–D Lolos ke Piala Dunia 2026',
      tiebreakerText: tiebreakTwoLeg,
    };
  }

  if (confederation === 'INTER') {
    return {
      title: 'Play-off Antarkonfederasi FIFA (6 Tim -> 2 Tiket)',
      format: 'KNOCKOUT',
      ruleText:
        'Diikuti 6 tim wakil konfederasi (1 AFC, 1 CAF, 2 CONCACAF, 1 CONMEBOL, 1 OFC). 2 tim berperingkat FIFA tertinggi langsung lolos ke Final Jalur 1 & 2; peringkat 3–6 berhadapan di 2 laga Semifinal tunggal di tempat netral. Pemenang 2 partai Final Lolos ke Piala Dunia 2026.',
      advancementSummary: '2 pemenang Final Jalur 1 & 2 Lolos ke Piala Dunia 2026',
      tiebreakerText: 'Sistem gugur tunggal di tempat netral (Meksiko): perpanjangan waktu & adu penalti jika imbang.',
    };
  }

  return {
    title: 'Putaran Final Piala Dunia FIFA 2026 (48 Tim)',
    format: 'GROUP',
    ruleText:
      '48 negara dibagi menjadi 12 grup (Grup A–L). Peringkat 1 & 2 tiap grup (24 tim) ditambah 8 tim peringkat ketiga terbaik (total 32 tim) lolos ke Babak 32 Besar fase gugur hingga Final.',
    advancementSummary: 'Top 2 tiap grup (24 tim) + 8 Peringkat 3 Terbaik lolos ke 32 Besar',
    tiebreakerText: tiebreakGroup,
  };
}

/**
 * Keeps matchday filter tabs synchronized with the simulation calendar day.
 * Completed/archived rounds default to their final matchday; active rounds always anchor to `currentDay`
 * instead of jumping ahead into future scheduled matchdays.
 */
export function resolveSyncedMatchDay(
  matchDays: number[],
  currentDay: number,
  isCompletedOrArchived: boolean
): number | null {
  if (matchDays.length === 0) return null;
  if (isCompletedOrArchived) {
    return matchDays[matchDays.length - 1];
  }
  return currentDay;
}

function sortStandingsForContext(
  rows: GroupStandingRow[],
  teams: Record<string, Team>
): GroupStandingRow[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return (teams[b.teamId]?.fifaPoints ?? 0) - (teams[a.teamId]?.fifaPoints ?? 0);
  });
}

function resolveGroupForMatch(match: Match, state: TournamentState): Group | undefined {
  if (!match.groupId) return undefined;
  if (match.stage === 'WC_GROUP') {
    return state.worldCupGroups.find((g) => g.id === match.groupId);
  }
  const conf = match.confederation;
  if (!conf || conf === 'INTER' || conf === 'FIFA') return undefined;
  const cs = state.confederations[conf];
  if (!cs) return undefined;
  return (
    cs.groups.find((g) => g.id === match.groupId) ??
    cs.roundHistory?.[match.roundNumber]?.groups.find((g) => g.id === match.groupId)
  );
}

function resolveKnockoutTargetLabel(match: Match): string {
  switch (match.stage) {
    case 'WC_R32':
      return '16 Besar Piala Dunia';
    case 'WC_R16':
      return 'Perempat Final Piala Dunia';
    case 'WC_QF':
      return 'Semifinal Piala Dunia';
    case 'WC_SF':
      return 'Final Piala Dunia 2026';
    case 'WC_THIRD':
      return 'Peringkat ke-3 Piala Dunia 2026';
    case 'WC_FINAL':
      return 'Juara Piala Dunia FIFA 2026';
    case 'INTER_PLAYOFF':
      return match.roundName.includes('Final') ? 'Piala Dunia 2026' : 'Final Play-off Antarkonfederasi';
    case 'QUAL_AFC':
      return match.roundNumber === 1 ? 'Putaran 2 AFC' : 'Play-off Antarkonfederasi';
    case 'QUAL_CAF':
      return match.roundName.includes('Final') ? 'Play-off Antarkonfederasi' : 'Final Play-off CAF';
    case 'QUAL_CONCACAF':
      return 'Putaran 2 CONCACAF';
    case 'QUAL_OFC':
      if (match.roundNumber === 1) {
        return match.roundName.includes('Final') ? 'Putaran 2 OFC' : 'Final Putaran 1 OFC';
      }
      return match.roundName.includes('Final') ? 'Piala Dunia 2026' : 'Final Putaran 3 OFC';
    case 'QUAL_UEFA':
      return match.roundName.includes('Final') ? 'Piala Dunia 2026' : 'Final Jalur Play-off UEFA';
    default:
      return 'Babak Selanjutnya';
  }
}

export function resolveKnockoutTieWinnerId(
  leg1: Match,
  leg2: Match,
  state: TournamentState
): string | null {
  if (!leg1.played || !leg2.played) return null;

  const t1 = leg1.homeTeamId;
  const t2 = leg1.awayTeamId;
  const t1Agg = (leg1.homeScore ?? 0) + (leg2.awayScore ?? 0);
  const t2Agg = (leg1.awayScore ?? 0) + (leg2.homeScore ?? 0);

  if (t1Agg > t2Agg) return t1;
  if (t2Agg > t1Agg) return t2;

  const t1Away = leg2.awayScore ?? 0;
  const t2Away = leg1.awayScore ?? 0;
  if (t1Away > t2Away) return t1;
  if (t2Away > t1Away) return t2;

  if (
    leg2.homePenalties != null &&
    leg2.awayPenalties != null &&
    leg2.homePenalties !== leg2.awayPenalties
  ) {
    return leg2.homePenalties > leg2.awayPenalties ? leg2.homeTeamId : leg2.awayTeamId;
  }

  const conf = leg1.confederation;
  if (conf && conf !== 'INTER' && conf !== 'FIFA') {
    const cs = state.confederations[conf];
    const archive = cs?.roundHistory?.[leg1.roundNumber];
    if (archive) {
      const t1In =
        archive.advancedTeamIds.includes(t1) ||
        archive.worldCupQualifiedIds.includes(t1) ||
        archive.playoffQualifiedIds.includes(t1);
      const t2In =
        archive.advancedTeamIds.includes(t2) ||
        archive.worldCupQualifiedIds.includes(t2) ||
        archive.playoffQualifiedIds.includes(t2);
      if (t1In && !t2In) return t1;
      if (t2In && !t1In) return t2;
    }

    if (cs) {
      const t1Qual = cs.directQualifiedIds.includes(t1) || cs.playoffQualifiedIds.includes(t1);
      const t2Qual = cs.directQualifiedIds.includes(t2) || cs.playoffQualifiedIds.includes(t2);
      if (t1Qual && !t2Qual) return t1;
      if (t2Qual && !t1Qual) return t2;

      // If this tie was a semifinal before a same-round Final (e.g. CAF R2, OFC R3, UEFA R2)
      const sameRoundFinals = state.matches.filter(
        (m) =>
          m.confederation === conf &&
          m.roundNumber === leg1.roundNumber &&
          m.roundName.includes('Final') &&
          m.tieId !== leg1.tieId
      );
      if (sameRoundFinals.length > 0) {
        const t1InFinal = sameRoundFinals.some((m) => m.homeTeamId === t1 || m.awayTeamId === t1);
        const t2InFinal = sameRoundFinals.some((m) => m.homeTeamId === t2 || m.awayTeamId === t2);
        if (t1InFinal && !t2InFinal) return t1;
        if (t2InFinal && !t1InFinal) return t2;
      }

      // Or if next round matches/groups/pots already include one of the teams
      const nextRoundMatches = state.matches.filter(
        (m) => m.confederation === conf && m.roundNumber > leg1.roundNumber
      );
      if (nextRoundMatches.length > 0) {
        const t1Next = nextRoundMatches.some((m) => m.homeTeamId === t1 || m.awayTeamId === t1);
        const t2Next = nextRoundMatches.some((m) => m.homeTeamId === t2 || m.awayTeamId === t2);
        if (t1Next && !t2Next) return t1;
        if (t2Next && !t1Next) return t2;
      }
    }
  }

  return null;
}

export function getMatchScheduleContext(
  match: Match,
  state: TournamentState
): MatchScheduleContext {
  if (match.groupId) {
    const group = resolveGroupForMatch(match, state);
    if (!group) return null;
    const sorted = sortStandingsForContext(group.standings, state.teams);
    const homeIdx = sorted.findIndex((r) => r.teamId === match.homeTeamId);
    const awayIdx = sorted.findIndex((r) => r.teamId === match.awayTeamId);
    const homeRow = homeIdx >= 0 ? sorted[homeIdx] : null;
    const awayRow = awayIdx >= 0 ? sorted[awayIdx] : null;
    const baseName =
      match.stage === 'WC_GROUP'
        ? `${group.name} (Putaran Final)`
        : group.name.includes('Putaran') || group.name.includes('CONMEBOL')
          ? group.name
          : `${group.name} (Putaran ${match.roundNumber})`;

    return {
      kind: 'GROUP',
      groupName: baseName,
      homePos: homeIdx >= 0 ? homeIdx + 1 : null,
      homePoints: homeRow?.points ?? null,
      homePlayed: homeRow?.played ?? null,
      homeGd: homeRow?.gd ?? null,
      awayPos: awayIdx >= 0 ? awayIdx + 1 : null,
      awayPoints: awayRow?.points ?? null,
      awayPlayed: awayRow?.played ?? null,
      awayGd: awayRow?.gd ?? null,
    };
  }

  const targetRoundLabel = resolveKnockoutTargetLabel(match);
  const isTwoLegged = match.leg === 1 || match.leg === 2;

  if (isTwoLegged) {
    const siblings = match.tieId
      ? state.matches.filter((m) => m.tieId === match.tieId)
      : [match];
    const leg1 = siblings.find((m) => m.leg === 1) ?? match;
    const leg2 = siblings.find((m) => m.leg === 2);

    let aggregateLabel: string | null = null;
    if (leg1.played) {
      const t1 = leg1.homeTeamId;
      const t2 = leg1.awayTeamId;
      const t1Agg = (leg1.homeScore ?? 0) + (leg2?.played ? leg2.awayScore ?? 0 : 0);
      const t2Agg = (leg1.awayScore ?? 0) + (leg2?.played ? leg2.homeScore ?? 0 : 0);
      const hasPen =
        leg2?.played &&
        leg2.homePenalties != null &&
        leg2.awayPenalties != null &&
        leg2.homePenalties !== leg2.awayPenalties;
      aggregateLabel = hasPen
        ? `Agregat ${t1} ${t1Agg}-${t2Agg} ${t2} (Pen ${leg2.awayPenalties}-${leg2.homePenalties})`
        : `Agregat ${t1} ${t1Agg}-${t2Agg} ${t2}`;
    }

    const advancingTeamId =
      leg1 && leg2 ? resolveKnockoutTieWinnerId(leg1, leg2, state) : null;
    const winner = advancingTeamId ? state.teams[advancingTeamId] : null;

    let advancingNote = `Pemenang agregat lolos ke ${targetRoundLabel}`;
    if (winner) {
      if (match.stage === 'QUAL_OFC' && match.roundNumber === 3 && match.roundName.includes('Final')) {
        advancingNote = `${winner.name} lolos ke Piala Dunia 2026`;
      } else {
        advancingNote = `${winner.name} lolos ke ${targetRoundLabel}`;
      }
    } else if (leg1.played && leg2?.played) {
      advancingNote = 'Imbang agregat & gol tandang — penentuan akhir setelah hari selesai';
    }

    return {
      kind: 'KNOCKOUT',
      isTwoLegged: true,
      leg: match.leg ?? 1,
      legLabel: `Leg ${match.leg} dari 2`,
      targetRoundLabel,
      aggregateLabel,
      advancingTeamId,
      advancingNote,
    };
  }

  // Single-match knockout (WC R32..Final, Inter-Playoff, OFC R1)
  const advancingTeamId = match.played ? match.winnerId : null;
  const winner = advancingTeamId ? state.teams[advancingTeamId] : null;

  let advancingNote: string;
  if (winner) {
    if (match.stage === 'WC_FINAL') {
      advancingNote = `Juara Piala Dunia 2026: ${winner.name}`;
    } else if (match.stage === 'WC_THIRD') {
      advancingNote = `Peringkat ke-3: ${winner.name}`;
    } else {
      advancingNote = `${winner.name} lolos ke ${targetRoundLabel}`;
    }
  } else if (match.stage === 'WC_FINAL') {
    advancingNote = 'Pemenang menjadi Juara Piala Dunia 2026';
  } else if (match.stage === 'WC_THIRD') {
    advancingNote = 'Perebutan Peringkat ke-3 Piala Dunia 2026';
  } else {
    advancingNote = `Pemenang lolos ke ${targetRoundLabel}`;
  }

  return {
    kind: 'KNOCKOUT',
    isTwoLegged: false,
    leg: null,
    legLabel: 'Sistem Gugur · 1 Laga',
    targetRoundLabel,
    aggregateLabel: null,
    advancingTeamId,
    advancingNote,
  };
}

