import type { LeagueSettings, Player, Position } from "../types";
import { matchesPlayerName } from "./nameMatch";

/**
 * Real auction $ value overlay: MyFantasyLeague's AAV (Average Auction
 * Value) export -- genuine crowd data aggregated from actual completed
 * MFL money-league auctions, not a projection model. This is layered ON TOP
 * of whichever tier (FantasyPros panel / FFC / bundled sample) supplied
 * player ranks: for any player matched by name, the real AAV figure
 * REPLACES this app's own VBD-modeled `analystAuctionValue` estimate.
 * Unmatched players keep the modeled estimate, clearly tagged as such via
 * `Player.auctionValueSource`.
 *
 * IMPORTANT -- unverified from this environment, same caveat as every other
 * external client in this app: api.myfantasyleague.com is unreachable from
 * the sandboxed build environment this was written in (EGRESS_BLOCKED,
 * confirmed for fantasyfootballcalculator.com and api.fantasypros.com
 * earlier this project). Neither the exact request params below nor the
 * response shape have been confirmed against a live call, and -- the one
 * open risk specific to this integration -- it's unconfirmed whether MFL's
 * API sends CORS headers permitting a browser-side fetch at all. If a real
 * request from the deployed app fails with a CORS error (visible in the
 * browser console, not surfaced cleanly by fetch()), that's a hard blocker
 * requiring a small server-side proxy -- a bigger change than editing this
 * file. Confirm that FIRST before debugging anything else here.
 *
 * This is an enhancement layer, not a hard dependency: any failure here
 * (network, CORS, unexpected shape) leaves the app exactly as it already
 * behaves today, on VBD-modeled estimates -- see overlayRealAuctionValues's
 * no-op behavior below.
 */

const MFL_BASE = "https://api.myfantasyleague.com";

export interface RealAuctionValueRow {
  mflId?: string;
  name: string; // reformatted to "First Last" (MFL uses "Last, First")
  team?: string;
  position?: Position;
  averageValue: number;
  minValue?: number;
  maxValue?: number;
  selectionPct?: number;
}

export interface RealAuctionValuesResult {
  rows: RealAuctionValueRow[];
  source: "live-mfl" | "unavailable";
  error?: string;
}

// --- Defensive shape detection (unverified live shape, same posture as fantasyPros.ts) ---

const AAV_CONTAINER_KEYS = ["aav"];
const PLAYER_ARRAY_KEYS = ["player", "players"];
const VALUE_KEYS = ["averageValue", "avgValue", "aav", "value"];
const MIN_VALUE_KEYS = ["minValue", "min"];
const MAX_VALUE_KEYS = ["maxValue", "max"];
const SELECTION_PCT_KEYS = ["auctionSelPct", "selectionPct", "pctSelected"];
const NAME_KEYS = ["name", "player_name", "playerName"];
const TEAM_KEYS = ["team", "franchise", "nflTeam"];
const ID_KEYS = ["id", "playerId", "player_id"];
const POSITION_KEYS = ["position", "pos"];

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

function findPlayerArray(container: Record<string, unknown>): unknown[] | null {
  for (const containerKey of AAV_CONTAINER_KEYS) {
    const inner = container[containerKey];
    if (!inner || typeof inner !== "object") continue;
    for (const arrayKey of PLAYER_ARRAY_KEYS) {
      const value = (inner as Record<string, unknown>)[arrayKey];
      if (Array.isArray(value) && value.length > 0) return value;
    }
  }
  // Also try the array living directly at the top level, in case the
  // container-key guess above is wrong.
  for (const arrayKey of PLAYER_ARRAY_KEYS) {
    const value = container[arrayKey];
    if (Array.isArray(value) && value.length > 0) return value;
  }
  return null;
}

function normalizeMflPosition(raw: string | null): Position | null {
  if (!raw) return null;
  const p = raw.toUpperCase();
  if (p === "QB" || p === "RB" || p === "WR" || p === "TE") return p;
  if (p === "DEF" || p === "DST" || p === "D/ST") return "DST";
  if (p === "K" || p === "PK") return "K";
  return null;
}

/** MFL names are commonly "Last, First" -- reformat to "First Last" so
 * nameMatch.ts's matcher (which doesn't handle comma-reordering) works. */
function reformatMflName(raw: string): string {
  const commaIdx = raw.indexOf(",");
  if (commaIdx === -1) return raw.trim();
  const last = raw.slice(0, commaIdx).trim();
  const first = raw.slice(commaIdx + 1).trim();
  return first && last ? `${first} ${last}` : raw.trim();
}

/** Tries to read a real player name directly off an AAV row. Returns null
 * if this shape doesn't carry one (likely id-keyed -- see fetchMflPlayerIdMap). */
function directNameFromRow(row: Record<string, unknown>): string | null {
  const name = firstStringField(row, NAME_KEYS);
  return name ? reformatMflName(name) : null;
}

let cachedPlayerIdMap: Map<string, { name: string; team: string | null; position: Position | null }> | null = null;

/** MFL's player-id -> name/team/position map is static for the season and
 * large (~2000 rows) -- fetch once, cache for the session. Only called if
 * the AAV rows themselves don't carry a name field. */
async function fetchMflPlayerIdMap(
  year: number,
): Promise<Map<string, { name: string; team: string | null; position: Position | null }> | null> {
  if (cachedPlayerIdMap) return cachedPlayerIdMap;
  try {
    const res = await fetch(`${MFL_BASE}/${year}/export?TYPE=players&JSON=1`);
    if (!res.ok) return null;
    const data: unknown = await res.json();
    const playersRaw = findPlayerArray((data as Record<string, unknown>) ?? {});
    if (!playersRaw) return null;

    const map = new Map<string, { name: string; team: string | null; position: Position | null }>();
    for (const rowUnknown of playersRaw) {
      if (!rowUnknown || typeof rowUnknown !== "object") continue;
      const row = rowUnknown as Record<string, unknown>;
      const id = firstStringField(row, ID_KEYS);
      const rawName = firstStringField(row, NAME_KEYS);
      if (!id || !rawName) continue;
      map.set(id, {
        name: reformatMflName(rawName),
        team: firstStringField(row, TEAM_KEYS),
        position: normalizeMflPosition(firstStringField(row, POSITION_KEYS)),
      });
    }
    if (map.size === 0) return null;
    cachedPlayerIdMap = map;
    return map;
  } catch {
    return null;
  }
}

function pprFlagFor(scoring: LeagueSettings["scoring"]): string {
  if (scoring === "ppr") return "1";
  if (scoring === "half-ppr") return "0.5";
  return "0";
}

/** Fetches real crowd-sourced auction values from MyFantasyLeague. Never
 * throws -- degrades to "unavailable" on any failure (network, bad shape,
 * empty response, or an id-keyed response whose id-map join also fails). */
export async function fetchRealAuctionValues(league: LeagueSettings): Promise<RealAuctionValuesResult> {
  try {
    const year = new Date().getFullYear();
    const url = `${MFL_BASE}/${year}/export?TYPE=aav&PERIOD=RECENT&FCOUNT=${league.teamCount}&IS_PPR=${pprFlagFor(league.scoring)}&JSON=1`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`MyFantasyLeague AAV request failed: ${res.status}`);

    const data: unknown = await res.json();
    const rowsRaw = findPlayerArray((data as Record<string, unknown>) ?? {});
    if (!rowsRaw) {
      return { rows: [], source: "unavailable", error: "MyFantasyLeague response had no recognizable AAV rows" };
    }

    // Detect whether rows carry names directly, or need the id-map join.
    const firstRow = rowsRaw.find((r) => r && typeof r === "object") as Record<string, unknown> | undefined;
    const needsIdJoin = firstRow ? directNameFromRow(firstRow) === null : false;
    const idMap = needsIdJoin ? await fetchMflPlayerIdMap(year) : null;
    if (needsIdJoin && !idMap) {
      return {
        rows: [],
        source: "unavailable",
        error: "MyFantasyLeague AAV rows are id-keyed and the player-id lookup failed",
      };
    }

    const rows: RealAuctionValueRow[] = [];
    for (const rowUnknown of rowsRaw) {
      if (!rowUnknown || typeof rowUnknown !== "object") continue;
      const row = rowUnknown as Record<string, unknown>;
      const averageValue = firstNumberField(row, VALUE_KEYS);
      if (averageValue === null || averageValue <= 0) continue;

      const id = firstStringField(row, ID_KEYS);
      let name: string | null;
      let team: string | null;
      let position: Position | null;

      if (needsIdJoin && id && idMap) {
        const resolved = idMap.get(id);
        if (!resolved) continue;
        name = resolved.name;
        team = resolved.team;
        position = resolved.position;
      } else {
        name = directNameFromRow(row);
        team = firstStringField(row, TEAM_KEYS);
        position = normalizeMflPosition(firstStringField(row, POSITION_KEYS));
      }
      if (!name) continue;

      rows.push({
        mflId: id ?? undefined,
        name,
        team: team ?? undefined,
        position: position ?? undefined,
        averageValue,
        minValue: firstNumberField(row, MIN_VALUE_KEYS) ?? undefined,
        maxValue: firstNumberField(row, MAX_VALUE_KEYS) ?? undefined,
        selectionPct: firstNumberField(row, SELECTION_PCT_KEYS) ?? undefined,
      });
    }

    if (rows.length === 0) {
      return { rows: [], source: "unavailable", error: "MyFantasyLeague AAV response had no usable player rows" };
    }
    return { rows, source: "live-mfl" };
  } catch (err) {
    return { rows: [], source: "unavailable", error: err instanceof Error ? err.message : String(err) };
  }
}

// --- Overlay -----------------------------------------------------------------

export interface OverlayResult {
  players: Player[];
  matchedCount: number;
}

/** For each player, looks for a real-$ match by name (and position, when
 * the MFL row carries one, to avoid cross-position name collisions), and
 * replaces `analystAuctionValue` with the real figure when found.
 * `analystOverallRank` is recomputed within this array afterward so overall
 * rank stays consistent with the now-partially-real dollar values.
 *
 * Safe to call unconditionally, including with an empty `realRows` -- every
 * player still gets `auctionValueSource` explicitly reassigned (stays
 * "modeled") and ranks recomputed against unchanged values, so this is a
 * true no-op on the numbers when MFL is unavailable. */
export function overlayRealAuctionValues(players: Player[], realRows: RealAuctionValueRow[]): OverlayResult {
  let matchedCount = 0;

  const overlaid = players.map((player): Player => {
    const match = realRows.find(
      (row) =>
        matchesPlayerName(row.name, player.name) && (!row.position || row.position === player.position),
    );
    if (!match) {
      return { ...player, auctionValueSource: "modeled" };
    }
    matchedCount++;
    return {
      ...player,
      analystAuctionValue: Math.round(match.averageValue),
      auctionValueSource: "real-mfl",
    };
  });

  const overallSorted = [...overlaid].sort((a, b) => b.analystAuctionValue - a.analystAuctionValue);
  const overallRankById = new Map(overallSorted.map((p, idx) => [p.id, idx + 1]));
  const finalPlayers = overlaid.map((p) => ({ ...p, analystOverallRank: overallRankById.get(p.id) ?? p.analystOverallRank }));

  return { players: finalPlayers, matchedCount };
}
