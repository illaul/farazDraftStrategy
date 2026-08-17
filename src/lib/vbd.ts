import type { LeagueSettings, Position } from "../types";

/**
 * Simplified value-based drafting (VBD) engine. Converts a player's rank
 * within their position into a projected-points estimate using a
 * position-specific decay curve, then converts points -> auction dollars
 * by scaling value-over-replacement to the league's total cap.
 *
 * This is a standard, well-known approach (the same idea used by most
 * auction calculators) applied generically so it can turn EITHER an
 * analyst rank OR a Vegas-implied rank into a $ figure using the same
 * math, which is what makes the two comparable.
 */

interface PointsCurveParams {
  base: number;
  exponent: number;
}

const CURVES: Record<Position, PointsCurveParams> = {
  QB: { base: 400, exponent: 0.45 },
  RB: { base: 320, exponent: 0.6 },
  WR: { base: 300, exponent: 0.5 },
  TE: { base: 230, exponent: 0.65 },
};

/** Replacement-level rank per position for a 12-team, 1-QB/2-RB/2-WR/1-TE/1-FLEX league. */
const REPLACEMENT_RANK: Record<Position, number> = {
  QB: 14,
  RB: 30,
  WR: 30,
  TE: 13,
};

export function projectedPoints(position: Position, positionRank: number): number {
  const { base, exponent } = CURVES[position];
  return base * Math.pow(Math.max(positionRank, 1), -exponent);
}

export function replacementPoints(position: Position): number {
  return projectedPoints(position, REPLACEMENT_RANK[position]);
}

export function valueOverReplacement(position: Position, positionRank: number): number {
  return Math.max(0, projectedPoints(position, positionRank) - replacementPoints(position));
}

export interface AuctionInput {
  id: string;
  position: Position;
  positionRank: number;
}

/**
 * Returns a map of id -> auction dollar value, scaled so the total spend
 * across all rosterable players equals teamCount * auctionBudget.
 */
export function computeAuctionValues(
  players: AuctionInput[],
  league: LeagueSettings,
): Map<string, number> {
  const rosterSlotsPerTeam = Object.values(league.rosterSlots).reduce((a, b) => a + b, 0);
  const rosterableCount = rosterSlotsPerTeam * league.teamCount;
  const totalBudget = league.teamCount * league.auctionBudget;

  const withVorp = players.map((p) => ({
    ...p,
    vorp: valueOverReplacement(p.position, p.positionRank),
  }));

  withVorp.sort((a, b) => b.vorp - a.vorp);
  const rosterable = withVorp.slice(0, rosterableCount);
  const baselinePool = rosterable.length * 1; // $1 floor per rosterable player
  const extraPool = Math.max(0, totalBudget - baselinePool);
  const vorpSum = rosterable.reduce((sum, p) => sum + p.vorp, 0) || 1;

  const values = new Map<string, number>();
  for (const p of withVorp) {
    values.set(p.id, 1);
  }
  for (const p of rosterable) {
    const share = p.vorp / vorpSum;
    const value = 1 + extraPool * share;
    values.set(p.id, Math.round(value));
  }
  return values;
}
