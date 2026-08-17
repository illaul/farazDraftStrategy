import type { AnalystSource } from "./analystData";
import type { LeagueSettings, Player, Position } from "../types";
import { SAMPLE_PLAYERS_BY_POSITION, sampleBye } from "../data/samplePlayers";
import { computeAuctionValuesForPool, type AuctionInput } from "./vbd";
import { blendExpertRanks, fetchFantasyProsAnalystRankings } from "./fantasyPros";

/**
 * Tiering (gap-detection clustering of a position's $ value curve into
 * "Tier 1", "Tier 2", ...) and DST/K analyst data -- both feed the Draft
 * Board's "Tiers" view. DST/K are analyst-tier-only: there's no reliable
 * Vegas season-long signal for either position (confirmed via research --
 * no season-long field-goal market exists anywhere, and season-long DST
 * sack/INT props aren't available through this app's Odds API integration),
 * so they never enter the core Player pipeline (analystData.ts) used by the
 * Edge View / Vegas Rank view -- only this tiered, analyst-only view.
 */

// A new tier starts wherever the $ gap between consecutive players (sorted
// by value, within one position) clears both a minimum percentage of the
// higher player's value and a minimum absolute dollar amount -- so a run of
// $1 replacement-level players correctly stays one big bottom tier instead
// of fragmenting on noise.
const TIER_GAP_PERCENT = 0.15;
const TIER_GAP_MIN_ABSOLUTE = 2;

export interface TierableItem {
  id: string;
  position: Position;
  value: number;
}

/** Groups a position's players into tiers by $ value gap. Tier 1 = best. */
export function computeTiers(items: TierableItem[]): Map<string, number> {
  const byPosition = new Map<Position, TierableItem[]>();
  for (const item of items) {
    const arr = byPosition.get(item.position) ?? [];
    arr.push(item);
    byPosition.set(item.position, arr);
  }

  const tierById = new Map<string, number>();
  for (const [, group] of byPosition) {
    const sorted = [...group].sort((a, b) => b.value - a.value);
    let tier = 1;
    sorted.forEach((item, idx) => {
      if (idx > 0) {
        const prevValue = sorted[idx - 1].value;
        const gap = prevValue - item.value;
        const threshold = Math.max(TIER_GAP_MIN_ABSOLUTE, prevValue * TIER_GAP_PERCENT);
        if (gap >= threshold) tier++;
      }
      tierById.set(item.id, tier);
    });
  }
  return tierById;
}

// --- DST/K analyst data (3-tier fallback, same shape as analystData.ts) ---

const FFC_BASE = "https://fantasyfootballcalculator.com/api/v1/adp";
const DST_K_POSITIONS: Position[] = ["DST", "K"];
// DST/K pools are much smaller than skill positions (32 max per position),
// and analysts often don't rank every kicker/defense as deep as they do
// skill players, so this floor is deliberately lower than the core
// pipeline's MIN_PLAYERS_FOR_LIVE_TIER (50).
const DST_K_MIN_PLAYERS = 10;

interface FfcPlayer {
  name: string;
  position: string;
  team: string;
  adp?: number;
  auction_value?: number;
  value?: number;
  bye?: number;
}

function normalizeDstKPosition(raw: string): "DST" | "K" | null {
  const p = raw.toUpperCase();
  if (p === "DST" || p === "DEF" || p === "D/ST") return "DST";
  if (p === "K" || p === "PK") return "K";
  return null;
}

function slugId(name: string, position: string): string {
  return `${position}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

/** DST/K only fill 2 of a team's 16 roster slots -- using the FULL league
 * budget/rosterable-count here (as computeAuctionValues does for the core
 * QB/RB/WR/TE pipeline) would wrongly let a ~64-player DST/K pool absorb
 * the entire league's $2,400, since it never reaches the assumed 192-slot
 * "rosterable" cutoff on its own. Scope both the $ pool and the rosterable
 * count down to DST/K's actual share of a roster instead. */
function computeDstKAuctionValues(raw: AuctionInput[], league: LeagueSettings): Map<string, number> {
  const dstSlots = league.rosterSlots.DST ?? 1;
  const kSlots = league.rosterSlots.K ?? 1;
  const totalSlotsPerTeam = Object.values(league.rosterSlots).reduce((a, b) => a + b, 0) || 1;
  const share = (dstSlots + kSlots) / totalSlotsPerTeam;

  const rosterableCount = (dstSlots + kSlots) * league.teamCount;
  const totalBudget = Math.round(league.teamCount * league.auctionBudget * share);
  return computeAuctionValuesForPool(raw, rosterableCount, totalBudget);
}

function finalizeDstKPlayers(
  raw: { id: string; name: string; team: string; position: Position; positionRank: number; bye: number }[],
  values: Map<string, number>,
  isLiveData: boolean,
): Player[] {
  const overallSorted = [...raw].sort((a, b) => (values.get(b.id) ?? 0) - (values.get(a.id) ?? 0));
  const overallRankById = new Map(overallSorted.map((p, idx) => [p.id, idx + 1]));
  return raw.map((p) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    position: p.position,
    analystPositionRank: p.positionRank,
    analystOverallRank: overallRankById.get(p.id) ?? 999,
    analystAuctionValue: values.get(p.id) ?? 1,
    auctionValueSource: "modeled",
    bye: p.bye,
    isLiveData,
  }));
}

function buildSampleDstKPlayers(league: LeagueSettings): Player[] {
  const raw: { id: string; name: string; team: string; position: Position; positionRank: number; bye: number }[] = [];
  for (const position of DST_K_POSITIONS) {
    SAMPLE_PLAYERS_BY_POSITION[position].forEach((p, idx) => {
      raw.push({ id: slugId(p.name, position), name: p.name, team: p.team, position, positionRank: idx + 1, bye: sampleBye(idx) });
    });
  }
  const values = computeDstKAuctionValues(raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })), league);
  return finalizeDstKPlayers(raw, values, false);
}

async function fetchFfcDstK(league: LeagueSettings): Promise<Player[]> {
  const format = league.scoring === "ppr" ? "ppr" : league.scoring === "half-ppr" ? "half-ppr" : "standard";
  const url = `${FFC_BASE}/${format}?teams=${league.teamCount}&position=all`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`FFC request failed: ${res.status}`);
  const data: { players?: FfcPlayer[] } = await res.json();
  if (!data.players || data.players.length === 0) throw new Error("FFC response had no players");

  const byPosition: Record<"DST" | "K", FfcPlayer[]> = { DST: [], K: [] };
  for (const p of data.players) {
    const pos = normalizeDstKPosition(p.position);
    if (!pos) continue;
    byPosition[pos].push(p);
  }
  (Object.keys(byPosition) as ("DST" | "K")[]).forEach((pos) => {
    byPosition[pos].sort((a, b) => (a.adp ?? 999) - (b.adp ?? 999));
  });

  const raw: { id: string; name: string; team: string; position: Position; positionRank: number; bye: number }[] = [];
  (Object.keys(byPosition) as ("DST" | "K")[]).forEach((position) => {
    byPosition[position].forEach((p, idx) => {
      raw.push({
        id: slugId(p.name, position),
        name: p.name,
        team: p.team || "FA",
        position,
        positionRank: idx + 1,
        bye: p.bye ?? sampleBye(idx),
      });
    });
  });
  if (raw.length === 0) throw new Error("No recognized DST/K players in FFC response");

  const values = computeDstKAuctionValues(raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })), league);
  return finalizeDstKPlayers(raw, values, true);
}

export interface DstKResult {
  players: Player[];
  source: AnalystSource;
  error?: string;
}

/** Same 3-tier fallback as the core analyst pipeline (FantasyPros panel ->
 * FFC -> sample), scoped to DST/K only. Reuses fetchFantasyProsAnalystRankings
 * (which already covers all 6 positions) and blendExpertRanks unchanged. */
export async function fetchDstKPlayers(fantasyProsApiKey: string, league: LeagueSettings): Promise<DstKResult> {
  const fpResult = await fetchFantasyProsAnalystRankings(fantasyProsApiKey);
  if (fpResult.source === "live") {
    const blended = blendExpertRanks(fpResult.rows).filter((p) => p.position === "DST" || p.position === "K");
    if (blended.length >= DST_K_MIN_PLAYERS) {
      const raw = blended.map((p) => ({
        id: slugId(p.name, p.position),
        name: p.name,
        team: p.team,
        position: p.position,
        positionRank: p.positionRank,
        bye: sampleBye(p.positionRank - 1),
      }));
      const values = computeDstKAuctionValues(raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })), league);
      return { players: finalizeDstKPlayers(raw, values, true), source: "live-fantasypros" };
    }
  }
  const fpError = fpResult.error ?? "FantasyPros produced too few DST/K players to use";

  try {
    const players = await fetchFfcDstK(league);
    return {
      players,
      source: "live-ffc",
      error: `FantasyPros unavailable (${fpError}); using Fantasy Football Calculator ADP instead.`,
    };
  } catch (ffcErr) {
    const ffcMessage = ffcErr instanceof Error ? ffcErr.message : String(ffcErr);
    return {
      players: buildSampleDstKPlayers(league),
      source: "sample",
      error: `FantasyPros unavailable (${fpError}); Fantasy Football Calculator also unavailable (${ffcMessage}); using bundled sample data.`,
    };
  }
}
