import type { CorePosition, LeagueSettings, Player } from "../types";
import { SAMPLE_PLAYERS_BY_POSITION, sampleBye } from "../data/samplePlayers";
import { computeAuctionValues } from "./vbd";
import {
  MIN_PLAYERS_FOR_LIVE_TIER,
  blendExpertRanks,
  fetchFantasyProsAnalystRankings,
  type BlendedPlayerRank,
} from "./fantasyPros";

/**
 * Analyst signal, tried in order (each tier fails over to the next rather
 * than throwing to the caller):
 *
 *  1. FantasyPros -- a 3-analyst named panel (Jeff Ratcliffe, Tyler Orginski,
 *     Seth Miller), see fantasyPros.ts. Requires a FantasyPros API key.
 *  2. Fantasy Football Calculator -- free, keyless, crowdsourced ADP + auction
 *     values from real mock-draft/auction activity. Market behavior, not
 *     expert opinion, but a reasonable automatic fallback.
 *  3. Bundled sample roster -- always available, used only if both live
 *     sources fail.
 *
 * NOTE: these calls happen client-side in the user's browser. Neither could
 * be verified from the sandboxed build environment (outbound network there
 * is allowlisted and blocks both domains), so each tier is written
 * defensively: any failure (network, CORS, unexpected shape) falls through
 * to the next tier.
 */

export type AnalystSource = "live-fantasypros" | "live-ffc" | "sample";

const FFC_BASE = "https://fantasyfootballcalculator.com/api/v1/adp";

interface FfcPlayer {
  player_id?: number;
  name: string;
  position: string;
  team: string;
  adp?: number;
  auction_value?: number;
  value?: number;
  bye?: number;
}

interface FfcResponse {
  status?: string;
  players?: FfcPlayer[];
}

function ffcFormatFor(scoring: LeagueSettings["scoring"]): string {
  if (scoring === "ppr") return "ppr";
  if (scoring === "half-ppr") return "half-ppr";
  return "standard";
}

async function fetchFfc(format: string, teams: number, signal?: AbortSignal): Promise<FfcPlayer[]> {
  const url = `${FFC_BASE}/${format}?teams=${teams}&position=all`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`FFC request failed: ${res.status}`);
  const data: FfcResponse = await res.json();
  if (!data.players || !Array.isArray(data.players) || data.players.length === 0) {
    throw new Error("FFC response had no players");
  }
  return data.players;
}

function normalizePosition(raw: string): CorePosition | null {
  const p = raw.toUpperCase();
  if (p === "QB" || p === "RB" || p === "WR" || p === "TE") return p;
  return null;
}

function slugId(name: string, position: string): string {
  return `${position}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

/** Computes analystOverallRank + finalizes Player[] from a common raw shape,
 * shared by all three tiers so overall-rank math stays consistent. */
function finalizePlayers(
  raw: { id: string; name: string; team: string; position: CorePosition; positionRank: number; bye: number }[],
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

/** Builds Player[] from the bundled sample roster, values computed via VBD. */
function buildSamplePlayers(league: LeagueSettings): Player[] {
  const positions: CorePosition[] = ["QB", "RB", "WR", "TE"];
  const raw: { id: string; name: string; team: string; position: CorePosition; positionRank: number; bye: number }[] =
    [];

  for (const position of positions) {
    SAMPLE_PLAYERS_BY_POSITION[position].forEach((p, idx) => {
      raw.push({
        id: slugId(p.name, position),
        name: p.name,
        team: p.team,
        position,
        positionRank: idx + 1,
        bye: sampleBye(idx),
      });
    });
  }

  const values = computeAuctionValues(
    raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })),
    league,
  );
  return finalizePlayers(raw, values, false);
}

/** Tier 2: Fantasy Football Calculator ADP + auction values. Throws on any
 * failure so the caller can fall through to the next tier. */
async function buildPlayersFromFfc(league: LeagueSettings): Promise<Player[]> {
  const format = ffcFormatFor(league.scoring);
  const [adpPlayers, auctionPlayers] = await Promise.all([
    fetchFfc(format, league.teamCount),
    fetchFfc("auction", league.teamCount).catch(() => [] as FfcPlayer[]),
  ]);

  const auctionByKey = new Map<string, number>();
  for (const p of auctionPlayers) {
    const val = p.auction_value ?? p.value;
    if (typeof val === "number") {
      auctionByKey.set(`${p.name}|${p.position}`, val);
    }
  }

  const byPosition: Record<CorePosition, FfcPlayer[]> = { QB: [], RB: [], WR: [], TE: [] };
  for (const p of adpPlayers) {
    const pos = normalizePosition(p.position);
    if (!pos) continue;
    byPosition[pos].push(p);
  }
  (Object.keys(byPosition) as CorePosition[]).forEach((pos) => {
    byPosition[pos].sort((a, b) => (a.adp ?? 999) - (b.adp ?? 999));
  });

  const raw: {
    id: string;
    name: string;
    team: string;
    position: CorePosition;
    positionRank: number;
    bye: number;
    liveAuctionValue: number | null;
  }[] = [];

  (Object.keys(byPosition) as CorePosition[]).forEach((position) => {
    byPosition[position].forEach((p, idx) => {
      raw.push({
        id: slugId(p.name, position),
        name: p.name,
        team: p.team || "FA",
        position,
        positionRank: idx + 1,
        bye: p.bye ?? sampleBye(idx),
        liveAuctionValue: auctionByKey.get(`${p.name}|${p.position}`) ?? null,
      });
    });
  });

  if (raw.length === 0) throw new Error("No recognized QB/RB/WR/TE players in FFC response");

  const vbdValues = computeAuctionValues(
    raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })),
    league,
  );
  const finalValues = new Map(
    raw.map((p) => [p.id, p.liveAuctionValue !== null ? Math.round(p.liveAuctionValue) : (vbdValues.get(p.id) ?? 1)]),
  );

  return finalizePlayers(raw, finalValues, true);
}

/** Tier 1: the 3-analyst FantasyPros panel, already fetched by the caller.
 * Returns null (rather than an empty array) if the blended result is too
 * small to be trustworthy -- see MIN_PLAYERS_FOR_LIVE_TIER in fantasyPros.ts. */
const CORE_POSITIONS: CorePosition[] = ["QB", "RB", "WR", "TE"];
function isCorePlayer(p: BlendedPlayerRank): p is BlendedPlayerRank & { position: CorePosition } {
  return (CORE_POSITIONS as string[]).includes(p.position);
}

function buildPlayersFromFantasyPros(
  blended: BlendedPlayerRank[],
  league: LeagueSettings,
): Player[] | null {
  // fantasyPros.ts's fetch/blend also covers DST/K (see tiers.ts), which
  // never enter this core QB/RB/WR/TE pipeline -- filter them back out here.
  const corePlayers = blended.filter(isCorePlayer);
  if (corePlayers.length < MIN_PLAYERS_FOR_LIVE_TIER) return null;

  const raw = corePlayers.map((p) => ({
    id: slugId(p.name, p.position),
    name: p.name,
    team: p.team,
    position: p.position,
    positionRank: p.positionRank,
    bye: sampleBye(p.positionRank - 1),
  }));

  const values = computeAuctionValues(
    raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })),
    league,
  );
  return finalizePlayers(raw, values, true);
}

/** Fetches the analyst signal, trying FantasyPros -> FFC -> bundled sample,
 * in that order, and never throwing to its caller. */
export async function fetchAnalystPlayers(
  league: LeagueSettings,
  fantasyProsApiKey = "",
): Promise<{
  players: Player[];
  source: AnalystSource;
  error?: string;
}> {
  const fpResult = await fetchFantasyProsAnalystRankings(fantasyProsApiKey);
  if (fpResult.source === "live") {
    const blended = blendExpertRanks(fpResult.rows);
    const players = buildPlayersFromFantasyPros(blended, league);
    if (players) {
      return { players, source: "live-fantasypros" };
    }
  }
  const fpError = fpResult.error ?? "FantasyPros produced too few players to use";

  try {
    const players = await buildPlayersFromFfc(league);
    return {
      players,
      source: "live-ffc",
      error: `FantasyPros unavailable (${fpError}); using Fantasy Football Calculator ADP instead.`,
    };
  } catch (ffcErr) {
    const ffcMessage = ffcErr instanceof Error ? ffcErr.message : String(ffcErr);
    return {
      players: buildSamplePlayers(league),
      source: "sample",
      error: `FantasyPros unavailable (${fpError}); Fantasy Football Calculator also unavailable (${ffcMessage}); using bundled sample data.`,
    };
  }
}
