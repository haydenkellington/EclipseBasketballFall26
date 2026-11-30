export interface Player {
  id: string;
  name: string;
  team: string;
  teamAbbr: string;
  number: string;
  position: 'G' | 'F' | 'C' | '—';
  experienceGroup: 'veteran' | 'early';
  /** Base clutch make probability (0-100) */
  baseClutch: number;
  /** X-axis score (shot volume / situational creation, ~7-39) */
  creationIndex: number;
  /** Strengths used for deterministic situational adjustments */
  perimeterRating: number;
  interiorRating: number;
  deepRangeRating: number;
  cornerRating: number;
  clutchFactor: number;
  /** Whether this player is eligible for clean boundary/star callout labels */
  notable?: boolean;
}

export interface ScenarioInputs {
  timeRemaining: string;
  quarter: string;
  defensiveTeam: string;
  defender: string;
  offensiveTeam: string;
}

export interface EvaluatedPlayer extends Player {
  makeProb: number;
  makeProbExact: number;
  xValue: number;
}

export interface ShotLocation {
  id: string;
  label: string;
  /** Coordinates in the half-court SVG viewBox (0..500 wide, 0..470 tall; baseline at bottom y=460) */
  x: number;
  y: number;
  radius: number;
  zoneType: 'deep' | 'wing3' | 'top3' | 'corner3' | 'paint' | 'rim';
  makeProb: number;
}

export const TEAM_ABBR: Record<string, string> = {
  Celtics: 'BOS',
  Mavericks: 'DAL',
  Timberwolves: 'MIN',
  Knicks: 'NYK',
  Thunder: 'OKC',
  Nuggets: 'DEN',
  Warriors: 'GSW',
  Suns: 'PHX',
  Lakers: 'LAL',
  Cavaliers: 'CLE',
  Pacers: 'IND',
  Clippers: 'LAC',
  Bucks: 'MIL',
  Heat: 'MIA',
  Grizzlies: 'MEM',
  Hawks: 'ATL',
  Magic: 'ORL',
  Spurs: 'SAS',
  Rockets: 'HOU',
  Sixers: 'PHI',
  Pelicans: 'NOP',
  Kings: 'SAC',
};

export const TEAMS: string[] = [
  'Celtics',
  'Mavericks',
  'Timberwolves',
  'Knicks',
  'Thunder',
  'Nuggets',
  'Warriors',
  'Suns',
  'Lakers',
  'Cavaliers',
  'Pacers',
  'Clippers',
  'Bucks',
  'Heat',
  'Grizzlies',
  'Hawks',
  'Magic',
  'Spurs',
  'Rockets',
  'Sixers',
  'Pelicans',
  'Kings',
];

export interface DefenderProfile {
  name: string;
  team: string;
  perimeterDefense: number;
  interiorDefense: number;
}

export const DEFENDERS: DefenderProfile[] = [
  { name: 'Jrue Holiday', team: 'Celtics', perimeterDefense: 9.2, interiorDefense: 6.5 },
  { name: 'Derrick White', team: 'Celtics', perimeterDefense: 8.8, interiorDefense: 7.4 },
  { name: 'Luguentz Dort', team: 'Thunder', perimeterDefense: 9.3, interiorDefense: 6.2 },
  { name: 'Jaden McDaniels', team: 'Timberwolves', perimeterDefense: 9.1, interiorDefense: 7.6 },
  { name: 'Rudy Gobert', team: 'Timberwolves', perimeterDefense: 5.5, interiorDefense: 9.7 },
  { name: 'OG Anunoby', team: 'Knicks', perimeterDefense: 9.2, interiorDefense: 7.8 },
  { name: 'Victor Wembanyama', team: 'Spurs', perimeterDefense: 7.4, interiorDefense: 9.9 },
  { name: 'Bam Adebayo', team: 'Heat', perimeterDefense: 8.2, interiorDefense: 9.1 },
  { name: 'Anthony Davis', team: 'Lakers', perimeterDefense: 7.3, interiorDefense: 9.6 },
  { name: 'Alex Caruso', team: 'Thunder', perimeterDefense: 9.0, interiorDefense: 6.4 },
  { name: 'Kawhi Leonard', team: 'Clippers', perimeterDefense: 8.9, interiorDefense: 7.5 },
  { name: 'Evan Mobley', team: 'Cavaliers', perimeterDefense: 7.6, interiorDefense: 9.2 },
];

const CORE_PLAYERS: Player[] = [
  {
    id: 'luka-doncic',
    name: 'Luka Doncic',
    team: 'Mavericks',
    teamAbbr: 'DAL',
    number: '77',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 63.4,
    creationIndex: 36.8,
    perimeterRating: 92,
    interiorRating: 85,
    deepRangeRating: 84,
    cornerRating: 78,
    clutchFactor: 96,
    notable: true,
  },
  {
    id: 'anthony-edwards',
    name: 'Anthony Edwards',
    team: 'Timberwolves',
    teamAbbr: 'MIN',
    number: '5',
    position: 'G',
    experienceGroup: 'early',
    baseClutch: 59.1,
    creationIndex: 33.4,
    perimeterRating: 86,
    interiorRating: 88,
    deepRangeRating: 76,
    cornerRating: 80,
    clutchFactor: 91,
    notable: true,
  },
  {
    id: 'jalen-brunson',
    name: 'Jalen Brunson',
    team: 'Knicks',
    teamAbbr: 'NYK',
    number: '11',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 57.2,
    creationIndex: 31.8,
    perimeterRating: 88,
    interiorRating: 82,
    deepRangeRating: 71,
    cornerRating: 84,
    clutchFactor: 92,
    notable: true,
  },
  {
    id: 'shai-gilgeous-alexander',
    name: 'Shai Gilgeous-Alexander',
    team: 'Thunder',
    teamAbbr: 'OKC',
    number: '2',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 56.1,
    creationIndex: 34.1,
    perimeterRating: 82,
    interiorRating: 92,
    deepRangeRating: 63,
    cornerRating: 79,
    clutchFactor: 90,
    notable: true,
  },
  {
    id: 'stephen-curry',
    name: 'Stephen Curry',
    team: 'Warriors',
    teamAbbr: 'GSW',
    number: '30',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 54.8,
    creationIndex: 32.5,
    perimeterRating: 98,
    interiorRating: 76,
    deepRangeRating: 97,
    cornerRating: 95,
    clutchFactor: 93,
    notable: true,
  },
  {
    id: 'nikola-jokic',
    name: 'Nikola Jokic',
    team: 'Nuggets',
    teamAbbr: 'DEN',
    number: '15',
    position: 'C',
    experienceGroup: 'veteran',
    baseClutch: 55.6,
    creationIndex: 28.4,
    perimeterRating: 79,
    interiorRating: 96,
    deepRangeRating: 66,
    cornerRating: 75,
    clutchFactor: 94,
    notable: true,
  },
  {
    id: 'jayson-tatum',
    name: 'Jayson Tatum',
    team: 'Celtics',
    teamAbbr: 'BOS',
    number: '0',
    position: 'F',
    experienceGroup: 'veteran',
    baseClutch: 52.4,
    creationIndex: 30.8,
    perimeterRating: 85,
    interiorRating: 84,
    deepRangeRating: 74,
    cornerRating: 83,
    clutchFactor: 86,
    notable: true,
  },
  {
    id: 'kevin-durant',
    name: 'Kevin Durant',
    team: 'Suns',
    teamAbbr: 'PHX',
    number: '35',
    position: 'F',
    experienceGroup: 'veteran',
    baseClutch: 54.1,
    creationIndex: 27.6,
    perimeterRating: 91,
    interiorRating: 84,
    deepRangeRating: 78,
    cornerRating: 89,
    clutchFactor: 88,
    notable: true,
  },
  {
    id: 'devin-booker',
    name: 'Devin Booker',
    team: 'Suns',
    teamAbbr: 'PHX',
    number: '1',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 50.8,
    creationIndex: 31.2,
    perimeterRating: 87,
    interiorRating: 79,
    deepRangeRating: 72,
    cornerRating: 85,
    clutchFactor: 84,
    notable: true,
  },
  {
    id: 'kyrie-irving',
    name: 'Kyrie Irving',
    team: 'Mavericks',
    teamAbbr: 'DAL',
    number: '11',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 51.4,
    creationIndex: 28.8,
    perimeterRating: 89,
    interiorRating: 86,
    deepRangeRating: 75,
    cornerRating: 87,
    clutchFactor: 90,
    notable: true,
  },
  {
    id: 'lebron-james',
    name: 'LeBron James',
    team: 'Lakers',
    teamAbbr: 'LAL',
    number: '23',
    position: 'F',
    experienceGroup: 'veteran',
    baseClutch: 49.5,
    creationIndex: 29.5,
    perimeterRating: 79,
    interiorRating: 91,
    deepRangeRating: 72,
    cornerRating: 78,
    clutchFactor: 89,
    notable: true,
  },
  {
    id: 'donovan-mitchell',
    name: 'Donovan Mitchell',
    team: 'Cavaliers',
    teamAbbr: 'CLE',
    number: '45',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 49.2,
    creationIndex: 31.6,
    perimeterRating: 84,
    interiorRating: 83,
    deepRangeRating: 76,
    cornerRating: 81,
    clutchFactor: 83,
    notable: true,
  },
  {
    id: 'damian-lillard',
    name: 'Damian Lillard',
    team: 'Bucks',
    teamAbbr: 'MIL',
    number: '0',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 48.6,
    creationIndex: 29.8,
    perimeterRating: 89,
    interiorRating: 76,
    deepRangeRating: 94,
    cornerRating: 84,
    clutchFactor: 91,
    notable: true,
  },
  {
    id: 'giannis-antetokounmpo',
    name: 'Giannis Antetokounmpo',
    team: 'Bucks',
    teamAbbr: 'MIL',
    number: '34',
    position: 'F',
    experienceGroup: 'veteran',
    baseClutch: 51.8,
    creationIndex: 34.8,
    perimeterRating: 58,
    interiorRating: 98,
    deepRangeRating: 42,
    cornerRating: 60,
    clutchFactor: 84,
    notable: true,
  },
  {
    id: 'kawhi-leonard',
    name: 'Kawhi Leonard',
    team: 'Clippers',
    teamAbbr: 'LAC',
    number: '2',
    position: 'F',
    experienceGroup: 'veteran',
    baseClutch: 51.2,
    creationIndex: 26.8,
    perimeterRating: 85,
    interiorRating: 85,
    deepRangeRating: 68,
    cornerRating: 86,
    clutchFactor: 87,
    notable: true,
  },
  {
    id: 'victor-wembanyama',
    name: 'Victor Wembanyama',
    team: 'Spurs',
    teamAbbr: 'SAS',
    number: '1',
    position: 'C',
    experienceGroup: 'early',
    baseClutch: 51.6,
    creationIndex: 30.2,
    perimeterRating: 78,
    interiorRating: 93,
    deepRangeRating: 74,
    cornerRating: 76,
    clutchFactor: 86,
    notable: true,
  },
  {
    id: 'tyrese-haliburton',
    name: 'Tyrese Haliburton',
    team: 'Pacers',
    teamAbbr: 'IND',
    number: '0',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 46.8,
    creationIndex: 26.1,
    perimeterRating: 86,
    interiorRating: 75,
    deepRangeRating: 83,
    cornerRating: 83,
    clutchFactor: 81,
    notable: true,
  },
  {
    id: 'jaylen-brown',
    name: 'Jaylen Brown',
    team: 'Celtics',
    teamAbbr: 'BOS',
    number: '7',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 47.4,
    creationIndex: 35.4,
    perimeterRating: 80,
    interiorRating: 86,
    deepRangeRating: 64,
    cornerRating: 82,
    clutchFactor: 82,
    notable: true,
  },
  {
    id: 'ja-morant',
    name: 'Ja Morant',
    team: 'Grizzlies',
    teamAbbr: 'MEM',
    number: '12',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 44.8,
    creationIndex: 30.4,
    perimeterRating: 72,
    interiorRating: 91,
    deepRangeRating: 60,
    cornerRating: 72,
    clutchFactor: 85,
    notable: true,
  },
  {
    id: 'jimmy-butler',
    name: 'Jimmy Butler',
    team: 'Heat',
    teamAbbr: 'MIA',
    number: '22',
    position: 'F',
    experienceGroup: 'veteran',
    baseClutch: 52.6,
    creationIndex: 25.4,
    perimeterRating: 74,
    interiorRating: 87,
    deepRangeRating: 55,
    cornerRating: 78,
    clutchFactor: 89,
    notable: true,
  },
  {
    id: 'trae-young',
    name: 'Trae Young',
    team: 'Hawks',
    teamAbbr: 'ATL',
    number: '11',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 43.2,
    creationIndex: 32.1,
    perimeterRating: 83,
    interiorRating: 74,
    deepRangeRating: 88,
    cornerRating: 79,
    clutchFactor: 82,
    notable: true,
  },
  {
    id: 'anthony-davis',
    name: 'Anthony Davis',
    team: 'Lakers',
    teamAbbr: 'LAL',
    number: '3',
    position: 'C',
    experienceGroup: 'veteran',
    baseClutch: 48.2,
    creationIndex: 28.1,
    perimeterRating: 64,
    interiorRating: 94,
    deepRangeRating: 45,
    cornerRating: 68,
    clutchFactor: 79,
    notable: true,
  },
  {
    id: 'paolo-banchero',
    name: 'Paolo Banchero',
    team: 'Magic',
    teamAbbr: 'ORL',
    number: '5',
    position: 'F',
    experienceGroup: 'early',
    baseClutch: 44.5,
    creationIndex: 29.2,
    perimeterRating: 75,
    interiorRating: 84,
    deepRangeRating: 61,
    cornerRating: 76,
    clutchFactor: 78,
    notable: true,
  },
  {
    id: 'chet-holmgren',
    name: 'Chet Holmgren',
    team: 'Thunder',
    teamAbbr: 'OKC',
    number: '7',
    position: 'C',
    experienceGroup: 'early',
    baseClutch: 53.5,
    creationIndex: 23.2,
    perimeterRating: 81,
    interiorRating: 89,
    deepRangeRating: 70,
    cornerRating: 82,
    clutchFactor: 81,
    notable: true,
  },
  {
    id: 'jalen-williams',
    name: 'Jalen Williams',
    team: 'Thunder',
    teamAbbr: 'OKC',
    number: '8',
    position: 'F',
    experienceGroup: 'early',
    baseClutch: 50.2,
    creationIndex: 26.4,
    perimeterRating: 83,
    interiorRating: 84,
    deepRangeRating: 68,
    cornerRating: 84,
    clutchFactor: 83,
  },
  {
    id: 'joel-embiid',
    name: 'Joel Embiid',
    team: 'Sixers',
    teamAbbr: 'PHI',
    number: '21',
    position: 'C',
    experienceGroup: 'veteran',
    baseClutch: 51.0,
    creationIndex: 35.1,
    perimeterRating: 78,
    interiorRating: 95,
    deepRangeRating: 65,
    cornerRating: 74,
    clutchFactor: 85,
    notable: true,
  },
  {
    id: 'bam-adebayo',
    name: 'Bam Adebayo',
    team: 'Heat',
    teamAbbr: 'MIA',
    number: '13',
    position: 'C',
    experienceGroup: 'veteran',
    baseClutch: 44.2,
    creationIndex: 26.9,
    perimeterRating: 68,
    interiorRating: 86,
    deepRangeRating: 48,
    cornerRating: 66,
    clutchFactor: 80,
    notable: true,
  },
  {
    id: 'deaaron-fox',
    name: "De'Aaron Fox",
    team: 'Kings',
    teamAbbr: 'SAC',
    number: '5',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 48.9,
    creationIndex: 30.9,
    perimeterRating: 80,
    interiorRating: 87,
    deepRangeRating: 70,
    cornerRating: 78,
    clutchFactor: 91,
  },
  {
    id: 'alperen-sengun',
    name: 'Alperen Sengun',
    team: 'Rockets',
    teamAbbr: 'HOU',
    number: '28',
    position: 'C',
    experienceGroup: 'early',
    baseClutch: 49.0,
    creationIndex: 26.6,
    perimeterRating: 66,
    interiorRating: 90,
    deepRangeRating: 50,
    cornerRating: 65,
    clutchFactor: 82,
  },
  {
    id: 'tyrese-maxey',
    name: 'Tyrese Maxey',
    team: 'Sixers',
    teamAbbr: 'PHI',
    number: '0',
    position: 'G',
    experienceGroup: 'veteran',
    baseClutch: 47.6,
    creationIndex: 30.1,
    perimeterRating: 86,
    interiorRating: 82,
    deepRangeRating: 81,
    cornerRating: 85,
    clutchFactor: 84,
  },
];

// Additional league-wide roster to give the scatter plot an authentic, dense NBA distribution
type SeedPlayer = [
  name: string,
  team: string,
  pos: 'G' | 'F' | 'C',
  exp: 'veteran' | 'early',
  baseClutch: number,
  creationIndex: number,
  notable?: boolean
];

const LEAGUE_ROSTER_SEEDS: SeedPlayer[] = [
  // High-efficiency / lower-volume outliers (top-left like Walker Kessler, Luke Kennard, etc.)
  ['Walker Kessler', 'Spurs', 'C', 'early', 56.2, 15.2, true],
  ['Luke Kennard', 'Grizzlies', 'G', 'veteran', 55.0, 13.4, true],
  ['Rudy Gobert', 'Timberwolves', 'C', 'veteran', 54.4, 13.9, true],
  ['Jarrett Allen', 'Cavaliers', 'C', 'veteran', 55.4, 16.4],
  ['Daniel Gafford', 'Mavericks', 'C', 'veteran', 54.8, 15.6],
  ['Dereck Lively II', 'Mavericks', 'C', 'early', 54.1, 14.3],
  ['Isaiah Hartenstein', 'Thunder', 'C', 'veteran', 52.8, 14.8],
  ['Mitchell Robinson', 'Knicks', 'C', 'veteran', 53.6, 11.4, true],
  ['Grayson Allen', 'Suns', 'G', 'veteran', 52.2, 16.9],
  ['Sam Hauser', 'Celtics', 'F', 'early', 51.8, 14.1],
  ['Payton Pritchard', 'Celtics', 'G', 'veteran', 50.6, 18.8],
  ['Aaron Nesmith', 'Pacers', 'F', 'veteran', 50.4, 17.5],
  ['Isaiah Joe', 'Thunder', 'G', 'veteran', 51.2, 16.8],
  ['Jalen Duren', 'Heat', 'C', 'early', 52.1, 19.6],
  ['Aaron Gordon', 'Nuggets', 'F', 'veteran', 50.8, 18.4],
  ['Michael Porter Jr.', 'Nuggets', 'F', 'veteran', 49.4, 21.6],
  ['Christian Braun', 'Nuggets', 'G', 'early', 48.6, 15.4],
  ['Mikal Bridges', 'Knicks', 'F', 'veteran', 47.9, 21.8],
  ['OG Anunoby', 'Knicks', 'F', 'veteran', 48.8, 19.4],
  ['Josh Hart', 'Knicks', 'G', 'veteran', 46.2, 14.6],
  ['Karl-Anthony Towns', 'Knicks', 'C', 'veteran', 51.6, 26.8],
  ['Derrick White', 'Celtics', 'G', 'veteran', 49.6, 20.6],
  ['Jrue Holiday', 'Celtics', 'G', 'veteran', 46.4, 16.8],
  ['Kristaps Porzingis', 'Celtics', 'C', 'veteran', 52.0, 24.4],
  ['Al Horford', 'Celtics', 'C', 'veteran', 46.8, 12.6],
  ['Naz Reid', 'Timberwolves', 'C', 'veteran', 49.2, 21.2],
  ['Jaden McDaniels', 'Timberwolves', 'F', 'veteran', 44.6, 15.2],
  ['Mike Conley', 'Timberwolves', 'G', 'veteran', 45.4, 13.8, true],
  ['Donte DiVincenzo', 'Timberwolves', 'G', 'veteran', 46.1, 18.6],
  ['Julius Randle', 'Timberwolves', 'F', 'veteran', 46.5, 25.2],
  ['Luguentz Dort', 'Thunder', 'G', 'veteran', 44.8, 15.1],
  ['Cason Wallace', 'Thunder', 'G', 'early', 47.2, 13.6],
  ['Alex Caruso', 'Thunder', 'G', 'veteran', 45.9, 12.2],
  ['Aaron Wiggins', 'Thunder', 'F', 'early', 49.1, 17.8],
  ['Jamal Murray', 'Nuggets', 'G', 'veteran', 48.4, 25.8],
  ['Peyton Watson', 'Nuggets', 'F', 'early', 43.4, 13.1],
  ['Klay Thompson', 'Mavericks', 'G', 'veteran', 45.8, 21.4],
  ['P.J. Washington', 'Mavericks', 'F', 'veteran', 44.2, 17.6],
  ['Naji Marshall', 'Mavericks', 'F', 'veteran', 45.0, 15.9],
  ['Andrew Wiggins', 'Warriors', 'F', 'veteran', 45.2, 20.8],
  ['Jonathan Kuminga', 'Warriors', 'F', 'early', 46.6, 22.4],
  ['Brandin Podziemski', 'Warriors', 'G', 'early', 44.1, 15.8],
  ['Draymond Green', 'Warriors', 'F', 'veteran', 42.8, 11.8],
  ['Buddy Hield', 'Warriors', 'G', 'veteran', 46.9, 20.4],
  ['Moses Moody', 'Warriors', 'G', 'early', 45.6, 16.2],
  ['Kevon Looney', 'Warriors', 'C', 'veteran', 40.4, 10.2, true],
  ['Bradley Beal', 'Suns', 'G', 'veteran', 47.0, 22.8],
  ['Tyus Jones', 'Suns', 'G', 'veteran', 46.4, 16.4],
  ['Royce O\'Neale', 'Suns', 'F', 'veteran', 43.8, 13.2],
  ['Ryan Dunn', 'Suns', 'F', 'early', 41.2, 12.8],
  ['Austin Reaves', 'Lakers', 'G', 'early', 48.2, 21.6],
  ['Rui Hachimura', 'Lakers', 'F', 'veteran', 47.4, 17.4],
  ['Dalton Knecht', 'Lakers', 'G', 'early', 45.8, 18.2],
  ['Gabe Vincent', 'Lakers', 'G', 'veteran', 39.2, 12.4],
  ['Max Christie', 'Lakers', 'G', 'early', 42.6, 13.5],
  ['Darius Garland', 'Cavaliers', 'G', 'veteran', 48.8, 24.6],
  ['Evan Mobley', 'Cavaliers', 'F', 'early', 50.6, 21.9],
  ['Max Strus', 'Cavaliers', 'G', 'veteran', 44.4, 16.6],
  ['Caris LeVert', 'Cavaliers', 'G', 'veteran', 43.9, 20.2],
  ['Isaac Okoro', 'Cavaliers', 'F', 'veteran', 45.2, 12.9],
  ['Georges Niang', 'Cavaliers', 'F', 'veteran', 44.0, 14.8],
  ['Pascal Siakam', 'Pacers', 'F', 'veteran', 49.8, 24.2],
  ['Myles Turner', 'Pacers', 'C', 'veteran', 48.4, 19.8],
  ['Andrew Nembhard', 'Pacers', 'G', 'early', 45.0, 16.5],
  ['Bennedict Mathurin', 'Pacers', 'G', 'early', 46.2, 21.4],
  ['Obi Toppin', 'Pacers', 'F', 'veteran', 49.5, 17.2],
  ['T.J. McConnell', 'Pacers', 'G', 'veteran', 47.1, 18.5],
  ['James Harden', 'Clippers', 'G', 'veteran', 47.8, 27.2],
  ['Norman Powell', 'Clippers', 'G', 'veteran', 51.4, 24.8],
  ['Ivica Zubac', 'Clippers', 'C', 'veteran', 52.4, 19.1],
  ['Terance Mann', 'Clippers', 'G', 'veteran', 44.2, 13.4],
  ['Derrick Jones Jr.', 'Clippers', 'F', 'veteran', 46.0, 15.0],
  ['Khris Middleton', 'Bucks', 'F', 'veteran', 46.6, 20.4],
  ['Brook Lopez', 'Bucks', 'C', 'veteran', 45.8, 16.0],
  ['Bobby Portis', 'Bucks', 'F', 'veteran', 45.1, 21.0],
  ['Gary Trent Jr.', 'Bucks', 'G', 'veteran', 42.4, 17.2],
  ['AJ Green', 'Bucks', 'G', 'early', 48.6, 13.8],
  ['Tyler Herro', 'Heat', 'G', 'veteran', 48.0, 26.2],
  ['Terry Rozier', 'Heat', 'G', 'veteran', 41.2, 21.6],
  ['Jaime Jaquez Jr.', 'Heat', 'F', 'early', 44.0, 17.8],
  ['Nikola Jovic', 'Heat', 'F', 'early', 43.2, 16.4],
  ['Duncan Robinson', 'Heat', 'G', 'veteran', 46.8, 17.0],
  ['Haywood Highsmith', 'Heat', 'F', 'veteran', 44.5, 11.9],
  ['Jaren Jackson Jr.', 'Grizzlies', 'F', 'veteran', 48.2, 26.4],
  ['Desmond Bane', 'Grizzlies', 'G', 'veteran', 47.8, 23.8],
  ['Santi Aldama', 'Grizzlies', 'F', 'early', 46.4, 18.6],
  ['Zach Edey', 'Grizzlies', 'C', 'early', 51.2, 16.8],
  ['Jaylen Wells', 'Grizzlies', 'F', 'early', 44.8, 15.4],
  ['Scotty Pippen Jr.', 'Grizzlies', 'G', 'early', 43.6, 17.6],
  ['Brandon Clarke', 'Grizzlies', 'F', 'veteran', 48.0, 16.1],
  ['Jalen Johnson', 'Hawks', 'F', 'early', 48.6, 23.4],
  ['De\'Andre Hunter', 'Hawks', 'F', 'veteran', 47.2, 21.8],
  ['Dyson Daniels', 'Hawks', 'G', 'early', 42.6, 17.4],
  ['Zaccharie Risacher', 'Hawks', 'F', 'early', 40.4, 18.0],
  ['Clint Capela', 'Hawks', 'C', 'veteran', 49.4, 15.6],
  ['Onyeka Okongwu', 'Hawks', 'C', 'veteran', 50.0, 16.4],
  ['Bogdan Bogdanovic', 'Hawks', 'G', 'veteran', 44.2, 20.6],
  ['Franz Wagner', 'Magic', 'F', 'early', 48.8, 27.4],
  ['Jalen Suggs', 'Magic', 'G', 'early', 43.4, 21.2],
  ['Kentavious Caldwell-Pope', 'Magic', 'G', 'veteran', 43.0, 14.0],
  ['Wendell Carter Jr.', 'Magic', 'C', 'veteran', 45.6, 15.4],
  ['Moritz Wagner', 'Magic', 'C', 'veteran', 51.4, 19.6],
  ['Anthony Black', 'Magic', 'G', 'early', 41.8, 14.6],
  ['Jonathan Isaac', 'Magic', 'F', 'veteran', 43.2, 13.8],
  ['Devin Vassell', 'Spurs', 'G', 'veteran', 46.2, 22.8],
  ['Chris Paul', 'Spurs', 'G', 'veteran', 43.4, 14.2, true],
  ['Jeremy Sochan', 'Spurs', 'F', 'early', 44.8, 18.2],
  ['Stephon Castle', 'Spurs', 'G', 'early', 39.8, 18.8],
  ['Keldon Johnson', 'Spurs', 'F', 'veteran', 44.6, 19.4],
  ['Harrison Barnes', 'Spurs', 'F', 'veteran', 47.4, 15.2],
  ['Jalen Green', 'Rockets', 'G', 'early', 43.2, 28.6, true],
  ['Fred VanVleet', 'Rockets', 'G', 'veteran', 42.8, 20.8],
  ['Jabari Smith Jr.', 'Rockets', 'F', 'early', 44.0, 17.6],
  ['Amen Thompson', 'Rockets', 'F', 'early', 47.2, 16.8],
  ['Tari Eason', 'Rockets', 'F', 'early', 46.6, 17.4],
  ['Dillon Brooks', 'Rockets', 'F', 'veteran', 42.0, 18.4],
  ['Reed Sheppard', 'Rockets', 'G', 'early', 38.4, 13.6],
  ['Paul George', 'Sixers', 'F', 'veteran', 45.6, 24.4],
  ['Jared McCain', 'Sixers', 'G', 'early', 47.8, 22.2],
  ['Kelly Oubre Jr.', 'Sixers', 'F', 'veteran', 42.4, 19.8],
  ['Caleb Martin', 'Sixers', 'F', 'veteran', 42.2, 14.8],
  ['Kyle Lowry', 'Sixers', 'G', 'veteran', 36.2, 11.4, true],
  ['Zion Williamson', 'Pelicans', 'F', 'veteran', 50.8, 29.4],
  ['Brandon Ingram', 'Pelicans', 'F', 'veteran', 46.4, 26.8],
  ['CJ McCollum', 'Pelicans', 'G', 'veteran', 44.6, 25.0],
  ['Trey Murphy III', 'Pelicans', 'F', 'early', 48.2, 22.4],
  ['Herb Jones', 'Pelicans', 'F', 'early', 44.4, 14.6],
  ['Jose Alvarado', 'Pelicans', 'G', 'early', 41.0, 15.8],
  ['Yves Missi', 'Pelicans', 'C', 'early', 47.6, 14.2],
  ['Domantas Sabonis', 'Kings', 'C', 'veteran', 53.8, 21.8],
  ['DeMar DeRozan', 'Kings', 'F', 'veteran', 48.4, 25.6],
  ['Keegan Murray', 'Kings', 'F', 'early', 44.8, 17.4],
  ['Malik Monk', 'Kings', 'G', 'veteran', 46.0, 23.2],
  ['Keon Ellis', 'Kings', 'G', 'early', 46.2, 12.8],
  // Lower-end / low-volume / low-efficiency boundary points for realistic visual spread
  ['Bismack Biyombo', 'Spurs', 'C', 'veteran', 41.6, 8.2, true],
  ['Mason Plumlee', 'Suns', 'C', 'veteran', 46.8, 8.6, true],
  ['Joe Ingles', 'Timberwolves', 'F', 'veteran', 47.4, 9.2],
  ['Dario Saric', 'Nuggets', 'C', 'veteran', 34.4, 9.8, true],
  ['Cody Martin', 'Suns', 'F', 'veteran', 32.8, 11.6, true],
  ['Lonzo Ball', 'Cavaliers', 'G', 'veteran', 38.6, 12.8],
  ['Markelle Fultz', 'Kings', 'G', 'veteran', 27.6, 14.2, true],
  ['Drew Peterson', 'Celtics', 'F', 'early', 24.2, 13.2, true],
  ['Johni Broome', 'Sixers', 'C', 'early', 26.4, 22.8, true],
  ['Kobe Bufkin', 'Hawks', 'G', 'early', 34.8, 18.6],
  ['Rob Dillingham', 'Timberwolves', 'G', 'early', 36.2, 20.1],
  ['Cam Whitmore', 'Rockets', 'F', 'early', 41.4, 23.6],
  ['Devin Carter', 'Kings', 'G', 'early', 38.8, 19.8],
  ['Colby Jones', 'Kings', 'G', 'early', 33.4, 18.8],
  ['Jett Howard', 'Magic', 'F', 'early', 35.6, 17.2],
  ['Julian Strawther', 'Nuggets', 'G', 'early', 41.0, 17.8],
  ['Keyonte George', 'Grizzlies', 'G', 'early', 38.2, 24.4],
  ['Trevor Keels', 'Timberwolves', 'G', 'early', 31.8, 28.4, true],
  ['Maxi Kleber', 'Mavericks', 'F', 'veteran', 39.2, 9.6],
  ['Dwight Powell', 'Mavericks', 'C', 'veteran', 48.2, 9.4],
  ['De\'Anthony Melton', 'Warriors', 'G', 'veteran', 41.8, 19.2],
  ['Jordan Hawkins', 'Pelicans', 'G', 'early', 37.8, 22.0],
  ['Caleb Houstan', 'Magic', 'F', 'early', 52.4, 15.8, true],
  ['Jaxson Hayes', 'Lakers', 'C', 'veteran', 53.2, 14.0],
  ['Neemias Queta', 'Celtics', 'C', 'early', 51.0, 15.4],
  ['Jericho Sims', 'Knicks', 'C', 'early', 50.4, 9.8, true],
  ['Gary Harris', 'Magic', 'G', 'veteran', 41.2, 10.6],
  ['Isaiah Livers', 'Suns', 'F', 'early', 37.4, 10.4],
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return ((h % 1000) + 1000) % 1000;
}

const EXPANDED_PLAYERS: Player[] = LEAGUE_ROSTER_SEEDS.map(
  ([name, team, pos, exp, baseClutch, creationIndex, notable], idx) => {
    const seed = hashString(name);
    const id = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const isGuard = pos === 'G';
    const isCenter = pos === 'C';
    return {
      id: `${id}-${idx}`,
      name,
      team,
      teamAbbr: TEAM_ABBR[team] ?? team.slice(0, 3).toUpperCase(),
      number: String((seed % 44) + 1),
      position: pos,
      experienceGroup: exp,
      baseClutch,
      creationIndex,
      perimeterRating: isGuard ? 74 + (seed % 14) : isCenter ? 56 + (seed % 18) : 68 + (seed % 15),
      interiorRating: isCenter ? 78 + (seed % 15) : isGuard ? 66 + (seed % 15) : 72 + (seed % 15),
      deepRangeRating: isGuard ? 66 + (seed % 16) : isCenter ? 44 + (seed % 18) : 58 + (seed % 16),
      cornerRating: 66 + (seed % 18),
      clutchFactor: 68 + (seed % 16),
      notable,
    };
  }
);

export const PLAYERS: Player[] = [...CORE_PLAYERS, ...EXPANDED_PLAYERS];

export const DEFAULT_SCENARIO: ScenarioInputs = {
  timeRemaining: '0:08',
  quarter: '4',
  defensiveTeam: 'Celtics',
  defender: 'Jrue Holiday',
  offensiveTeam: '',
};

/** Parse time string like "0:08" or "1:45" into total seconds */
function parseTimeSeconds(timeStr: string): number {
  const trimmed = timeStr.trim();
  if (!trimmed) return 10;
  if (trimmed.includes(':')) {
    const [minStr, secStr] = trimmed.split(':');
    const mins = parseInt(minStr, 10) || 0;
    const secs = parseFloat(secStr) || 0;
    return Math.max(0, mins * 60 + secs);
  }
  const num = parseFloat(trimmed);
  return Number.isFinite(num) ? Math.max(0, num) : 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Deterministic illustrative model that computes make probability and scatter-plot position
 * for every player given the current game situation.
 */
export function evaluatePlayersForScenario(scenario: ScenarioInputs): EvaluatedPlayer[] {
  const seconds = parseTimeSeconds(scenario.timeRemaining);
  const quarterStr = scenario.quarter.trim().toUpperCase();
  const isClutchQuarter = quarterStr === '4' || quarterStr === 'OT' || quarterStr === '2OT';
  const isLastSecond = seconds <= 12;

  const defenderObj = DEFENDERS.find(
    (d) => d.name.toLowerCase() === scenario.defender.trim().toLowerCase()
  );
  const perimDef = defenderObj ? defenderObj.perimeterDefense : 7.8;
  const interDef = defenderObj ? defenderObj.interiorDefense : 7.8;

  const offTeamFilter = scenario.offensiveTeam.trim().toLowerCase();
  const defTeamLower = scenario.defensiveTeam.trim().toLowerCase();

  let pool = PLAYERS.filter((p) => {
    if (offTeamFilter) {
      return p.team.toLowerCase().includes(offTeamFilter);
    }
    return true;
  });

  if (pool.length === 0) {
    pool = PLAYERS;
  }

  const evaluated = pool.map((player) => {
    let score = player.baseClutch;

    // Clutch time weighting
    if (isClutchQuarter && isLastSecond) {
      score += (player.clutchFactor - 84) * 0.28;
    } else if (!isClutchQuarter) {
      score += 3.2;
    }

    // Matchup adjustment based on defender profile
    const perimeterLean = player.perimeterRating / (player.perimeterRating + player.interiorRating);
    const defenseDrag =
      perimeterLean * (perimDef - 7.5) * 1.1 +
      (1 - perimeterLean) * (interDef - 7.5) * 1.1;
    score -= defenseDrag;

    // Slight defensive team factor
    if (defTeamLower) {
      const teamMod = ((hashString(defTeamLower + player.id) % 5) - 2) * 0.35;
      score += teamMod;
    }

    // Time pressure adjustment
    if (seconds <= 4) {
      score -= 3.2;
    } else if (seconds >= 24) {
      score += 1.8;
    }

    const makeProbExact = Number(clamp(score, 12.4, 76.8).toFixed(1));
    const makeProb = Math.round(makeProbExact);

    // X value smoothly shifts slightly with context on a 6..42 scale
    const xShift =
      (isLastSecond ? (player.clutchFactor - 82) * 0.07 : -0.8) -
      (perimDef - 8) * 0.35;
    const xValue = Number(clamp(player.creationIndex + xShift, 6.2, 41.5).toFixed(1));

    return {
      ...player,
      makeProb,
      makeProbExact,
      xValue,
    };
  });

  return evaluated.sort((a, b) => b.makeProbExact - a.makeProbExact || b.xValue - a.xValue);
}

/**
 * Computes illustrative half-court shooting probabilities for a given player & matchup context.
 * Coordinates map directly onto the half-court SVG (500 x 470, basket near bottom center (250, 416)).
 */
export function evaluatePlayerShotMap(
  player: Player,
  defensiveTeam: string,
  matchup: string,
  quarter: string,
  timeRemaining: string
): ShotLocation[] {
  const seconds = parseTimeSeconds(timeRemaining);
  const quarterStr = quarter.trim().toUpperCase();
  const isClutch = (quarterStr === '4' || quarterStr === 'OT') && seconds <= 15;

  const defenderObj = DEFENDERS.find(
    (d) => d.name.toLowerCase() === matchup.trim().toLowerCase()
  );
  const perimDef = defenderObj ? defenderObj.perimeterDefense : 8.0;
  const interDef = defenderObj ? defenderObj.interiorDefense : 8.0;
  const teamSeed = hashString(defensiveTeam.trim().toLowerCase() || 'league');

  const clutchPenalty = isClutch ? (100 - player.clutchFactor) * 0.14 : 0;
  const perimPenalty = (perimDef - 7.5) * 1.6;
  const interPenalty = (interDef - 7.5) * 1.8;
  const timePenalty = seconds <= 3 ? 4 : seconds >= 20 ? -2 : 0;

  const calc = (base: number, penalty: number, min: number, max: number, jitterSeed: number) => {
    const jitter = (((teamSeed + jitterSeed) % 5) - 2) * 0.6;
    return Math.round(clamp(base - penalty - clutchPenalty - timePenalty + jitter, min, max));
  };

  return [
    {
      id: 'deep-right',
      label: 'Deep 3 (Above Break)',
      x: 356,
      y: 78,
      radius: 23,
      zoneType: 'deep',
      makeProb: calc(player.deepRangeRating * 0.24 - 4, perimPenalty * 0.7, 5, 34, 1),
    },
    {
      id: 'left-wing-3',
      label: 'Left Wing 3',
      x: 112,
      y: 175,
      radius: 19,
      zoneType: 'wing3',
      makeProb: calc(player.perimeterRating * 0.43, perimPenalty, 18, 52, 2),
    },
    {
      id: 'top-key-3',
      label: 'Top of the Key 3',
      x: 250,
      y: 206,
      radius: 21,
      zoneType: 'top3',
      makeProb: calc(player.perimeterRating * 0.45, perimPenalty, 19, 54, 3),
    },
    {
      id: 'right-wing-3',
      label: 'Right Wing 3',
      x: 392,
      y: 261,
      radius: 14,
      zoneType: 'wing3',
      makeProb: calc(player.perimeterRating * 0.41, perimPenalty, 17, 50, 4),
    },
    {
      id: 'left-corner-3',
      label: 'Left Corner 3',
      x: 52,
      y: 414,
      radius: 16,
      zoneType: 'corner3',
      makeProb: calc(player.cornerRating * 0.46, perimPenalty * 0.85, 22, 56, 5),
    },
    {
      id: 'right-corner-3',
      label: 'Right Corner 3',
      x: 448,
      y: 414,
      radius: 19,
      zoneType: 'corner3',
      makeProb: calc(player.cornerRating * 0.47, perimPenalty * 0.85, 22, 57, 6),
    },
    {
      id: 'paint-left',
      label: 'Left Paint',
      x: 206,
      y: 356,
      radius: 11,
      zoneType: 'paint',
      makeProb: calc(player.interiorRating * 0.62, interPenalty, 34, 72, 7),
    },
    {
      id: 'paint-center',
      label: 'Center Paint',
      x: 256,
      y: 344,
      radius: 11,
      zoneType: 'paint',
      makeProb: calc(player.interiorRating * 0.66, interPenalty, 38, 76, 8),
    },
    {
      id: 'rim-right',
      label: 'Right Restricted Area',
      x: 304,
      y: 406,
      radius: 11,
      zoneType: 'rim',
      makeProb: calc(player.interiorRating * 0.72, interPenalty, 42, 82, 9),
    },
  ];
}
