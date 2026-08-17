import type { Position } from "../types";

/**
 * Bundled fallback roster, ordered by approximate positional consensus rank
 * (best at index 0). Used only when the live Fantasy Football Calculator API
 * call fails (network/CORS/rate limit) so the app still works offline.
 * Bye weeks are placeholders (cycled 5-14) pending the official schedule
 * release and should be corrected once known.
 *
 * Edit this file freely -- it's just a starting point.
 */

export interface RawPlayer {
  name: string;
  team: string;
  position: Position;
}

const QB: [string, string][] = [
  ["Josh Allen", "BUF"],
  ["Lamar Jackson", "BAL"],
  ["Jayden Daniels", "WAS"],
  ["Joe Burrow", "CIN"],
  ["Patrick Mahomes", "KC"],
  ["Jalen Hurts", "PHI"],
  ["C.J. Stroud", "HOU"],
  ["Bo Nix", "DEN"],
  ["Justin Herbert", "LAC"],
  ["Brock Purdy", "SF"],
  ["Jordan Love", "GB"],
  ["Kyler Murray", "ARI"],
  ["Baker Mayfield", "TB"],
  ["Dak Prescott", "DAL"],
  ["Trevor Lawrence", "JAX"],
  ["Caleb Williams", "CHI"],
  ["Matthew Stafford", "LAR"],
  ["Drake Maye", "NE"],
  ["Anthony Richardson", "IND"],
  ["Tua Tagovailoa", "MIA"],
  ["Geno Smith", "LV"],
  ["Sam Darnold", "SEA"],
  ["J.J. McCarthy", "MIN"],
  ["Bryce Young", "CAR"],
];

const RB: [string, string][] = [
  ["Bijan Robinson", "ATL"],
  ["Jahmyr Gibbs", "DET"],
  ["Saquon Barkley", "PHI"],
  ["De'Von Achane", "MIA"],
  ["Ashton Jeanty", "LV"],
  ["Christian McCaffrey", "SF"],
  ["Derrick Henry", "BAL"],
  ["Josh Jacobs", "GB"],
  ["Jonathan Taylor", "IND"],
  ["Bucky Irving", "TB"],
  ["Kyren Williams", "LAR"],
  ["Chase Brown", "CIN"],
  ["James Cook", "BUF"],
  ["Breece Hall", "NYJ"],
  ["Omarion Hampton", "LAC"],
  ["Alvin Kamara", "NO"],
  ["Kenneth Walker III", "SEA"],
  ["TreVeyon Henderson", "NE"],
  ["James Conner", "ARI"],
  ["Joe Mixon", "HOU"],
  ["Chuba Hubbard", "CAR"],
  ["Tony Pollard", "TEN"],
  ["D'Andre Swift", "CHI"],
  ["Aaron Jones", "MIN"],
  ["Rhamondre Stevenson", "NE"],
  ["Javonte Williams", "DAL"],
  ["Nick Chubb", "HOU"],
  ["Isiah Pacheco", "KC"],
  ["Brian Robinson Jr.", "WAS"],
  ["Tank Bigsby", "JAX"],
  ["Jaylen Warren", "PIT"],
  ["Ray Davis", "BUF"],
  ["Zach Charbonnet", "SEA"],
  ["Rachaad White", "TB"],
  ["Najee Harris", "LAC"],
  ["Tyrone Tracy Jr.", "NYG"],
  ["Braelon Allen", "NYJ"],
  ["Bhayshul Tuten", "JAX"],
  ["Zamir White", "LV"],
  ["J.K. Dobbins", "DEN"],
  ["Jerome Ford", "CLE"],
  ["Austin Ekeler", "WAS"],
];

const WR: [string, string][] = [
  ["Ja'Marr Chase", "CIN"],
  ["Justin Jefferson", "MIN"],
  ["CeeDee Lamb", "DAL"],
  ["Amon-Ra St. Brown", "DET"],
  ["Puka Nacua", "LAR"],
  ["Malik Nabers", "NYG"],
  ["Nico Collins", "HOU"],
  ["Brian Thomas Jr.", "JAX"],
  ["A.J. Brown", "PHI"],
  ["Drake London", "ATL"],
  ["Ladd McConkey", "LAC"],
  ["Tyreek Hill", "MIA"],
  ["Marvin Harrison Jr.", "ARI"],
  ["Terry McLaurin", "WAS"],
  ["DK Metcalf", "PIT"],
  ["Davante Adams", "LAR"],
  ["Mike Evans", "TB"],
  ["Garrett Wilson", "NYJ"],
  ["Tee Higgins", "CIN"],
  ["Jaxon Smith-Njigba", "SEA"],
  ["DJ Moore", "CHI"],
  ["Zay Flowers", "BAL"],
  ["Chris Olave", "NO"],
  ["Rome Odunze", "CHI"],
  ["Xavier Worthy", "KC"],
  ["Jameson Williams", "DET"],
  ["Courtland Sutton", "DEN"],
  ["Jordan Addison", "MIN"],
  ["Calvin Ridley", "TEN"],
  ["Jerry Jeudy", "CLE"],
  ["Deebo Samuel", "WAS"],
  ["George Pickens", "DAL"],
  ["Keenan Allen", "LAC"],
  ["Rashee Rice", "KC"],
  ["Christian Kirk", "HOU"],
  ["Tank Dell", "HOU"],
  ["Diontae Johnson", "CLE"],
  ["Jauan Jennings", "SF"],
  ["Josh Downs", "IND"],
  ["Khalil Shakir", "BUF"],
  ["Adam Thielen", "CAR"],
  ["Jakobi Meyers", "LV"],
  ["Michael Pittman Jr.", "IND"],
  ["Ricky Pearsall", "SF"],
  ["Cooper Kupp", "SEA"],
  ["Amari Cooper", "LV"],
  ["Wan'Dale Robinson", "NYG"],
  ["Darnell Mooney", "ATL"],
];

const TE: [string, string][] = [
  ["Brock Bowers", "LV"],
  ["Trey McBride", "ARI"],
  ["Sam LaPorta", "DET"],
  ["George Kittle", "SF"],
  ["Mark Andrews", "BAL"],
  ["T.J. Hockenson", "MIN"],
  ["Evan Engram", "DEN"],
  ["Kyle Pitts", "ATL"],
  ["David Njoku", "CLE"],
  ["Dallas Goedert", "PHI"],
  ["Jake Ferguson", "DAL"],
  ["Colston Loveland", "CHI"],
  ["Tucker Kraft", "GB"],
  ["Dalton Kincaid", "BUF"],
  ["Cade Otton", "TB"],
  ["Isaiah Likely", "BAL"],
  ["Hunter Henry", "NE"],
  ["Pat Freiermuth", "PIT"],
];

// Team defenses, one per team, roughly ordered by plausible fantasy value
// (pass rush + turnover generation). Analyst-tier-only -- no Vegas signal
// exists for DST, see vbd.ts / tiers.ts. Edit freely.
const DST: [string, string][] = [
  ["Denver Broncos", "DEN"],
  ["Pittsburgh Steelers", "PIT"],
  ["Baltimore Ravens", "BAL"],
  ["Houston Texans", "HOU"],
  ["Philadelphia Eagles", "PHI"],
  ["San Francisco 49ers", "SF"],
  ["Kansas City Chiefs", "KC"],
  ["Buffalo Bills", "BUF"],
  ["Minnesota Vikings", "MIN"],
  ["Detroit Lions", "DET"],
  ["Green Bay Packers", "GB"],
  ["Los Angeles Chargers", "LAC"],
  ["New York Jets", "NYJ"],
  ["Cleveland Browns", "CLE"],
  ["Indianapolis Colts", "IND"],
  ["Seattle Seahawks", "SEA"],
  ["Tampa Bay Buccaneers", "TB"],
  ["Dallas Cowboys", "DAL"],
  ["Arizona Cardinals", "ARI"],
  ["New Orleans Saints", "NO"],
  ["Cincinnati Bengals", "CIN"],
  ["Miami Dolphins", "MIA"],
  ["Chicago Bears", "CHI"],
  ["Atlanta Falcons", "ATL"],
  ["Washington Commanders", "WAS"],
  ["Los Angeles Rams", "LAR"],
  ["Jacksonville Jaguars", "JAX"],
  ["New England Patriots", "NE"],
  ["Las Vegas Raiders", "LV"],
  ["Carolina Panthers", "CAR"],
  ["New York Giants", "NYG"],
  ["Tennessee Titans", "TEN"],
];

// One starting kicker per team. Analyst-tier-only, same caveat as DST.
const K: [string, string][] = [
  ["Chris Boswell", "PIT"],
  ["Brandon Aubrey", "DAL"],
  ["Jake Bates", "DET"],
  ["Cameron Dicker", "LAC"],
  ["Harrison Butker", "KC"],
  ["Jake Elliott", "PHI"],
  ["Younghoe Koo", "ATL"],
  ["Ka'imi Fairbairn", "HOU"],
  ["Wil Lutz", "DEN"],
  ["Tyler Bass", "BUF"],
  ["Joshua Karty", "LAR"],
  ["Matt Gay", "WAS"],
  ["Evan McPherson", "CIN"],
  ["Chad Ryland", "ARI"],
  ["Cairo Santos", "CHI"],
  ["Blake Grupe", "NO"],
  ["Jason Myers", "SEA"],
  ["Greg Zuerlein", "NYJ"],
  ["Will Reichard", "MIN"],
  ["Dustin Hopkins", "CLE"],
  ["Cam Little", "JAX"],
  ["Daniel Carlson", "LV"],
  ["Graham Gano", "NYG"],
  ["Joey Slye", "TEN"],
  ["Chase McLaughlin", "TB"],
  ["Spencer Shrader", "IND"],
  ["Jake Moody", "SF"],
  ["Brandon McManus", "GB"],
  ["Eddy Pineiro", "CAR"],
  ["Riley Patterson", "MIA"],
  ["Tyler Loop", "BAL"],
  ["Andy Borregales", "NE"],
];

function toRaw(list: [string, string][], position: Position): RawPlayer[] {
  return list.map(([name, team]) => ({ name, team, position }));
}

export const SAMPLE_PLAYERS_BY_POSITION: Record<Position, RawPlayer[]> = {
  QB: toRaw(QB, "QB"),
  RB: toRaw(RB, "RB"),
  WR: toRaw(WR, "WR"),
  TE: toRaw(TE, "TE"),
  DST: toRaw(DST, "DST"),
  K: toRaw(K, "K"),
};

export function sampleBye(index: number): number {
  return 5 + (index % 10);
}
