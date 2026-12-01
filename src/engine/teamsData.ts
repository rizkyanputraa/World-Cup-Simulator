import { getRealSquadForTeam } from './squadsData.ts';
import type { Confederation, ConfederationConfig, Player, PlayerPosition, Team } from './types.ts';

export const CONFEDERATION_CONFIGS: Record<Confederation, ConfederationConfig> = {
  AFC: {
    confederation: 'AFC',
    fullName: 'Konfederasi Sepak Bola Asia',
    directSlots: 8,
    playoffSlots: 1,
    hostSlots: 0,
    totalRounds: 5,
    formatSummary: 'Putaran 1 (20 tim) -> Putaran 2 (9 grup x 4) -> Putaran 3 (3 grup x 6, 6 lolos) -> Putaran 4 (2 grup x 3, 2 lolos) -> Putaran 5 Play-off (1 ke Inter-Playoff)',
  },
  CAF: {
    confederation: 'CAF',
    fullName: 'Konfederasi Sepak Bola Afrika',
    directSlots: 9,
    playoffSlots: 1,
    hostSlots: 0,
    totalRounds: 2,
    formatSummary: 'Putaran 1 (9 grup x 6, juara grup lolos langsung = 9) -> Putaran 2 (4 runner-up terbaik play-off -> 1 ke Inter-Playoff)',
  },
  CONCACAF: {
    confederation: 'CONCACAF',
    fullName: 'Amerika Utara, Tengah & Karibia',
    directSlots: 6,
    playoffSlots: 2,
    hostSlots: 0,
    totalRounds: 3,
    formatSummary: 'Putaran 1 (10 tim dalam 5 pasang gugur) -> Putaran 2 (6 grup x 5) -> Putaran 3 (3 grup x 4: 6 juara & runner-up lolos + 2 peringkat 3 ke Inter-Playoff)',
  },
  CONMEBOL: {
    confederation: 'CONMEBOL',
    fullName: 'Konfederasi Sepak Bola Amerika Selatan',
    directSlots: 6,
    playoffSlots: 1,
    hostSlots: 0,
    totalRounds: 1,
    formatSummary: 'Liga Tunggal 10 tim kandang & tandang (18 pekan): Peringkat 1-6 lolos langsung, peringkat 7 ke Inter-Playoff',
  },
  OFC: {
    confederation: 'OFC',
    fullName: 'Konfederasi Sepak Bola Oseania',
    directSlots: 1,
    playoffSlots: 1,
    hostSlots: 0,
    totalRounds: 3,
    formatSummary: 'Putaran 1 (4 tim) -> Putaran 2 (2 grup x 4) -> Putaran 3 Semifinal & Final (Juara lolos langsung, Runner-up ke Inter-Playoff)',
  },
  UEFA: {
    confederation: 'UEFA',
    fullName: 'Asosiasi Sepak Bola Eropa',
    directSlots: 16,
    playoffSlots: 0,
    hostSlots: 0,
    totalRounds: 2,
    formatSummary: 'Putaran 1 (12 grup berisi 4-5 tim: 12 juara grup lolos langsung) -> Putaran 2 Play-off UEFA (16 tim dalam 4 jalur -> 4 pemenang lolos)',
  },
};

interface SeedTeam {
  id: string;
  name: string;
  flag: string;
  confederation: Confederation;
  fifaPoints: number;
  marketValueEurM: number;
  stadium: string;
  isHost?: boolean;
  stars?: Array<{ name: string; position: PlayerPosition; rating: number; mv: number }>;
}

const RAW_TEAMS: SeedTeam[] = [
  // ==================== CONMEBOL (10) ====================
  {
    id: 'ARG', name: 'Argentina', flag: '🇦🇷', confederation: 'CONMEBOL', fifaPoints: 1883.5, marketValueEurM: 895, stadium: 'Estadio Monumental, Buenos Aires',
    stars: [
      { name: 'Lionel Messi', position: 'FWD', rating: 91, mv: 35 },
      { name: 'Lautaro Martinez', position: 'FWD', rating: 89, mv: 110 },
      { name: 'Alexis Mac Allister', position: 'MID', rating: 87, mv: 85 },
      { name: 'Cristian Romero', position: 'DEF', rating: 86, mv: 65 },
      { name: 'Emiliano Martinez', position: 'GK', rating: 88, mv: 28 },
    ],
  },
  {
    id: 'BRA', name: 'Brasil', flag: '🇧🇷', confederation: 'CONMEBOL', fifaPoints: 1775.9, marketValueEurM: 1180, stadium: 'Maracana, Rio de Janeiro',
    stars: [
      { name: 'Vinicius Junior', position: 'FWD', rating: 91, mv: 200 },
      { name: 'Rodrygo', position: 'FWD', rating: 87, mv: 110 },
      { name: 'Bruno Guimaraes', position: 'MID', rating: 86, mv: 85 },
      { name: 'Gabriel Magalhaes', position: 'DEF', rating: 87, mv: 75 },
      { name: 'Alisson Becker', position: 'GK', rating: 89, mv: 32 },
    ],
  },
  {
    id: 'URU', name: 'Uruguay', flag: '🇺🇾', confederation: 'CONMEBOL', fifaPoints: 1695.9, marketValueEurM: 540, stadium: 'Estadio Centenario, Montevideo',
    stars: [
      { name: 'Federico Valverde', position: 'MID', rating: 89, mv: 130 },
      { name: 'Darwin Nunez', position: 'FWD', rating: 84, mv: 65 },
      { name: 'Ronald Araujo', position: 'DEF', rating: 86, mv: 70 },
    ],
  },
  {
    id: 'COL', name: 'Kolombia', flag: '🇨🇴', confederation: 'CONMEBOL', fifaPoints: 1694.4, marketValueEurM: 345, stadium: 'Estadio Metropolitano, Barranquilla',
    stars: [
      { name: 'Luis Diaz', position: 'FWD', rating: 87, mv: 85 },
      { name: 'James Rodriguez', position: 'MID', rating: 82, mv: 12 },
      { name: 'Daniel Munoz', position: 'DEF', rating: 82, mv: 25 },
    ],
  },
  {
    id: 'ECU', name: 'Ekuador', flag: '🇪🇨', confederation: 'CONMEBOL', fifaPoints: 1560.1, marketValueEurM: 280, stadium: 'Estadio Rodrigo Paz Delgado, Quito',
    stars: [
      { name: 'Moises Caicedo', position: 'MID', rating: 86, mv: 80 },
      { name: 'Piero Hincapie', position: 'DEF', rating: 84, mv: 45 },
      { name: 'Enner Valencia', position: 'FWD', rating: 79, mv: 4 },
    ],
  },
  {
    id: 'PAR', name: 'Paraguay', flag: '🇵🇾', confederation: 'CONMEBOL', fifaPoints: 1475.9, marketValueEurM: 135, stadium: 'Defensores del Chaco, Asuncion',
    stars: [
      { name: 'Julio Enciso', position: 'FWD', rating: 79, mv: 22 },
      { name: 'Miguel Almiron', position: 'MID', rating: 78, mv: 16 },
    ],
  },
  {
    id: 'VEN', name: 'Venezuela', flag: '🇻🇪', confederation: 'CONMEBOL', fifaPoints: 1465.2, marketValueEurM: 92, stadium: 'Estadio Monumental, Maturin',
    stars: [
      { name: 'Salomon Rondon', position: 'FWD', rating: 77, mv: 3 },
      { name: 'Yangel Herrera', position: 'MID', rating: 81, mv: 25 },
    ],
  },
  {
    id: 'PER', name: 'Peru', flag: '🇵🇪', confederation: 'CONMEBOL', fifaPoints: 1455.3, marketValueEurM: 68, stadium: 'Estadio Nacional, Lima',
    stars: [{ name: 'Gianluca Lapadula', position: 'FWD', rating: 76, mv: 3 }],
  },
  {
    id: 'CHI', name: 'Chili', flag: '🇨🇱', confederation: 'CONMEBOL', fifaPoints: 1445.0, marketValueEurM: 95, stadium: 'Estadio Nacional, Santiago',
    stars: [{ name: 'Alexis Sanchez', position: 'FWD', rating: 78, mv: 4 }],
  },
  {
    id: 'BOL', name: 'Bolivia', flag: '🇧🇴', confederation: 'CONMEBOL', fifaPoints: 1308.6, marketValueEurM: 22, stadium: 'Estadio Municipal El Alto',
    stars: [{ name: 'Ramiro Vaca', position: 'MID', rating: 73, mv: 2 }],
  },

  // ==================== UEFA (54) ====================
  {
    id: 'FRA', name: 'Prancis', flag: '🇫🇷', confederation: 'UEFA', fifaPoints: 1859.8, marketValueEurM: 1210, stadium: 'Stade de France, Saint-Denis',
    stars: [
      { name: 'Kylian Mbappe', position: 'FWD', rating: 92, mv: 180 },
      { name: 'William Saliba', position: 'DEF', rating: 88, mv: 85 },
      { name: 'Eduardo Camavinga', position: 'MID', rating: 85, mv: 90 },
      { name: 'Mike Maignan', position: 'GK', rating: 87, mv: 40 },
    ],
  },
  {
    id: 'ESP', name: 'Spanyol', flag: '🇪🇸', confederation: 'UEFA', fifaPoints: 1853.3, marketValueEurM: 1150, stadium: 'Santiago Bernabeu, Madrid',
    stars: [
      { name: 'Lamine Yamal', position: 'FWD', rating: 89, mv: 180 },
      { name: 'Rodri', position: 'MID', rating: 91, mv: 130 },
      { name: 'Pedri', position: 'MID', rating: 88, mv: 100 },
      { name: 'Nico Williams', position: 'FWD', rating: 86, mv: 75 },
    ],
  },
  {
    id: 'ENG', name: 'Inggris', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', confederation: 'UEFA', fifaPoints: 1819.2, marketValueEurM: 1340, stadium: 'Wembley Stadium, London',
    stars: [
      { name: 'Jude Bellingham', position: 'MID', rating: 90, mv: 180 },
      { name: 'Harry Kane', position: 'FWD', rating: 90, mv: 95 },
      { name: 'Bukayo Saka', position: 'FWD', rating: 88, mv: 150 },
      { name: 'Declan Rice', position: 'MID', rating: 87, mv: 120 },
    ],
  },
  {
    id: 'POR', name: 'Portugal', flag: '🇵🇹', confederation: 'UEFA', fifaPoints: 1756.1, marketValueEurM: 980, stadium: 'Estadio da Luz, Lisbon',
    stars: [
      { name: 'Bruno Fernandes', position: 'MID', rating: 88, mv: 65 },
      { name: 'Rafael Leao', position: 'FWD', rating: 86, mv: 75 },
      { name: 'Ruben Dias', position: 'DEF', rating: 88, mv: 80 },
      { name: 'Cristiano Ronaldo', position: 'FWD', rating: 85, mv: 15 },
    ],
  },
  {
    id: 'NED', name: 'Belanda', flag: '🇳🇱', confederation: 'UEFA', fifaPoints: 1747.6, marketValueEurM: 840, stadium: 'Johan Cruyff Arena, Amsterdam',
    stars: [
      { name: 'Virgil van Dijk', position: 'DEF', rating: 89, mv: 35 },
      { name: 'Cody Gakpo', position: 'FWD', rating: 85, mv: 65 },
      { name: 'Tijjani Reijnders', position: 'MID', rating: 85, mv: 55 },
    ],
  },
  {
    id: 'BEL', name: 'Belgia', flag: '🇧🇪', confederation: 'UEFA', fifaPoints: 1740.6, marketValueEurM: 530, stadium: 'King Baudouin Stadium, Brussels',
    stars: [
      { name: 'Kevin De Bruyne', position: 'MID', rating: 89, mv: 45 },
      { name: 'Jeremy Doku', position: 'FWD', rating: 83, mv: 65 },
      { name: 'Romelu Lukaku', position: 'FWD', rating: 84, mv: 30 },
    ],
  },
  {
    id: 'ITA', name: 'Italia', flag: '🇮🇹', confederation: 'UEFA', fifaPoints: 1731.5, marketValueEurM: 760, stadium: 'Stadio Olimpico, Rome',
    stars: [
      { name: 'Nicolo Barella', position: 'MID', rating: 87, mv: 80 },
      { name: 'Alessandro Bastoni', position: 'DEF', rating: 87, mv: 75 },
      { name: 'Gianluigi Donnarumma', position: 'GK', rating: 88, mv: 40 },
    ],
  },
  {
    id: 'GER', name: 'Jerman', flag: '🇩🇪', confederation: 'UEFA', fifaPoints: 1703.8, marketValueEurM: 940, stadium: 'Allianz Arena, Munich',
    stars: [
      { name: 'Jamal Musiala', position: 'MID', rating: 89, mv: 140 },
      { name: 'Florian Wirtz', position: 'MID', rating: 89, mv: 140 },
      { name: 'Antonio Rudiger', position: 'DEF', rating: 87, mv: 28 },
      { name: 'Kai Havertz', position: 'FWD', rating: 85, mv: 75 },
    ],
  },
  {
    id: 'CRO', name: 'Kroasia', flag: '🇭🇷', confederation: 'UEFA', fifaPoints: 1691.5, marketValueEurM: 325, stadium: 'Stadion Maksimir, Zagreb',
    stars: [
      { name: 'Luka Modric', position: 'MID', rating: 86, mv: 6 },
      { name: 'Josko Gvardiol', position: 'DEF', rating: 86, mv: 75 },
    ],
  },
  {
    id: 'SUI', name: 'Swiss', flag: '🇨🇭', confederation: 'UEFA', fifaPoints: 1625.2, marketValueEurM: 295, stadium: 'St. Jakob-Park, Basel',
    stars: [{ name: 'Granit Xhaka', position: 'MID', rating: 85, mv: 20 }],
  },
  {
    id: 'DEN', name: 'Denmark', flag: '🇩🇰', confederation: 'UEFA', fifaPoints: 1611.5, marketValueEurM: 390, stadium: 'Parken Stadium, Copenhagen',
    stars: [{ name: 'Rasmus Hojlund', position: 'FWD', rating: 82, mv: 60 }],
  },
  {
    id: 'AUT', name: 'Austria', flag: '🇦🇹', confederation: 'UEFA', fifaPoints: 1589.8, marketValueEurM: 270, stadium: 'Ernst-Happel-Stadion, Vienna',
    stars: [{ name: 'David Alaba', position: 'DEF', rating: 84, mv: 18 }],
  },
  {
    id: 'UKR', name: 'Ukraina', flag: '🇺🇦', confederation: 'UEFA', fifaPoints: 1554.9, marketValueEurM: 315, stadium: 'Stadion Miejski',
    stars: [{ name: 'Artem Dovbyk', position: 'FWD', rating: 83, mv: 35 }],
  },
  {
    id: 'TUR', name: 'Turki', flag: '🇹🇷', confederation: 'UEFA', fifaPoints: 1547.4, marketValueEurM: 345, stadium: 'Ataturk Olympic Stadium, Istanbul',
    stars: [
      { name: 'Arda Guler', position: 'MID', rating: 82, mv: 55 },
      { name: 'Hakan Calhanoglu', position: 'MID', rating: 86, mv: 40 },
    ],
  },
  {
    id: 'SWE', name: 'Swedia', flag: '🇸🇪', confederation: 'UEFA', fifaPoints: 1540.2, marketValueEurM: 430, stadium: 'Strawberry Arena, Stockholm',
    stars: [
      { name: 'Alexander Isak', position: 'FWD', rating: 87, mv: 100 },
      { name: 'Viktor Gyokeres', position: 'FWD', rating: 87, mv: 75 },
    ],
  },
  {
    id: 'WAL', name: 'Wales', flag: '🏴󠁧󠁢󠁷󠁬󠁳󠁿', confederation: 'UEFA', fifaPoints: 1534.3, marketValueEurM: 145, stadium: 'Cardiff City Stadium',
    stars: [{ name: 'Brennan Johnson', position: 'FWD', rating: 80, mv: 45 }],
  },
  { id: 'POL', name: 'Polandia', flag: '🇵🇱', confederation: 'UEFA', fifaPoints: 1523.1, marketValueEurM: 220, stadium: 'PGE Narodowy, Warsaw', stars: [{ name: 'Robert Lewandowski', position: 'FWD', rating: 87, mv: 18 }] },
  { id: 'HUN', name: 'Hungaria', flag: '🇭🇺', confederation: 'UEFA', fifaPoints: 1517.5, marketValueEurM: 175, stadium: 'Puskas Arena, Budapest', stars: [{ name: 'Dominik Szoboszlai', position: 'MID', rating: 84, mv: 75 }] },
  { id: 'SRB', name: 'Serbia', flag: '🇷🇸', confederation: 'UEFA', fifaPoints: 1514.2, marketValueEurM: 285, stadium: 'Rajko Mitic Stadium, Belgrade', stars: [{ name: 'Dusan Vlahovic', position: 'FWD', rating: 84, mv: 60 }] },
  { id: 'GRE', name: 'Yunani', flag: '🇬🇷', confederation: 'UEFA', fifaPoints: 1489.9, marketValueEurM: 210, stadium: 'OPAP Arena, Athens' },
  { id: 'ROU', name: 'Rumania', flag: '🇷🇴', confederation: 'UEFA', fifaPoints: 1487.2, marketValueEurM: 105, stadium: 'Arena Nationala, Bucharest' },
  { id: 'SVK', name: 'Slovakia', flag: '🇸🇰', confederation: 'UEFA', fifaPoints: 1486.2, marketValueEurM: 155, stadium: 'Tehelne pole, Bratislava' },
  { id: 'NOR', name: 'Norwegia', flag: '🇳🇴', confederation: 'UEFA', fifaPoints: 1484.4, marketValueEurM: 495, stadium: 'Ullevaal Stadion, Oslo', stars: [{ name: 'Erling Haaland', position: 'FWD', rating: 91, mv: 200 }, { name: 'Martin Odegaard', position: 'MID', rating: 89, mv: 110 }] },
  { id: 'CZE', name: 'Ceko', flag: '🇨🇿', confederation: 'UEFA', fifaPoints: 1484.0, marketValueEurM: 185, stadium: 'Fortuna Arena, Prague' },
  { id: 'SCO', name: 'Skotlandia', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿', confederation: 'UEFA', fifaPoints: 1479.9, marketValueEurM: 225, stadium: 'Hampden Park, Glasgow', stars: [{ name: 'Scott McTominay', position: 'MID', rating: 83, mv: 40 }] },
  { id: 'SVN', name: 'Slovenia', flag: '🇸🇮', confederation: 'UEFA', fifaPoints: 1463.4, marketValueEurM: 155, stadium: 'Stozice Stadium, Ljubljana', stars: [{ name: 'Benjamin Sesko', position: 'FWD', rating: 83, mv: 55 }] },
  { id: 'IRL', name: 'Republik Irlandia', flag: '🇮🇪', confederation: 'UEFA', fifaPoints: 1401.2, marketValueEurM: 165, stadium: 'Aviva Stadium, Dublin' },
  { id: 'FIN', name: 'Finlandia', flag: '🇫🇮', confederation: 'UEFA', fifaPoints: 1378.3, marketValueEurM: 42, stadium: 'Helsinki Olympic Stadium' },
  { id: 'ALB', name: 'Albania', flag: '🇦🇱', confederation: 'UEFA', fifaPoints: 1375.9, marketValueEurM: 95, stadium: 'Air Albania Stadium, Tirana' },
  { id: 'GEO', name: 'Georgia', flag: '🇬🇪', confederation: 'UEFA', fifaPoints: 1373.1, marketValueEurM: 170, stadium: 'Boris Paichadze Dinamo Arena', stars: [{ name: 'Khvicha Kvaratskhelia', position: 'FWD', rating: 87, mv: 85 }] },
  { id: 'MKD', name: 'Makedonia Utara', flag: '🇲🇰', confederation: 'UEFA', fifaPoints: 1368.9, marketValueEurM: 48, stadium: 'Tose Proeski Arena, Skopje' },
  { id: 'ISL', name: 'Islandia', flag: '🇮🇸', confederation: 'UEFA', fifaPoints: 1356.1, marketValueEurM: 64, stadium: 'Laugardalsvollur, Reykjavik' },
  { id: 'NIR', name: 'Irlandia Utara', flag: '🇬🇧', confederation: 'UEFA', fifaPoints: 1349.6, marketValueEurM: 62, stadium: 'Windsor Park, Belfast' },
  { id: 'BIH', name: 'Bosnia-Herzegovina', flag: '🇧🇦', confederation: 'UEFA', fifaPoints: 1339.4, marketValueEurM: 92, stadium: 'Bilino Polje, Zenica' },
  { id: 'MNE', name: 'Montenegro', flag: '🇲🇪', confederation: 'UEFA', fifaPoints: 1326.8, marketValueEurM: 45, stadium: 'Podgorica City Stadium' },
  { id: 'ISR', name: 'Israel', flag: '🇮🇱', confederation: 'UEFA', fifaPoints: 1322.2, marketValueEurM: 78, stadium: 'Bloomfield Stadium' },
  { id: 'BUL', name: 'Bulgaria', flag: '🇧🇬', confederation: 'UEFA', fifaPoints: 1296.4, marketValueEurM: 42, stadium: 'Vasil Levski National Stadium' },
  { id: 'LUX', name: 'Luksemburg', flag: '🇱🇺', confederation: 'UEFA', fifaPoints: 1261.2, marketValueEurM: 34, stadium: 'Stade de Luxembourg' },
  { id: 'BLR', name: 'Belarus', flag: '🇧🇾', confederation: 'UEFA', fifaPoints: 1226.5, marketValueEurM: 18, stadium: 'Dinamo Stadium' },
  { id: 'KOS', name: 'Kosovo', flag: '🇽🇰', confederation: 'UEFA', fifaPoints: 1223.8, marketValueEurM: 68, stadium: 'Fadil Vokrri Stadium' },
  { id: 'ARM', name: 'Armenia', flag: '🇦🇲', confederation: 'UEFA', fifaPoints: 1219.1, marketValueEurM: 38, stadium: 'Vazgen Sargsyan Stadium' },
  { id: 'KAZ', name: 'Kazakhstan', flag: '🇰🇿', confederation: 'UEFA', fifaPoints: 1185.7, marketValueEurM: 19, stadium: 'Astana Arena' },
  { id: 'AZE', name: 'Azerbaijan', flag: '🇦🇿', confederation: 'UEFA', fifaPoints: 1164.8, marketValueEurM: 16, stadium: 'Baku Olympic Stadium' },
  { id: 'EST', name: 'Estonia', flag: '🇪🇪', confederation: 'UEFA', fifaPoints: 1138.6, marketValueEurM: 14, stadium: 'A. Le Coq Arena' },
  { id: 'CYP', name: 'Siprus', flag: '🇨🇾', confederation: 'UEFA', fifaPoints: 1126.9, marketValueEurM: 22, stadium: 'GSP Stadium' },
  { id: 'FRO', name: 'Kepulauan Faroe', flag: '🇫🇴', confederation: 'UEFA', fifaPoints: 1096.4, marketValueEurM: 6, stadium: 'Torsvollur' },
  { id: 'LVA', name: 'Latvia', flag: '🇱🇻', confederation: 'UEFA', fifaPoints: 1084.2, marketValueEurM: 11, stadium: 'Skonto Stadium' },
  { id: 'LTU', name: 'Lituania', flag: '🇱🇹', confederation: 'UEFA', fifaPoints: 1072.8, marketValueEurM: 13, stadium: 'Darius and Girenas Stadium' },
  { id: 'MDA', name: 'Moldova', flag: '🇲🇩', confederation: 'UEFA', fifaPoints: 1045.3, marketValueEurM: 18, stadium: 'Zimbru Stadium' },
  { id: 'MLT', name: 'Malta', flag: '🇲🇹', confederation: 'UEFA', fifaPoints: 991.5, marketValueEurM: 11, stadium: 'Ta Qali National Stadium' },
  { id: 'AND', name: 'Andorra', flag: '🇦🇩', confederation: 'UEFA', fifaPoints: 969.2, marketValueEurM: 4, stadium: 'Estadi Nacional' },
  { id: 'GIB', name: 'Gibraltar', flag: '🇬🇮', confederation: 'UEFA', fifaPoints: 848.6, marketValueEurM: 2, stadium: 'Europa Point Stadium' },
  { id: 'LIE', name: 'Liechtenstein', flag: '🇱🇮', confederation: 'UEFA', fifaPoints: 828.4, marketValueEurM: 2, stadium: 'Rheinpark Stadion' },
  { id: 'SMR', name: 'San Marino', flag: '🇸🇲', confederation: 'UEFA', fifaPoints: 747.4, marketValueEurM: 1, stadium: 'San Marino Stadium' },

  // ==================== AFC (46) ====================
  {
    id: 'JPN', name: 'Jepang', flag: '🇯🇵', confederation: 'AFC', fifaPoints: 1652.7, marketValueEurM: 315, stadium: 'Saitama Stadium 2002',
    stars: [
      { name: 'Takefusa Kubo', position: 'FWD', rating: 83, mv: 50 },
      { name: 'Kaoru Mitoma', position: 'FWD', rating: 83, mv: 45 },
      { name: 'Wataru Endo', position: 'MID', rating: 81, mv: 13 },
    ],
  },
  {
    id: 'IRN', name: 'Iran', flag: '🇮🇷', confederation: 'AFC', fifaPoints: 1635.3, marketValueEurM: 68, stadium: 'Azadi Stadium, Tehran',
    stars: [{ name: 'Mehdi Taremi', position: 'FWD', rating: 81, mv: 10 }, { name: 'Sardar Azmoun', position: 'FWD', rating: 79, mv: 8 }],
  },
  {
    id: 'KOR', name: 'Korea Selatan', flag: '🇰🇷', confederation: 'AFC', fifaPoints: 1585.4, marketValueEurM: 185, stadium: 'Seoul World Cup Stadium',
    stars: [
      { name: 'Son Heung-min', position: 'FWD', rating: 87, mv: 45 },
      { name: 'Lee Kang-in', position: 'MID', rating: 82, mv: 30 },
      { name: 'Kim Min-jae', position: 'DEF', rating: 85, mv: 45 },
    ],
  },
  {
    id: 'AUS', name: 'Australia', flag: '🇦🇺', confederation: 'AFC', fifaPoints: 1544.1, marketValueEurM: 58, stadium: 'Accor Stadium, Sydney',
    stars: [{ name: 'Mathew Ryan', position: 'GK', rating: 78, mv: 4 }],
  },
  { id: 'QAT', name: 'Qatar', flag: '🇶🇦', confederation: 'AFC', fifaPoints: 1474.6, marketValueEurM: 28, stadium: 'Lusail Stadium', stars: [{ name: 'Akram Afif', position: 'FWD', rating: 79, mv: 8 }] },
  { id: 'IRQ', name: 'Irak', flag: '🇮🇶', confederation: 'AFC', fifaPoints: 1442.8, marketValueEurM: 26, stadium: 'Basra International Stadium', stars: [{ name: 'Aymen Hussein', position: 'FWD', rating: 75, mv: 2 }] },
  { id: 'UZB', name: 'Uzbekistan', flag: '🇺🇿', confederation: 'AFC', fifaPoints: 1424.9, marketValueEurM: 62, stadium: 'Bunyodkor Stadium, Tashkent', stars: [{ name: 'Abdukodir Khusanov', position: 'DEF', rating: 79, mv: 35 }] },
  { id: 'KSA', name: 'Arab Saudi', flag: '🇸🇦', confederation: 'AFC', fifaPoints: 1406.5, marketValueEurM: 42, stadium: 'King Abdullah Sports City, Jeddah', stars: [{ name: 'Salem Al-Dawsari', position: 'FWD', rating: 78, mv: 4 }] },
  { id: 'UAE', name: 'Uni Emirat Arab', flag: '🇦🇪', confederation: 'AFC', fifaPoints: 1385.5, marketValueEurM: 38, stadium: 'Mohammed bin Zayed Stadium' },
  { id: 'JOR', name: 'Yordania', flag: '🇯🇴', confederation: 'AFC', fifaPoints: 1375.9, marketValueEurM: 22, stadium: 'Amman International Stadium', stars: [{ name: 'Mousa Al-Tamari', position: 'FWD', rating: 77, mv: 8 }] },
  { id: 'OMA', name: 'Oman', flag: '🇴🇲', confederation: 'AFC', fifaPoints: 1306.6, marketValueEurM: 11, stadium: 'Sultan Qaboos Sports Complex' },
  { id: 'BHR', name: 'Bahrain', flag: '🇧🇭', confederation: 'AFC', fifaPoints: 1305.5, marketValueEurM: 10, stadium: 'Bahrain National Stadium' },
  { id: 'CHN', name: 'Tiongkok', flag: '🇨🇳', confederation: 'AFC', fifaPoints: 1257.5, marketValueEurM: 14, stadium: 'Workers Stadium, Beijing' },
  { id: 'SYR', name: 'Suriah', flag: '🇸🇾', confederation: 'AFC', fifaPoints: 1252.9, marketValueEurM: 14, stadium: 'Al-Hamadaniah Stadium' },
  { id: 'THA', name: 'Thailand', flag: '🇹🇭', confederation: 'AFC', fifaPoints: 1231.1, marketValueEurM: 12, stadium: 'Rajamangala Stadium, Bangkok', stars: [{ name: 'Chanathip Songkrasin', position: 'MID', rating: 73, mv: 1.5 }] },
  { id: 'PSE', name: 'Palestina', flag: '🇵🇸', confederation: 'AFC', fifaPoints: 1228.5, marketValueEurM: 11, stadium: 'Faisal Al-Husseini Stadium' },
  { id: 'TJK', name: 'Tajikistan', flag: '🇹🇯', confederation: 'AFC', fifaPoints: 1203.4, marketValueEurM: 10, stadium: 'Pamir Stadium' },
  { id: 'KGZ', name: 'Kirgizstan', flag: '🇰🇬', confederation: 'AFC', fifaPoints: 1194.2, marketValueEurM: 8, stadium: 'Dolen Omurzakov Stadium' },
  { id: 'PRK', name: 'Korea Utara', flag: '🇰🇵', confederation: 'AFC', fifaPoints: 1166.9, marketValueEurM: 6, stadium: 'Kim Il-sung Stadium' },
  { id: 'LBN', name: 'Lebanon', flag: '🇱🇧', confederation: 'AFC', fifaPoints: 1160.3, marketValueEurM: 7, stadium: 'Camille Chamoun Stadium' },
  { id: 'VIE', name: 'Vietnam', flag: '🇻🇳', confederation: 'AFC', fifaPoints: 1161.1, marketValueEurM: 9, stadium: 'My Dinh National Stadium, Hanoi' },
  { id: 'IND', name: 'India', flag: '🇮🇳', confederation: 'AFC', fifaPoints: 1133.7, marketValueEurM: 7, stadium: 'Salt Lake Stadium, Kolkata' },
  {
    id: 'IDN', name: 'Indonesia', flag: '🇮🇩', confederation: 'AFC', fifaPoints: 1142.9, marketValueEurM: 36, stadium: 'Gelora Bung Karno, Jakarta',
    stars: [
      { name: 'Jay Idzes', position: 'DEF', rating: 76, mv: 5 },
      { name: 'Maarten Paes', position: 'GK', rating: 75, mv: 2.5 },
      { name: 'Thom Haye', position: 'MID', rating: 74, mv: 2.5 },
      { name: 'Marselino Ferdinan', position: 'MID', rating: 73, mv: 1.5 },
      { name: 'Ragnar Oratmangoen', position: 'FWD', rating: 73, mv: 1.8 },
    ],
  },
  { id: 'MAS', name: 'Malaysia', flag: '🇲🇾', confederation: 'AFC', fifaPoints: 1117.6, marketValueEurM: 9, stadium: 'Bukit Jalil National Stadium' },
  { id: 'KUW', name: 'Kuwait', flag: '🇰🇼', confederation: 'AFC', fifaPoints: 1098.4, marketValueEurM: 7, stadium: 'Jaber Al-Ahmad Stadium' },
  { id: 'TKM', name: 'Turkmenistan', flag: '🇹🇲', confederation: 'AFC', fifaPoints: 1065.4, marketValueEurM: 5, stadium: 'Ashgabat Stadium' },
  { id: 'PHI', name: 'Filipina', flag: '🇵🇭', confederation: 'AFC', fifaPoints: 1046.9, marketValueEurM: 6, stadium: 'Rizal Memorial Stadium' },
  { id: 'AFG', name: 'Afganistan', flag: '🇦🇫', confederation: 'AFC', fifaPoints: 1034.2, marketValueEurM: 4, stadium: 'Ghazi Stadium' },
  { id: 'YEM', name: 'Yaman', flag: '🇾🇪', confederation: 'AFC', fifaPoints: 1020.4, marketValueEurM: 4, stadium: 'Althawra Sports City' },
  { id: 'HKG', name: 'Hong Kong', flag: '🇭🇰', confederation: 'AFC', fifaPoints: 1018.8, marketValueEurM: 6, stadium: 'Hong Kong Stadium' },
  { id: 'SIN', name: 'Singapura', flag: '🇸🇬', confederation: 'AFC', fifaPoints: 1010.2, marketValueEurM: 5, stadium: 'National Stadium, Singapore' },
  { id: 'MDV', name: 'Maladewa', flag: '🇲🇻', confederation: 'AFC', fifaPoints: 1003.4, marketValueEurM: 3, stadium: 'National Football Stadium' },
  { id: 'TPE', name: 'Tionghoa Taipei', flag: '🇹🇼', confederation: 'AFC', fifaPoints: 997.1, marketValueEurM: 3, stadium: 'Taipei Municipal Stadium' },
  { id: 'MYA', name: 'Myanmar', flag: '🇲🇲', confederation: 'AFC', fifaPoints: 988.2, marketValueEurM: 3, stadium: 'Thuwunna Stadium' },
  { id: 'NEP', name: 'Nepal', flag: '🇳🇵', confederation: 'AFC', fifaPoints: 939.1, marketValueEurM: 2, stadium: 'Dasharath Rangasala' },
  { id: 'CAM', name: 'Kamboja', flag: '🇰🇭', confederation: 'AFC', fifaPoints: 918.5, marketValueEurM: 3, stadium: 'Morodok Techo Stadium' },
  { id: 'BAN', name: 'Bangladesh', flag: '🇧🇩', confederation: 'AFC', fifaPoints: 896.8, marketValueEurM: 3, stadium: 'Bashundhara Kings Arena' },
  { id: 'BTN', name: 'Bhutan', flag: '🇧🇹', confederation: 'AFC', fifaPoints: 894.1, marketValueEurM: 1, stadium: 'Changlimithang Stadium' },
  { id: 'LAO', name: 'Laos', flag: '🇱🇦', confederation: 'AFC', fifaPoints: 889.6, marketValueEurM: 2, stadium: 'New Laos National Stadium' },
  { id: 'BRU', name: 'Brunei Darussalam', flag: '🇧🇳', confederation: 'AFC', fifaPoints: 881.7, marketValueEurM: 2, stadium: 'Hassanal Bolkiah Stadium' },
  { id: 'MNG', name: 'Mongolia', flag: '🇲🇳', confederation: 'AFC', fifaPoints: 879.9, marketValueEurM: 1, stadium: 'MFF Football Centre' },
  { id: 'MAC', name: 'Makau', flag: '🇲🇴', confederation: 'AFC', fifaPoints: 872.4, marketValueEurM: 1, stadium: 'Estadio Campo Desportivo' },
  { id: 'TLS', name: 'Timor-Leste', flag: '🇹🇱', confederation: 'AFC', fifaPoints: 844.7, marketValueEurM: 1, stadium: 'National Stadium, Dili' },
  { id: 'PAK', name: 'Pakistan', flag: '🇵🇰', confederation: 'AFC', fifaPoints: 842.5, marketValueEurM: 2, stadium: 'Jinnah Sports Stadium' },
  { id: 'SRI', name: 'Sri Lanka', flag: '🇱🇰', confederation: 'AFC', fifaPoints: 832.8, marketValueEurM: 2, stadium: 'Colombo Racecourse' },
  { id: 'GUM', name: 'Guam', flag: '🇬🇺', confederation: 'AFC', fifaPoints: 814.3, marketValueEurM: 1, stadium: 'GFA National Training Center' },

  // ==================== CAF (54) ====================
  {
    id: 'MAR', name: 'Maroko', flag: '🇲🇦', confederation: 'CAF', fifaPoints: 1688.2, marketValueEurM: 430, stadium: 'Prince Moulay Abdellah Stadium, Rabat',
    stars: [{ name: 'Achraf Hakimi', position: 'DEF', rating: 87, mv: 65 }, { name: 'Brahim Diaz', position: 'MID', rating: 84, mv: 45 }],
  },
  {
    id: 'SEN', name: 'Senegal', flag: '🇸🇳', confederation: 'CAF', fifaPoints: 1637.3, marketValueEurM: 340, stadium: 'Diamniadio Olympic Stadium, Dakar',
    stars: [{ name: 'Sadio Mane', position: 'FWD', rating: 84, mv: 14 }, { name: 'Nicolas Jackson', position: 'FWD', rating: 82, mv: 55 }],
  },
  {
    id: 'EGY', name: 'Mesir', flag: '🇪🇬', confederation: 'CAF', fifaPoints: 1513.5, marketValueEurM: 165, stadium: 'Cairo International Stadium',
    stars: [{ name: 'Mohamed Salah', position: 'FWD', rating: 90, mv: 55 }, { name: 'Omar Marmoush', position: 'FWD', rating: 84, mv: 60 }],
  },
  { id: 'ALG', name: 'Aljazair', flag: '🇩🇿', confederation: 'CAF', fifaPoints: 1495.9, marketValueEurM: 205, stadium: 'Nelson Mandela Stadium, Algiers', stars: [{ name: 'Riyad Mahrez', position: 'FWD', rating: 82, mv: 10 }] },
  { id: 'NGA', name: 'Nigeria', flag: '🇳🇬', confederation: 'CAF', fifaPoints: 1482.2, marketValueEurM: 370, stadium: 'Godswill Akpabio Stadium', stars: [{ name: 'Victor Osimhen', position: 'FWD', rating: 88, mv: 75 }, { name: 'Ademola Lookman', position: 'FWD', rating: 85, mv: 55 }] },
  { id: 'CIV', name: 'Pantai Gading', flag: '🇨🇮', confederation: 'CAF', fifaPoints: 1478.4, marketValueEurM: 310, stadium: 'Alassane Ouattara Stadium, Abidjan' },
  { id: 'CMR', name: 'Kamerun', flag: '🇨🇲', confederation: 'CAF', fifaPoints: 1471.5, marketValueEurM: 215, stadium: 'Olembe Stadium, Yaounde', stars: [{ name: 'Bryan Mbeumo', position: 'FWD', rating: 83, mv: 50 }] },
  { id: 'MLI', name: 'Mali', flag: '🇲🇱', confederation: 'CAF', fifaPoints: 1466.1, marketValueEurM: 160, stadium: 'Stade du 26 Mars, Bamako' },
  { id: 'TUN', name: 'Tunisia', flag: '🇹🇳', confederation: 'CAF', fifaPoints: 1464.4, marketValueEurM: 75, stadium: 'Hammadi Agrebi Stadium, Tunis' },
  { id: 'RSA', name: 'Afrika Selatan', flag: '🇿🇦', confederation: 'CAF', fifaPoints: 1428.9, marketValueEurM: 48, stadium: 'FNB Stadium, Johannesburg' },
  { id: 'COD', name: 'RD Kongo', flag: '🇨🇩', confederation: 'CAF', fifaPoints: 1416.9, marketValueEurM: 120, stadium: 'Stade des Martyrs, Kinshasa' },
  { id: 'BFA', name: 'Burkina Faso', flag: '🇧🇫', confederation: 'CAF', fifaPoints: 1373.8, marketValueEurM: 105, stadium: 'Stade du 4 Aout' },
  { id: 'CPV', name: 'Tanjung Verde', flag: '🇨🇻', confederation: 'CAF', fifaPoints: 1328.5, marketValueEurM: 42, stadium: 'Estadio Nacional de Cabo Verde' },
  { id: 'GHA', name: 'Ghana', flag: '🇬🇭', confederation: 'CAF', fifaPoints: 1320.5, marketValueEurM: 185, stadium: 'Baba Yara Stadium', stars: [{ name: 'Mohammed Kudus', position: 'MID', rating: 83, mv: 50 }] },
  { id: 'GUI', name: 'Guinea', flag: '🇬🇳', confederation: 'CAF', fifaPoints: 1311.9, marketValueEurM: 115, stadium: 'Stade General Lansana Conte', stars: [{ name: 'Serhou Guirassy', position: 'FWD', rating: 84, mv: 40 }] },
  { id: 'GAB', name: 'Gabon', flag: '🇬🇦', confederation: 'CAF', fifaPoints: 1297.9, marketValueEurM: 54, stadium: 'Stade de Franceville' },
  { id: 'ANG', name: 'Angola', flag: '🇦🇴', confederation: 'CAF', fifaPoints: 1296.5, marketValueEurM: 64, stadium: 'Estadio 11 de Novembro' },
  { id: 'ZAM', name: 'Zambia', flag: '🇿🇲', confederation: 'CAF', fifaPoints: 1278.3, marketValueEurM: 38, stadium: 'National Heroes Stadium' },
  { id: 'UGA', name: 'Uganda', flag: '🇺🇬', confederation: 'CAF', fifaPoints: 1270.4, marketValueEurM: 18, stadium: 'Mandela National Stadium' },
  { id: 'EQG', name: 'Guinea Khatulistiwa', flag: '🇬🇶', confederation: 'CAF', fifaPoints: 1255.1, marketValueEurM: 28, stadium: 'Estadio de Malabo' },
  { id: 'BEN', name: 'Benin', flag: '🇧🇯', confederation: 'CAF', fifaPoints: 1246.8, marketValueEurM: 22, stadium: 'Stade de l Amitie' },
  { id: 'MOZ', name: 'Mozambik', flag: '🇲🇿', confederation: 'CAF', fifaPoints: 1232.7, marketValueEurM: 24, stadium: 'Estadio do Zimpeto' },
  { id: 'NAM', name: 'Namibia', flag: '🇳🇦', confederation: 'CAF', fifaPoints: 1221.3, marketValueEurM: 12, stadium: 'Independence Stadium' },
  { id: 'TAN', name: 'Tanzania', flag: '🇹🇿', confederation: 'CAF', fifaPoints: 1199.4, marketValueEurM: 14, stadium: 'Benjamin Mkapa National Stadium' },
  { id: 'KEN', name: 'Kenya', flag: '🇰🇪', confederation: 'CAF', fifaPoints: 1197.7, marketValueEurM: 18, stadium: 'Moi International Sports Centre' },
  { id: 'MTN', name: 'Mauritania', flag: '🇲🇷', confederation: 'CAF', fifaPoints: 1185.1, marketValueEurM: 16, stadium: 'Stade Cheikha Ould Boidiya' },
  { id: 'SDN', name: 'Sudan', flag: '🇸🇩', confederation: 'CAF', fifaPoints: 1179.9, marketValueEurM: 11, stadium: 'Al-Hilal Stadium' },
  { id: 'MAD', name: 'Madagaskar', flag: '🇲🇬', confederation: 'CAF', fifaPoints: 1168.4, marketValueEurM: 15, stadium: 'Mahamasina Municipal Stadium' },
  { id: 'COM', name: 'Komoro', flag: '🇰🇲', confederation: 'CAF', fifaPoints: 1162.8, marketValueEurM: 18, stadium: 'Stade Omnisports de Malouzini' },
  { id: 'LBY', name: 'Libya', flag: '🇱🇾', confederation: 'CAF', fifaPoints: 1152.9, marketValueEurM: 14, stadium: 'Tripoli Stadium' },
  { id: 'NIG', name: 'Niger', flag: '🇳🇪', confederation: 'CAF', fifaPoints: 1143.3, marketValueEurM: 10, stadium: 'Stade General Seyni Kountche' },
  { id: 'ZIM', name: 'Zimbabwe', flag: '🇿🇼', confederation: 'CAF', fifaPoints: 1141.7, marketValueEurM: 24, stadium: 'National Sports Stadium' },
  { id: 'CGO', name: 'Kongo', flag: '🇨🇬', confederation: 'CAF', fifaPoints: 1136.4, marketValueEurM: 16, stadium: 'Stade Alphonse Massemba-Debat' },
  { id: 'TOG', name: 'Togo', flag: '🇹🇬', confederation: 'CAF', fifaPoints: 1133.2, marketValueEurM: 19, stadium: 'Stade de Kegue' },
  { id: 'SLE', name: 'Sierra Leone', flag: '🇸🇱', confederation: 'CAF', fifaPoints: 1131.1, marketValueEurM: 15, stadium: 'Siaka Stevens Stadium' },
  { id: 'RWA', name: 'Rwanda', flag: '🇷🇼', confederation: 'CAF', fifaPoints: 1118.4, marketValueEurM: 9, stadium: 'Amahoro Stadium' },
  { id: 'GAM', name: 'Gambia', flag: '🇬🇲', confederation: 'CAF', fifaPoints: 1114.8, marketValueEurM: 26, stadium: 'Independence Stadium, Bakau' },
  { id: 'MWI', name: 'Malawi', flag: '🇲🇼', confederation: 'CAF', fifaPoints: 1098.6, marketValueEurM: 8, stadium: 'Bingu National Stadium' },
  { id: 'CTA', name: 'Republik Afrika Tengah', flag: '🇨🇫', confederation: 'CAF', fifaPoints: 1082.4, marketValueEurM: 16, stadium: 'Barthelemy Boganda Stadium' },
  { id: 'GNB', name: 'Guinea-Bissau', flag: '🇬🇼', confederation: 'CAF', fifaPoints: 1074.9, marketValueEurM: 22, stadium: 'Estadio 24 de Setembro' },
  { id: 'BDI', name: 'Burundi', flag: '🇧🇮', confederation: 'CAF', fifaPoints: 1070.3, marketValueEurM: 10, stadium: 'Intwari Stadium' },
  { id: 'ETH', name: 'Etiopia', flag: '🇪🇹', confederation: 'CAF', fifaPoints: 1054.1, marketValueEurM: 7, stadium: 'Addis Ababa Stadium' },
  { id: 'BOT', name: 'Botswana', flag: '🇧🇼', confederation: 'CAF', fifaPoints: 1050.8, marketValueEurM: 6, stadium: 'Obed Itani Chilume Stadium' },
  { id: 'LBR', name: 'Liberia', flag: '🇱🇷', confederation: 'CAF', fifaPoints: 1044.5, marketValueEurM: 9, stadium: 'Samuel Kanyon Doe Complex' },
  { id: 'LES', name: 'Lesotho', flag: '🇱🇸', confederation: 'CAF', fifaPoints: 1039.2, marketValueEurM: 4, stadium: 'Setsoto Stadium' },
  { id: 'SWZ', name: 'Eswatini', flag: '🇸🇿', confederation: 'CAF', fifaPoints: 1015.4, marketValueEurM: 4, stadium: 'Somhlolo National Stadium' },
  { id: 'SSD', name: 'Sudan Selatan', flag: '🇸🇸', confederation: 'CAF', fifaPoints: 974.6, marketValueEurM: 5, stadium: 'Juba Stadium' },
  { id: 'MRI', name: 'Mauritius', flag: '🇲🇺', confederation: 'CAF', fifaPoints: 938.2, marketValueEurM: 4, stadium: 'Cote d Or National Complex' },
  { id: 'CHA', name: 'Chad', flag: '🇹🇩', confederation: 'CAF', fifaPoints: 929.5, marketValueEurM: 5, stadium: 'Stade Omnisports Idriss Mahamat' },
  { id: 'STP', name: 'Sao Tome dan Principe', flag: '🇸🇹', confederation: 'CAF', fifaPoints: 891.2, marketValueEurM: 3, stadium: 'Estadio Nacional 12 de Julho' },
  { id: 'DJI', name: 'Djibouti', flag: '🇩🇯', confederation: 'CAF', fifaPoints: 877.4, marketValueEurM: 2, stadium: 'El Hadj Hassan Gouled Stadium' },
  { id: 'SEY', name: 'Seychelles', flag: '🇸🇨', confederation: 'CAF', fifaPoints: 831.2, marketValueEurM: 2, stadium: 'Stade Linite' },
  { id: 'SOM', name: 'Somalia', flag: '🇸🇴', confederation: 'CAF', fifaPoints: 829.8, marketValueEurM: 2, stadium: 'Mogadishu Stadium' },
  { id: 'ERI', name: 'Eritrea', flag: '🇪🇷', confederation: 'CAF', fifaPoints: 825.0, marketValueEurM: 2, stadium: 'Cicero Stadium' },

  // ==================== CONCACAF (35 Qualifiers) ====================
  {
    id: 'USA', name: 'Amerika Serikat', flag: '🇺🇸', confederation: 'CONCACAF', fifaPoints: 1664.9, marketValueEurM: 410, stadium: 'MetLife Stadium, New Jersey',
    stars: [{ name: 'Christian Pulisic', position: 'FWD', rating: 84, mv: 50 }, { name: 'Weston McKennie', position: 'MID', rating: 80, mv: 24 }],
  },
  {
    id: 'MEX', name: 'Meksiko', flag: '🇲🇽', confederation: 'CONCACAF', fifaPoints: 1635.7, marketValueEurM: 245, stadium: 'Estadio Azteca, Mexico City',
    stars: [{ name: 'Santiago Gimenez', position: 'FWD', rating: 82, mv: 40 }, { name: 'Edson Alvarez', position: 'MID', rating: 81, mv: 35 }],
  },
  {
    id: 'CAN', name: 'Kanada', flag: '🇨🇦', confederation: 'CONCACAF', fifaPoints: 1515.9, marketValueEurM: 215, stadium: 'BMO Field, Toronto',
    stars: [{ name: 'Alphonso Davies', position: 'DEF', rating: 85, mv: 50 }, { name: 'Jonathan David', position: 'FWD', rating: 84, mv: 45 }],
  },
  { id: 'PAN', name: 'Panama', flag: '🇵🇦', confederation: 'CONCACAF', fifaPoints: 1504.4, marketValueEurM: 32, stadium: 'Estadio Rommel Fernandez' },
  { id: 'CRC', name: 'Kosta Rika', flag: '🇨🇷', confederation: 'CONCACAF', fifaPoints: 1454.9, marketValueEurM: 38, stadium: 'Estadio Nacional, San Jose' },
  { id: 'JAM', name: 'Jamaika', flag: '🇯🇲', confederation: 'CONCACAF', fifaPoints: 1390.8, marketValueEurM: 92, stadium: 'Independence Park, Kingston', stars: [{ name: 'Leon Bailey', position: 'FWD', rating: 82, mv: 38 }] },
  { id: 'HON', name: 'Honduras', flag: '🇭🇳', confederation: 'CONCACAF', fifaPoints: 1326.1, marketValueEurM: 24, stadium: 'Estadio Nacional Chelato Ucles' },
  { id: 'SLV', name: 'El Salvador', flag: '🇸🇻', confederation: 'CONCACAF', fifaPoints: 1288.4, marketValueEurM: 12, stadium: 'Estadio Cuscatlan' },
  { id: 'HAI', name: 'Haiti', flag: '🇭🇹', confederation: 'CONCACAF', fifaPoints: 1287.2, marketValueEurM: 22, stadium: 'Stade Sylvio Cator' },
  { id: 'CUW', name: 'Curacao', flag: '🇨🇼', confederation: 'CONCACAF', fifaPoints: 1272.6, marketValueEurM: 28, stadium: 'Ergilio Hato Stadium' },
  { id: 'TRI', name: 'Trinidad & Tobago', flag: '🇹🇹', confederation: 'CONCACAF', fifaPoints: 1219.4, marketValueEurM: 14, stadium: 'Hasely Crawford Stadium' },
  { id: 'GUA', name: 'Guatemala', flag: '🇬🇹', confederation: 'CONCACAF', fifaPoints: 1201.3, marketValueEurM: 11, stadium: 'Estadio Doroteo Guamuch Flores' },
  { id: 'NCA', name: 'Nikaragua', flag: '🇳🇮', confederation: 'CONCACAF', fifaPoints: 1114.6, marketValueEurM: 6, stadium: 'Estadio Nacional, Managua' },
  { id: 'SUR', name: 'Suriname', flag: '🇸🇷', confederation: 'CONCACAF', fifaPoints: 1109.2, marketValueEurM: 29, stadium: 'Franklin Essed Stadion' },
  { id: 'DOM', name: 'Republik Dominika', flag: '🇩🇴', confederation: 'CONCACAF', fifaPoints: 1085.4, marketValueEurM: 14, stadium: 'Estadio Olimpico Felix Sanchez' },
  { id: 'GUY', name: 'Guyana', flag: '🇬🇾', confederation: 'CONCACAF', fifaPoints: 1054.1, marketValueEurM: 8, stadium: 'Leonora Track & Field Facility' },
  { id: 'PUR', name: 'Puerto Riko', flag: '🇵🇷', confederation: 'CONCACAF', fifaPoints: 1039.8, marketValueEurM: 6, stadium: 'Estadio Juan Ramon Loubriel' },
  { id: 'LCA', name: 'Saint Lucia', flag: '🇱🇨', confederation: 'CONCACAF', fifaPoints: 1002.4, marketValueEurM: 4, stadium: 'Daren Sammy Cricket Ground' },
  { id: 'CUB', name: 'Kuba', flag: '🇨🇺', confederation: 'CONCACAF', fifaPoints: 998.5, marketValueEurM: 7, stadium: 'Estadio Antonio Maceo' },
  { id: 'BER', name: 'Bermuda', flag: '🇧🇲', confederation: 'CONCACAF', fifaPoints: 985.3, marketValueEurM: 5, stadium: 'Bermuda National Stadium' },
  { id: 'GRN', name: 'Grenada', flag: '🇬🇩', confederation: 'CONCACAF', fifaPoints: 964.2, marketValueEurM: 4, stadium: 'Kirani James Athletic Stadium' },
  { id: 'ATG', name: 'Antigua & Barbuda', flag: '🇦🇬', confederation: 'CONCACAF', fifaPoints: 958.4, marketValueEurM: 3, stadium: 'Sir Vivian Richards Stadium' },
  { id: 'SKN', name: 'Saint Kitts & Nevis', flag: '🇰🇳', confederation: 'CONCACAF', fifaPoints: 949.7, marketValueEurM: 4, stadium: 'Warner Park' },
  { id: 'VIN', name: 'Saint Vincent', flag: '🇻🇨', confederation: 'CONCACAF', fifaPoints: 941.2, marketValueEurM: 3, stadium: 'Arnos Vale Stadium' },
  { id: 'BRB', name: 'Barbados', flag: '🇧🇧', confederation: 'CONCACAF', fifaPoints: 932.8, marketValueEurM: 3, stadium: 'Wildey Turf' },
  { id: 'MSR', name: 'Montserrat', flag: '🇲🇸', confederation: 'CONCACAF', fifaPoints: 912.6, marketValueEurM: 3, stadium: 'Blakes Estate Stadium' },
  { id: 'BLZ', name: 'Belize', flag: '🇧🇿', confederation: 'CONCACAF', fifaPoints: 901.4, marketValueEurM: 2, stadium: 'FFB Stadium' },
  { id: 'DMA', name: 'Dominika', flag: '🇩🇲', confederation: 'CONCACAF', fifaPoints: 896.1, marketValueEurM: 2, stadium: 'Windsor Park, Roseau' },
  { id: 'CAY', name: 'Kepulauan Cayman', flag: '🇰🇾', confederation: 'CONCACAF', fifaPoints: 874.2, marketValueEurM: 2, stadium: 'Truman Bodden Complex' },
  { id: 'ARU', name: 'Aruba', flag: '🇦🇼', confederation: 'CONCACAF', fifaPoints: 867.5, marketValueEurM: 3, stadium: 'Trinidad Stadium' },
  { id: 'BAH', name: 'Bahama', flag: '🇧🇸', confederation: 'CONCACAF', fifaPoints: 834.9, marketValueEurM: 2, stadium: 'Thomas Robinson Stadium' },
  { id: 'VGB', name: 'Kep. Virgin Britania', flag: '🇻🇬', confederation: 'CONCACAF', fifaPoints: 811.3, marketValueEurM: 1, stadium: 'A. O. Shirley Ground' },
  { id: 'TCA', name: 'Turks & Caicos', flag: '🇹🇨', confederation: 'CONCACAF', fifaPoints: 804.6, marketValueEurM: 1, stadium: 'TCIFA National Academy' },
  { id: 'VIR', name: 'Kep. Virgin AS', flag: '🇻🇮', confederation: 'CONCACAF', fifaPoints: 785.2, marketValueEurM: 1, stadium: 'Bethlehem Soccer Stadium' },
  { id: 'AIA', name: 'Anguilla', flag: '🇦🇮', confederation: 'CONCACAF', fifaPoints: 778.9, marketValueEurM: 1, stadium: 'Raymond E. Guishard Center' },

  // ==================== OFC (11) ====================
  {
    id: 'NZL', name: 'Selandia Baru', flag: '🇳🇿', confederation: 'OFC', fifaPoints: 1272.1, marketValueEurM: 38, stadium: 'Eden Park, Auckland',
    stars: [{ name: 'Chris Wood', position: 'FWD', rating: 81, mv: 10 }, { name: 'Liberato Cacace', position: 'DEF', rating: 74, mv: 4 }],
  },
  { id: 'NCL', name: 'Kaledonia Baru', flag: '🇳🇨', confederation: 'OFC', fifaPoints: 1034.6, marketValueEurM: 5, stadium: 'Stade Numa-Daly, Noumea' },
  { id: 'SOL', name: 'Kepulauan Solomon', flag: '🇸🇧', confederation: 'OFC', fifaPoints: 1031.2, marketValueEurM: 3, stadium: 'National Stadium, Honiara' },
  { id: 'FIJ', name: 'Fiji', flag: '🇫🇯', confederation: 'OFC', fifaPoints: 1028.9, marketValueEurM: 3, stadium: 'HFC Bank Stadium, Suva' },
  { id: 'TAH', name: 'Tahiti', flag: '🇵🇫', confederation: 'OFC', fifaPoints: 1018.4, marketValueEurM: 4, stadium: 'Stade Pater, Pirae' },
  { id: 'VAN', name: 'Vanuatu', flag: '🇻🇺', confederation: 'OFC', fifaPoints: 991.8, marketValueEurM: 2, stadium: 'VFF Freshwater Stadium' },
  { id: 'PNG', name: 'Papua Nugini', flag: '🇵🇬', confederation: 'OFC', fifaPoints: 969.5, marketValueEurM: 2, stadium: 'PNG Football Stadium' },
  { id: 'SAM', name: 'Samoa', flag: '🇼🇸', confederation: 'OFC', fifaPoints: 874.2, marketValueEurM: 1, stadium: 'FFS Football Stadium' },
  { id: 'COK', name: 'Kepulauan Cook', flag: '🇨🇰', confederation: 'OFC', fifaPoints: 861.4, marketValueEurM: 1, stadium: 'CIFA Academy Field' },
  { id: 'ASA', name: 'Samoa Amerika', flag: '🇦🇸', confederation: 'OFC', fifaPoints: 858.9, marketValueEurM: 1, stadium: 'Pago Park Soccer Stadium' },
  { id: 'TGA', name: 'Tonga', flag: '🇹🇴', confederation: 'OFC', fifaPoints: 834.6, marketValueEurM: 1, stadium: 'Loto-Tonga Soka Centre' },
];

function buildSquad(seed: SeedTeam): Player[] {
  const realSquad = getRealSquadForTeam(seed.id);
  if (realSquad.length !== 11) {
    throw new Error(`Expected 11 real squad players for ${seed.id}, got ${realSquad.length}`);
  }

  return realSquad.map((p, idx) => ({
    id: `${seed.id}_P${idx + 1}`,
    teamId: seed.id,
    name: p.name,
    position: p.position,
    rating: p.rating,
    marketValueEurM: p.mv,
    goals: 0,
    assists: 0,
    matchesPlayed: 0,
    motmCount: 0,
    yellowCards: 0,
    redCards: 0,
    totalRatingPoints: 0,
  }));
}

export function createInitialTeamsAndPlayers(): {
  teams: Record<string, Team>;
  players: Record<string, Player[]>;
} {
  const sortedSeeds = [...RAW_TEAMS].sort((a, b) => b.fifaPoints - a.fifaPoints);
  const teams: Record<string, Team> = {};
  const players: Record<string, Player[]> = {};

  sortedSeeds.forEach((seed, idx) => {
    const rank = idx + 1;
    const squad = buildSquad(seed);
    const starterSum = squad.reduce((sum, p) => sum + p.marketValueEurM, 0);
    const calibratedMv = Math.round(Math.max(seed.marketValueEurM, starterSum * 1.15) * 10) / 10;

    teams[seed.id] = {
      id: seed.id,
      name: seed.name,
      flag: seed.flag,
      confederation: seed.confederation,
      isHost: false,
      fifaPoints: seed.fifaPoints,
      pendingPointsDelta: 0,
      initialFifaPoints: seed.fifaPoints,
      rank,
      previousRank: rank,
      marketValueEurM: calibratedMv,
      stadium: seed.stadium,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      qualifiedForWorldCup: false,
      qualificationNote: undefined,
    };
    players[seed.id] = squad;
  });

  return { teams, players };
}
