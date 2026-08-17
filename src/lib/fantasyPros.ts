import type { Position } from "../types";
import { matchesPlayerName, normalizeName } from "./nameMatch";

/**
 * Primary analyst signal: a custom 3-analyst panel (Jeff Ratcliffe, Tyler
 * Orginski, Seth Miller -- each the #1 finisher in a recent FantasyPros draft
 * accuracy contest) pulled from the FantasyPros API, instead of the full
 * ~150-expert blended consensus. Their individual ranks are blended here with
 * equal weight using the same rank-points method FantasyPros itself uses for
 * ECR (points summed per rank, not averaged).
 *
 * IMPORTANT -- unverified from this environment: fantasypros.com is
 * unreachable from the sandboxed build environment this was written in
 * (confirmed EGRESS_BLOCKED), so neither the exact endpoint path below nor
 * the response shape has been confirmed against a live call. Everything here
 * is written defensively: `extractExpertBreakdown` tries several plausible
 * field-name shapes for the embedded per-expert breakdown, and if NONE of
 * them match anything in a real response, this module reports itself
 * `"unavailable"` rather than guessing -- callers (see analystData.ts) fall
 * through to Fantasy Football Calculator, then bundled sample data. If you
 * have a real API key and the live shape turns out to differ, the fix is
 * almost certainly just adding another candidate key to the *_KEYS arrays
 * below or adjusting FANTASYPROS_BASE/the request URL -- not touching the
 * blending math.
 */

const FANTASYPROS_BASE = "https://api.fantasypros.com/public/v2/json";
const POSITIONS: Position[] = ["QB", "RB", "WR", "TE"];

export const TARGET_ANALYSTS: { key: string; displayName: string }[] = [
  { key: "ratcliffe", displayName: "Jeff Ratcliffe" },
  { key: "orginski", displayName: "Tyler Orginski" },
  { key: "miller", displayName: "Seth Miller" },
];

/** Equal weight by design (the user chose this over accuracy-weighting once
 * shown a concrete split) -- change these to re-weight the panel. */
export const ANALYST_WEIGHTS: Record<string, number> = {
  ratcliffe: 1 / 3,
  orginski: 1 / 3,
  miller: 1 / 3,
};

/** If the blended panel produces fewer than this many players, something
 * degraded (e.g. only one expert matched and they only publish a short
 * list) -- treat the whole tier as unavailable rather than shipping a
 * near-empty board. */
export const MIN_PLAYERS_FOR_LIVE_TIER = 50;

export interface ExpertPlayerRow {
  name: string;
  team: string;
  position: Position;
  expertKey: string;
  rank: number;
}

export interface FantasyProsAnalystResult {
  rows: ExpertPlayerRow[];
  source: "live" | "unavailable";
  error?: string;
}

// --- Defensive shape detection -------------------------------------------

const EXPERT_ARRAY_KEYS = [
  "expert_ranks",
  "experts",
  "expert_details",
  "ranks_by_expert",
  "expert_rankings",
  "individual_ranks",
];
const EXPERT_NAME_KEYS = ["expert_name", "analyst_name", "expert", "name"];
const EXPERT_RANK_KEYS = ["rank", "ranking", "rank_ecr", "pos_rank"];
const PLAYER_NAME_KEYS = ["player_name", "name", "player"];
const PLAYER_TEAM_KEYS = ["player_team_id", "team", "player_team"];

function firstStringField(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
}

function firstNumberField(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) return Number(value);
  }
  return null;
}

function findExpertArray(playerRow: Record<string, unknown>): unknown[] | null {
  for (const key of EXPERT_ARRAY_KEYS) {
    const value = playerRow[key];
    if (Array.isArray(value) && value.length > 0) return value;
  }
  return null;
}

function matchTargetAnalyst(name: string): string | null {
  for (const target of TARGET_ANALYSTS) {
    if (matchesPlayerName(name, target.displayName)) return target.key;
  }
  return null;
}

/** Pulls out just our 3 target analysts' rows from one player's embedded
 * per-expert breakdown, in whichever of several plausible shapes it finds. */
function extractExpertBreakdown(playerRowUnknown: unknown, position: Position): ExpertPlayerRow[] {
  if (!playerRowUnknown || typeof playerRowUnknown !== "object") return [];
  const playerRow = playerRowUnknown as Record<string, unknown>;

  const playerName = firstStringField(playerRow, PLAYER_NAME_KEYS);
  if (!playerName) return [];
  const team = firstStringField(playerRow, PLAYER_TEAM_KEYS) ?? "FA";

  const expertArray = findExpertArray(playerRow);
  if (!expertArray) return [];

  const out: ExpertPlayerRow[] = [];
  for (const entryUnknown of expertArray) {
    if (!entryUnknown || typeof entryUnknown !== "object") continue;
    const entry = entryUnknown as Record<string, unknown>;
    const expertName = firstStringField(entry, EXPERT_NAME_KEYS);
    const rank = firstNumberField(entry, EXPERT_RANK_KEYS);
    if (!expertName || rank === null) continue;
    const expertKey = matchTargetAnalyst(expertName);
    if (!expertKey) continue; // one of ~150 other tracked experts -- not our panel
    out.push({ name: playerName, team, position, expertKey, rank });
  }
  return out;
}

async function fetchPositionRankings(apiKey: string, position: Position): Promise<ExpertPlayerRow[]> {
  const year = new Date().getFullYear();
  const url = `${FANTASYPROS_BASE}/nfl/${year}/consensus-rankings?type=draft&position=${position}&scoring=HALF`;
  const res = await fetch(url, { headers: { "x-api-key": apiKey } });
  if (!res.ok) throw new Error(`FantasyPros request failed (${res.status}) for ${position}`);

  const data: unknown = await res.json();
  const playersRaw = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.players ?? (data as Record<string, unknown>)?.rankings ?? null);

  if (!Array.isArray(playersRaw)) {
    throw new Error(`FantasyPros response for ${position} had no recognizable players array`);
  }
  return playersRaw.flatMap((row) => extractExpertBreakdown(row, position));
}

/** Fetches all 4 positions' rankings in parallel and keeps only rows
 * belonging to the 3 target analysts. Never throws -- returns an
 * "unavailable" result with an error message on any failure. */
export async function fetchFantasyProsAnalystRankings(apiKey: string): Promise<FantasyProsAnalystResult> {
  if (!apiKey) {
    return { rows: [], source: "unavailable", error: "No API key configured" };
  }
  try {
    const results = await Promise.allSettled(POSITIONS.map((p) => fetchPositionRankings(apiKey, p)));
    const rows = results
      .filter((r): r is PromiseFulfilledResult<ExpertPlayerRow[]> => r.status === "fulfilled")
      .flatMap((r) => r.value);

    if (rows.length === 0) {
      const firstFailure = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      const reason = firstFailure
        ? firstFailure.reason instanceof Error
          ? firstFailure.reason.message
          : String(firstFailure.reason)
        : null;
      return {
        rows: [],
        source: "unavailable",
        error: reason
          ? `FantasyPros response didn't match the expected shape: ${reason}`
          : "FantasyPros response didn't include Jeff Ratcliffe, Tyler Orginski, or Seth Miller",
      };
    }
    return { rows, source: "live" };
  } catch (err) {
    return { rows: [], source: "unavailable", error: err instanceof Error ? err.message : String(err) };
  }
}

// --- Blending --------------------------------------------------------------

export interface BlendedPlayerRank {
  name: string;
  team: string;
  position: Position;
  positionRank: number;
  expertsUsed: number;
}

/** FantasyPros-style rank-points blend (summed, not averaged) across
 * whichever of the 3 target analysts ranked each player. A player missed by
 * 1-2 of the panel simply loses those points, rather than being penalized
 * with a fabricated worst-case rank or dropped outright. */
export function blendExpertRanks(
  rows: ExpertPlayerRow[],
  weights: Record<string, number> = ANALYST_WEIGHTS,
): BlendedPlayerRank[] {
  const out: BlendedPlayerRank[] = [];

  for (const position of POSITIONS) {
    const posRows = rows.filter((r) => r.position === position);
    if (posRows.length === 0) continue;

    const byPlayer = new Map<string, ExpertPlayerRow[]>();
    for (const row of posRows) {
      const key = `${normalizeName(row.name)}|${row.team}`;
      const arr = byPlayer.get(key) ?? [];
      arr.push(row);
      byPlayer.set(key, arr);
    }

    const playerCount = byPlayer.size;
    const scored = [...byPlayer.values()].map((expertRows) => {
      const totalPoints = expertRows.reduce(
        (sum, r) => sum + (playerCount + 1 - r.rank) * (weights[r.expertKey] ?? 0),
        0,
      );
      return {
        name: expertRows[0].name,
        team: expertRows[0].team,
        position,
        totalPoints,
        expertsUsed: expertRows.length,
      };
    });

    scored.sort((a, b) => b.totalPoints - a.totalPoints);
    scored.forEach((p, idx) => {
      out.push({
        name: p.name,
        team: p.team,
        position: p.position,
        positionRank: idx + 1,
        expertsUsed: p.expertsUsed,
      });
    });
  }

  return out;
}
