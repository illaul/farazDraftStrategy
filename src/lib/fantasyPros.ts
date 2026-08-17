import type { ManualStatType, Position } from "../types";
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
// Draft rankings cover all 6 fantasy positions -- DST/K get analyst-only
// tiers (see tiers.ts), no Vegas comparison exists for them. Weekly numeric
// projections stay scoped to the 4 skill positions the Weekly Props feature
// actually compares against Vegas player props.
const RANKING_POSITIONS: Position[] = ["QB", "RB", "WR", "TE", "DST", "K"];
const PROJECTION_POSITIONS: Position[] = ["QB", "RB", "WR", "TE"];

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

/** Fetches all 6 positions' rankings in parallel and keeps only rows
 * belonging to the 3 target analysts. Never throws -- returns an
 * "unavailable" result with an error message on any failure. */
export async function fetchFantasyProsAnalystRankings(apiKey: string): Promise<FantasyProsAnalystResult> {
  if (!apiKey) {
    return { rows: [], source: "unavailable", error: "No API key configured" };
  }
  try {
    const results = await Promise.allSettled(RANKING_POSITIONS.map((p) => fetchPositionRankings(apiKey, p)));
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
  const positionsPresent = [...new Set(rows.map((r) => r.position))];

  for (const position of positionsPresent) {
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

// --- Weekly numeric projections ---------------------------------------------
//
// For the in-season weekly comparison, a rank isn't useful -- we need actual
// projected stat values (e.g. "78.4 rush yards") to compare directly against
// a Vegas O/U line in the same units. Ideally that's still our 3-analyst
// panel, averaged numerically per stat; if the live response doesn't carry a
// per-expert breakdown for projections the way it does for rankings (numeric
// projections are often published as a single blended number rather than
// per-analyst), this falls back to FantasyPros' own blended/consensus
// projection instead -- and says so honestly rather than mislabeling it as
// "the panel." Same unverified-from-sandbox caveat as everything else here.

const STAT_FIELD_KEYS: Record<ManualStatType, string[]> = {
  passing_yards: ["pass_yds", "passing_yards", "py"],
  passing_tds: ["pass_tds", "passing_tds", "ptd"],
  rushing_yards: ["rush_yds", "rushing_yards", "ry"],
  rushing_tds: ["rush_tds", "rushing_tds", "rtd"],
  receiving_yards: ["rec_yds", "receiving_yards", "recy"],
  receiving_tds: ["rec_tds", "receiving_tds", "rectd"],
  receptions: ["rec", "receptions", "rec_ct"],
};

const STAT_TYPES: ManualStatType[] = Object.keys(STAT_FIELD_KEYS) as ManualStatType[];

export interface WeeklyProjectionRow {
  name: string;
  team: string;
  position: Position;
  statType: ManualStatType;
  value: number;
}

export interface WeeklyProjectionsResult {
  rows: WeeklyProjectionRow[];
  source: "live" | "unavailable";
  /** "panel" = averaged from our 3 named analysts; "consensus" = FantasyPros'
   * own blended projection, used only because no per-expert breakdown was
   * found for this endpoint. null when unavailable. */
  basis: "panel" | "consensus" | null;
  error?: string;
}

function extractStatValues(row: Record<string, unknown>): Partial<Record<ManualStatType, number>> {
  const out: Partial<Record<ManualStatType, number>> = {};
  for (const statType of STAT_TYPES) {
    const value = firstNumberField(row, STAT_FIELD_KEYS[statType]);
    if (value !== null && value > 0) out[statType] = value;
  }
  return out;
}

interface RawWeeklyRow {
  name: string;
  team: string;
  position: Position;
  playerRow: Record<string, unknown>;
}

async function fetchPositionProjections(
  apiKey: string,
  position: Position,
  week: number,
): Promise<RawWeeklyRow[]> {
  const year = new Date().getFullYear();
  const url = `${FANTASYPROS_BASE}/nfl/${year}/projections?week=${week}&position=${position}&scoring=HALF`;
  const res = await fetch(url, { headers: { "x-api-key": apiKey } });
  if (!res.ok) throw new Error(`FantasyPros projections request failed (${res.status}) for ${position}`);

  const data: unknown = await res.json();
  const playersRaw = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.players ?? (data as Record<string, unknown>)?.projections ?? null);
  if (!Array.isArray(playersRaw)) {
    throw new Error(`FantasyPros projections response for ${position} had no recognizable players array`);
  }

  const out: RawWeeklyRow[] = [];
  for (const rowUnknown of playersRaw) {
    if (!rowUnknown || typeof rowUnknown !== "object") continue;
    const playerRow = rowUnknown as Record<string, unknown>;
    const name = firstStringField(playerRow, PLAYER_NAME_KEYS);
    if (!name) continue;
    const team = firstStringField(playerRow, PLAYER_TEAM_KEYS) ?? "FA";
    out.push({ name, team, position, playerRow });
  }
  return out;
}

/** Fetches this week's projections for all 4 positions. Prefers averaging
 * our 3-analyst panel; falls back to FantasyPros' consensus projection if no
 * per-expert breakdown is found. Never throws. */
export async function fetchFantasyProsWeeklyProjections(
  apiKey: string,
  week: number,
): Promise<WeeklyProjectionsResult> {
  if (!apiKey) {
    return { rows: [], source: "unavailable", basis: null, error: "No API key configured" };
  }
  try {
    const results = await Promise.allSettled(
      PROJECTION_POSITIONS.map((p) => fetchPositionProjections(apiKey, p, week)),
    );
    const rawRows = results
      .filter((r): r is PromiseFulfilledResult<RawWeeklyRow[]> => r.status === "fulfilled")
      .flatMap((r) => r.value);

    if (rawRows.length === 0) {
      const firstFailure = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      const reason = firstFailure
        ? firstFailure.reason instanceof Error
          ? firstFailure.reason.message
          : String(firstFailure.reason)
        : "no players returned";
      return {
        rows: [],
        source: "unavailable",
        basis: null,
        error: `FantasyPros weekly projections unavailable: ${reason}`,
      };
    }

    // Does ANY row carry a per-expert breakdown matching our panel? Decide
    // the basis once for the whole fetch so results read as one consistent
    // story rather than flip-flopping row to row.
    const anyPanelRow = rawRows.some((r) => findExpertArray(r.playerRow)?.some((e) => {
      if (!e || typeof e !== "object") return false;
      const name = firstStringField(e as Record<string, unknown>, EXPERT_NAME_KEYS);
      return name ? matchTargetAnalyst(name) !== null : false;
    }));

    const rows: WeeklyProjectionRow[] = [];

    if (anyPanelRow) {
      for (const raw of rawRows) {
        const expertArray = findExpertArray(raw.playerRow) ?? [];
        const perStatValues: Partial<Record<ManualStatType, number[]>> = {};
        for (const entryUnknown of expertArray) {
          if (!entryUnknown || typeof entryUnknown !== "object") continue;
          const entry = entryUnknown as Record<string, unknown>;
          const expertName = firstStringField(entry, EXPERT_NAME_KEYS);
          if (!expertName || !matchTargetAnalyst(expertName)) continue;
          const values = extractStatValues(entry);
          for (const [statType, value] of Object.entries(values) as [ManualStatType, number][]) {
            const arr = perStatValues[statType] ?? [];
            arr.push(value);
            perStatValues[statType] = arr;
          }
        }
        for (const [statType, values] of Object.entries(perStatValues) as [ManualStatType, number[]][]) {
          rows.push({
            name: raw.name,
            team: raw.team,
            position: raw.position,
            statType,
            value: values.reduce((a, b) => a + b, 0) / values.length,
          });
        }
      }
      return { rows, source: "live", basis: "panel" };
    }

    // Fall back to whatever blended projection FantasyPros publishes at the
    // top level of the player row.
    for (const raw of rawRows) {
      const values = extractStatValues(raw.playerRow);
      for (const [statType, value] of Object.entries(values) as [ManualStatType, number][]) {
        rows.push({ name: raw.name, team: raw.team, position: raw.position, statType, value });
      }
    }

    if (rows.length === 0) {
      return {
        rows: [],
        source: "unavailable",
        basis: null,
        error: "FantasyPros projections response didn't include any recognizable stat fields",
      };
    }
    return { rows, source: "live", basis: "consensus" };
  } catch (err) {
    return { rows: [], source: "unavailable", basis: null, error: err instanceof Error ? err.message : String(err) };
  }
}
