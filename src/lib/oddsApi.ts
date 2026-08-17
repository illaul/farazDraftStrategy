import type { FuturesMarket, FuturesOutcome, Position } from "../types";

/**
 * Live Vegas signal source: The Odds API (the-odds-api.com), using the
 * user's API key. There is no season-long player-yardage/TD O/U market on
 * this API -- what IS available pre-season are "futures" / outright
 * markets (who leads the league in yards/TDs, MVP, Offensive ROY, etc).
 * Implied probability from those futures is used as the automated Vegas
 * signal; specific sportsbook player-prop O/U lines (which ARE common at
 * DraftKings/FanDuel but aren't exposed by a free API) can be added
 * manually via the Manual Lines screen and are blended in by scoring.ts.
 *
 * This call happens client-side in the user's browser using
 * VITE_ODDS_API_KEY from .env.local. It could not be verified from the
 * sandboxed build environment (outbound network there is allowlisted and
 * blocks this domain), so every step is defensive: unknown/unavailable
 * markets are skipped rather than failing the whole fetch.
 */

const ODDS_API_BASE = "https://api.the-odds-api.com/v4";

interface OddsApiSport {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
}

interface OddsApiOutcome {
  name: string;
  price: number;
}

interface OddsApiMarket {
  key: string;
  outcomes: OddsApiOutcome[];
}

interface OddsApiBookmaker {
  key: string;
  title: string;
  last_update: string;
  markets: OddsApiMarket[];
}

interface OddsApiEvent {
  id: string;
  bookmakers: OddsApiBookmaker[];
}

/** Keyword -> position mapping used to classify discovered futures markets by title. */
const TITLE_POSITION_HINTS: [RegExp, Position[]][] = [
  [/passing/i, ["QB"]],
  [/rushing/i, ["RB"]],
  [/receiving/i, ["WR", "TE"]],
  [/most valuable player|\bmvp\b/i, ["QB", "RB", "WR", "TE"]],
  [/offensive player of the year/i, ["QB", "RB", "WR", "TE"]],
  [/offensive rookie of the year/i, ["QB", "RB", "WR", "TE"]],
  [/touchdowns/i, ["QB", "RB", "WR", "TE"]],
];

function classifyMarketPositions(title: string): Position[] {
  const matches = new Set<Position>();
  for (const [pattern, positions] of TITLE_POSITION_HINTS) {
    if (pattern.test(title)) positions.forEach((p) => matches.add(p));
  }
  return [...matches];
}

function americanToImpliedProbability(price: number): number {
  if (price > 0) return 100 / (price + 100);
  return -price / (-price + 100);
}

/** Normalizes a set of implied probabilities to sum to 1 (removes vig). */
function devig(probs: number[]): number[] {
  const sum = probs.reduce((a, b) => a + b, 0);
  if (sum <= 0) return probs;
  return probs.map((p) => p / sum);
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Odds API request failed (${res.status}): ${url}`);
  return res.json();
}

/** Finds NFL futures/outright "sport" keys currently offered by the API. */
export async function discoverNflFuturesSports(apiKey: string): Promise<OddsApiSport[]> {
  const sports = await getJson<OddsApiSport[]>(`${ODDS_API_BASE}/sports?apiKey=${apiKey}&all=true`);
  return sports.filter(
    (s) =>
      s.key.startsWith("americanfootball_nfl") &&
      s.key !== "americanfootball_nfl" &&
      s.active,
  );
}

async function fetchFuturesForSport(apiKey: string, sport: OddsApiSport): Promise<FuturesMarket[]> {
  const positions = classifyMarketPositions(sport.title);
  if (positions.length === 0) return [];

  const url = `${ODDS_API_BASE}/sports/${sport.key}/odds?apiKey=${apiKey}&regions=us&markets=outrights&oddsFormat=american`;
  const events = await getJson<OddsApiEvent[]>(url);

  const markets: FuturesMarket[] = [];
  for (const event of events) {
    for (const bookmaker of event.bookmakers ?? []) {
      for (const market of bookmaker.markets ?? []) {
        if (market.outcomes.length === 0) continue;
        const probs = devig(market.outcomes.map((o) => americanToImpliedProbability(o.price)));
        const outcomes: FuturesOutcome[] = market.outcomes.map((o, idx) => ({
          playerName: o.name,
          price: o.price,
          impliedProbability: probs[idx],
        }));

        for (const position of positions) {
          markets.push({
            marketKey: `${sport.key}:${market.key}`,
            marketTitle: sport.title,
            position,
            bookmaker: bookmaker.title,
            lastUpdate: bookmaker.last_update,
            outcomes,
          });
        }
      }
    }
  }
  return markets;
}

export interface VegasFuturesResult {
  markets: FuturesMarket[];
  source: "live" | "unavailable";
  error?: string;
  sportsChecked: number;
}

export async function fetchVegasFutures(apiKey: string): Promise<VegasFuturesResult> {
  if (!apiKey) {
    return { markets: [], source: "unavailable", error: "No API key configured", sportsChecked: 0 };
  }
  try {
    const sports = await discoverNflFuturesSports(apiKey);
    const results = await Promise.allSettled(sports.map((s) => fetchFuturesForSport(apiKey, s)));
    const markets = results
      .filter((r): r is PromiseFulfilledResult<FuturesMarket[]> => r.status === "fulfilled")
      .flatMap((r) => r.value);

    if (markets.length === 0) {
      return {
        markets: [],
        source: "unavailable",
        error: "No NFL award/leader futures markets currently offered by the API",
        sportsChecked: sports.length,
      };
    }
    return { markets, source: "live", sportsChecked: sports.length };
  } catch (err) {
    return {
      markets: [],
      source: "unavailable",
      error: err instanceof Error ? err.message : String(err),
      sportsChecked: 0,
    };
  }
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.'-]/g, "")
    .replace(/\s+jr$|\s+sr$|\s+ii+$/i, "")
    .trim();
}

/** Best-effort match of a futures outcome name to a player name. */
export function matchesPlayerName(outcomeName: string, playerName: string): boolean {
  const a = normalizeName(outcomeName);
  const b = normalizeName(playerName);
  return a === b || a.includes(b) || b.includes(a);
}
