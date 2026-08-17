import type { LeagueSettings, Player, Position } from "../types";
import { SAMPLE_PLAYERS_BY_POSITION, sampleBye } from "../data/samplePlayers";
import { computeAuctionValues } from "./vbd";

/**
 * Analyst / market-consensus data source: Fantasy Football Calculator's
 * free, keyless public API (https://fantasyfootballcalculator.com/api-docs).
 * It's crowdsourced ADP + auction values from real mock-draft/auction
 * activity, used here as a stand-in for "what analysts/the market thinks."
 *
 * A true expert-only source (e.g. FantasyPros) needs a paid API key --
 * swap it in here later behind the same fetchAnalystPlayers() signature.
 *
 * NOTE: this call happens client-side in the user's browser. It could not
 * be verified from the sandboxed build environment (outbound network there
 * is allowlisted and blocks this domain), so it is written defensively:
 * any failure (network, CORS, unexpected shape) falls back to the bundled
 * sample dataset and the result is tagged isLiveData accordingly.
 */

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

async function fetchFfc(
  format: string,
  teams: number,
  signal?: AbortSignal,
): Promise<FfcPlayer[]> {
  const url = `${FFC_BASE}/${format}?teams=${teams}&position=all`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`FFC request failed: ${res.status}`);
  const data: FfcResponse = await res.json();
  if (!data.players || !Array.isArray(data.players) || data.players.length === 0) {
    throw new Error("FFC response had no players");
  }
  return data.players;
}

function normalizePosition(raw: string): Position | null {
  const p = raw.toUpperCase();
  if (p === "QB" || p === "RB" || p === "WR" || p === "TE") return p;
  return null;
}

function slugId(name: string, position: string): string {
  return `${position}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

/** Builds Player[] from the bundled sample roster, values computed via VBD. */
function buildSamplePlayers(league: LeagueSettings): Player[] {
  const positions: Position[] = ["QB", "RB", "WR", "TE"];
  const raw: { id: string; name: string; team: string; position: Position; positionRank: number }[] =
    [];

  for (const position of positions) {
    SAMPLE_PLAYERS_BY_POSITION[position].forEach((p, idx) => {
      raw.push({
        id: slugId(p.name, position),
        name: p.name,
        team: p.team,
        position,
        positionRank: idx + 1,
      });
    });
  }

  const values = computeAuctionValues(
    raw.map((p) => ({ id: p.id, position: p.position, positionRank: p.positionRank })),
    league,
  );

  const overallSorted = [...raw].sort(
    (a, b) => (values.get(b.id) ?? 0) - (values.get(a.id) ?? 0),
  );
  const overallRankById = new Map(overallSorted.map((p, idx) => [p.id, idx + 1]));

  return raw.map((p, idx) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    position: p.position,
    analystPositionRank: p.positionRank,
    analystOverallRank: overallRankById.get(p.id) ?? idx + 1,
    analystAuctionValue: values.get(p.id) ?? 1,
    bye: sampleBye(idx),
    isLiveData: false,
  }));
}

/** Fetches live analyst/consensus data from FFC; falls back to sample data on any failure. */
export async function fetchAnalystPlayers(league: LeagueSettings): Promise<{
  players: Player[];
  source: "live" | "sample";
  error?: string;
}> {
  try {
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

    const byPosition: Record<Position, FfcPlayer[]> = { QB: [], RB: [], WR: [], TE: [] };
    for (const p of adpPlayers) {
      const pos = normalizePosition(p.position);
      if (!pos) continue;
      byPosition[pos].push(p);
    }
    (Object.keys(byPosition) as Position[]).forEach((pos) => {
      byPosition[pos].sort((a, b) => (a.adp ?? 999) - (b.adp ?? 999));
    });

    const raw: {
      id: string;
      name: string;
      team: string;
      position: Position;
      positionRank: number;
      bye: number;
      liveAuctionValue: number | null;
    }[] = [];

    (Object.keys(byPosition) as Position[]).forEach((position) => {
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

    const finalValue = (p: (typeof raw)[number]) =>
      p.liveAuctionValue !== null ? Math.round(p.liveAuctionValue) : (vbdValues.get(p.id) ?? 1);

    const overallSorted = [...raw].sort((a, b) => finalValue(b) - finalValue(a));
    const overallRankById = new Map(overallSorted.map((p, idx) => [p.id, idx + 1]));

    const players: Player[] = raw.map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team,
      position: p.position,
      analystPositionRank: p.positionRank,
      analystOverallRank: overallRankById.get(p.id) ?? 999,
      analystAuctionValue: finalValue(p),
      bye: p.bye,
      isLiveData: true,
    }));

    return { players, source: "live" };
  } catch (err) {
    return {
      players: buildSamplePlayers(league),
      source: "sample",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
