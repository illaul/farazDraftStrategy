import type { FuturesMarket, FuturesOutcome, ManualStatType, Position } from "../types";
import { matchesPlayerName } from "./nameMatch";

export { matchesPlayerName };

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
  // present on player-prop outcomes only (Over/Under + a line), not futures
  description?: string;
  point?: number;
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

// --- Weekly in-season player props ------------------------------------------
//
// Player props (as opposed to the season-long futures above) are a separate,
// higher-tier feature on The Odds API -- confirmed via research this session:
// they require the "Business" plan ($99/mo) or higher, and for NFL are only
// posted live during the season (Sept-Feb), expanding Tue/Wed each week as
// books release lines. A free/Professional-tier key will get an entitlement
// error (typically 401/403/422) when requesting these markets -- that's
// treated as a DISTINCT, clearly-labeled "unavailable" reason (needsUpgrade)
// rather than a generic failure, so the UI can say exactly what's missing
// instead of just "broken."
//
// UNVERIFIED FROM THIS SANDBOX (same caveat as the rest of this file): the
// exact event-odds request/response shape for player-prop outcomes -- most
// odds APIs (including this one, per public docs) return Over/Under outcomes
// with a `description` (player name) and `point` (the line) alongside the
// usual `name`/`price`, which is what's assumed below, but it hasn't been
// confirmed against a live response.

const PLAYER_PROP_MARKETS: Record<string, ManualStatType> = {
  player_pass_yds: "passing_yards",
  player_pass_tds: "passing_tds",
  player_rush_yds: "rushing_yards",
  player_rush_tds: "rushing_tds",
  player_reception_yds: "receiving_yards",
  player_reception_tds: "receiving_tds",
  player_receptions: "receptions",
};

interface OddsApiEventSummary {
  id: string;
  commence_time: string;
  home_team: string;
  away_team: string;
}

export interface WeeklyPropLine {
  playerName: string;
  statType: ManualStatType;
  line: number;
  overPrice: number | null;
  underPrice: number | null;
  bookmaker: string;
  eventLabel: string;
  commenceTime: string;
}

export interface WeeklyPropsResult {
  lines: WeeklyPropLine[];
  source: "live" | "unavailable";
  needsUpgrade: boolean;
  error?: string;
  eventsChecked: number;
}

async function fetchNflEvents(apiKey: string): Promise<OddsApiEventSummary[]> {
  const url = `${ODDS_API_BASE}/sports/americanfootball_nfl/events?apiKey=${apiKey}`;
  return getJson<OddsApiEventSummary[]>(url);
}

/** Thrown when the API's response indicates the key's plan doesn't include
 * this market, so callers can tell that apart from a network/shape failure. */
class TierEntitlementError extends Error {}

async function fetchEventPlayerProps(
  apiKey: string,
  event: OddsApiEventSummary,
): Promise<WeeklyPropLine[]> {
  const markets = Object.keys(PLAYER_PROP_MARKETS).join(",");
  const url = `${ODDS_API_BASE}/sports/americanfootball_nfl/events/${event.id}/odds?apiKey=${apiKey}&regions=us&markets=${markets}&oddsFormat=american`;
  const res = await fetch(url);

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403 || res.status === 422) {
      throw new TierEntitlementError(
        `Player props request denied (${res.status})${bodyText ? `: ${bodyText.slice(0, 200)}` : ""}`,
      );
    }
    throw new Error(`Player props request failed (${res.status}) for event ${event.id}`);
  }

  const data: { bookmakers?: OddsApiBookmaker[] } = await res.json();
  const eventLabel = `${event.away_team} @ ${event.home_team}`;
  const lines: WeeklyPropLine[] = [];

  for (const bookmaker of data.bookmakers ?? []) {
    for (const market of bookmaker.markets ?? []) {
      const statType = PLAYER_PROP_MARKETS[market.key];
      if (!statType) continue;

      // Outcomes come as separate Over/Under rows sharing a player + point;
      // group them back into one line per player.
      const byPlayer = new Map<string, { over?: OddsApiOutcome; under?: OddsApiOutcome }>();
      for (const outcome of market.outcomes) {
        const playerName = outcome.description ?? outcome.name;
        if (typeof outcome.point !== "number") continue;
        const entry = byPlayer.get(playerName) ?? {};
        if (/^over$/i.test(outcome.name)) entry.over = outcome;
        else if (/^under$/i.test(outcome.name)) entry.under = outcome;
        byPlayer.set(playerName, entry);
      }

      for (const [playerName, { over, under }] of byPlayer) {
        const point = over?.point ?? under?.point;
        if (typeof point !== "number") continue;
        lines.push({
          playerName,
          statType,
          line: point,
          overPrice: over?.price ?? null,
          underPrice: under?.price ?? null,
          bookmaker: bookmaker.title,
          eventLabel,
          commenceTime: event.commence_time,
        });
      }
    }
  }
  return lines;
}

/** Fetches this week's NFL player prop lines across every upcoming event.
 * Never throws -- distinguishes "your plan doesn't include this" from a
 * generic failure via `needsUpgrade` so the UI can be specific. */
export async function fetchWeeklyPlayerProps(apiKey: string): Promise<WeeklyPropsResult> {
  if (!apiKey) {
    return { lines: [], source: "unavailable", needsUpgrade: false, error: "No API key configured", eventsChecked: 0 };
  }
  try {
    const events = await fetchNflEvents(apiKey);
    if (events.length === 0) {
      return {
        lines: [],
        source: "unavailable",
        needsUpgrade: false,
        error: "No upcoming NFL events found (likely off-season)",
        eventsChecked: 0,
      };
    }

    const results = await Promise.allSettled(events.map((e) => fetchEventPlayerProps(apiKey, e)));
    const fulfilled = results.filter((r): r is PromiseFulfilledResult<WeeklyPropLine[]> => r.status === "fulfilled");
    const lines = fulfilled.flatMap((r) => r.value);

    const rejections = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const needsUpgrade = rejections.length > 0 && rejections.every((r) => r.reason instanceof TierEntitlementError);

    if (lines.length === 0) {
      return {
        lines: [],
        source: "unavailable",
        needsUpgrade,
        error: needsUpgrade
          ? "Your Odds API plan doesn't include player props -- this needs the Business tier ($99/mo) or higher."
          : rejections[0]
            ? rejections[0].reason instanceof Error
              ? rejections[0].reason.message
              : String(rejections[0].reason)
            : "No player prop lines currently posted (props usually go live Tue/Wed each week during the season)",
        eventsChecked: events.length,
      };
    }
    return { lines, source: "live", needsUpgrade: false, eventsChecked: events.length };
  } catch (err) {
    const needsUpgrade = err instanceof TierEntitlementError;
    return {
      lines: [],
      source: "unavailable",
      needsUpgrade,
      error: needsUpgrade
        ? "Your Odds API plan doesn't include player props -- this needs the Business tier ($99/mo) or higher."
        : err instanceof Error
          ? err.message
          : String(err),
      eventsChecked: 0,
    };
  }
}
