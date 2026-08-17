import type { ManualStatType, Position } from "../types";
import type { WeeklyPropLine } from "./oddsApi";
import type { WeeklyProjectionRow } from "./fantasyPros";
import { matchesPlayerName, normalizeName } from "./nameMatch";

/**
 * Compares this week's Vegas player-prop lines against this week's analyst
 * projections (same player, same stat, same units) and produces an
 * Over/Under lean with the raw edge size. Only produced when both a Vegas
 * line and an analyst projection exist for the same player+stat -- there's
 * nothing to lean on with just one side.
 */

// A lean only means something once the gap clears both a minimum absolute
// size (so a 0.2-yard "edge" on a 250-yard line doesn't register) and a
// minimum percentage of the line (so a 1-yard edge on a 5-yard line doesn't
// either). Both are deliberately conservative starting points -- tune here.
const MIN_EDGE_PERCENT = 0.05;
const MIN_EDGE_ABSOLUTE: Record<ManualStatType, number> = {
  passing_yards: 5,
  rushing_yards: 3,
  receiving_yards: 3,
  passing_tds: 0.15,
  rushing_tds: 0.15,
  receiving_tds: 0.15,
  receptions: 0.3,
};

export interface WeeklyEdge {
  playerName: string;
  team: string;
  position: Position;
  statType: ManualStatType;
  vegasLine: number;
  vegasBookmakers: string[];
  analystProjection: number;
  analystBasis: "panel" | "consensus";
  edge: number;
  lean: "over" | "under" | "none";
}

function leanFor(edge: number, vegasLine: number, statType: ManualStatType): WeeklyEdge["lean"] {
  const absEdge = Math.abs(edge);
  const percentOfLine = vegasLine !== 0 ? absEdge / Math.abs(vegasLine) : Infinity;
  if (absEdge < MIN_EDGE_ABSOLUTE[statType] || percentOfLine < MIN_EDGE_PERCENT) return "none";
  return edge > 0 ? "over" : "under";
}

/** Averages multiple bookmakers' lines for the same player+stat into one
 * representative Vegas line. */
function consolidateVegasLines(
  propLines: WeeklyPropLine[],
): { key: string; playerName: string; statType: ManualStatType; line: number; bookmakers: string[] }[] {
  const byKey = new Map<string, WeeklyPropLine[]>();
  for (const line of propLines) {
    const key = `${normalizeName(line.playerName)}|${line.statType}`;
    const arr = byKey.get(key) ?? [];
    arr.push(line);
    byKey.set(key, arr);
  }

  return [...byKey.entries()].map(([key, lines]) => ({
    key,
    playerName: lines[0].playerName,
    statType: lines[0].statType,
    line: lines.reduce((sum, l) => sum + l.line, 0) / lines.length,
    bookmakers: [...new Set(lines.map((l) => l.bookmaker))],
  }));
}

export function computeWeeklyEdges(
  propLines: WeeklyPropLine[],
  projections: WeeklyProjectionRow[],
  analystBasis: "panel" | "consensus",
): WeeklyEdge[] {
  const vegasLines = consolidateVegasLines(propLines);
  const edges: WeeklyEdge[] = [];

  for (const vegas of vegasLines) {
    const projection = projections.find(
      (p) => p.statType === vegas.statType && matchesPlayerName(p.name, vegas.playerName),
    );
    if (!projection) continue;

    const edge = projection.value - vegas.line;
    edges.push({
      playerName: vegas.playerName,
      team: projection.team,
      position: projection.position,
      statType: vegas.statType,
      vegasLine: Math.round(vegas.line * 10) / 10,
      vegasBookmakers: vegas.bookmakers,
      analystProjection: Math.round(projection.value * 10) / 10,
      analystBasis,
      edge: Math.round(edge * 10) / 10,
      lean: leanFor(edge, vegas.line, vegas.statType),
    });
  }

  return edges.sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
}
