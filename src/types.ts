/** DST and K are analyst-tier-only -- no Vegas comparison exists for them
 * (see vbd.ts / tiers.ts), so they never enter the core Player pipeline used
 * by the Draft Board's Edge View or Vegas Rank view, only the Tiers view. */
export type Position = "QB" | "RB" | "WR" | "TE" | "DST" | "K";
export type CorePosition = "QB" | "RB" | "WR" | "TE";

export interface Player {
  id: string;
  name: string;
  team: string;
  position: Position;
  /** Consensus analyst rank within position, e.g. QB1, QB2... */
  analystPositionRank: number;
  /** Consensus analyst overall rank (ADP-style, across all positions) */
  analystOverallRank: number;
  /** Consensus auction dollar value out of a $200 budget, 12-team half-PPR */
  analystAuctionValue: number;
  /** "real-mfl" = analystAuctionValue is a real MyFantasyLeague crowd AAV
   * figure (see src/lib/auctionValues.ts); "modeled" = this app's own VBD
   * estimate (rank -> points -> $, see src/lib/vbd.ts). Always set --
   * finalizePlayers/finalizeDstKPlayers default every player to "modeled"
   * at construction; the real-$ overlay flips it for matched players. */
  auctionValueSource: "real-mfl" | "modeled";
  bye: number;
  /** true if this row came from a live API call, false if bundled sample data */
  isLiveData: boolean;
}

/** A single season-long futures/outright market from a sportsbook, e.g.
 * "Most Passing Touchdowns - Regular Season". Odds are American format. */
export interface FuturesMarket {
  marketKey: string;
  marketTitle: string;
  position: Position;
  bookmaker: string;
  lastUpdate: string;
  outcomes: FuturesOutcome[];
}

export interface FuturesOutcome {
  playerName: string;
  price: number; // American odds, e.g. +650, -110
  impliedProbability: number; // 0..1, vig-aware within market
}

/** A user-entered season-long O/U prop line copied from a sportsbook,
 * since full-season player yardage/TD totals aren't exposed by odds APIs. */
export interface ManualLine {
  id: string;
  playerId: string;
  statType: ManualStatType;
  line: number; // the O/U number, e.g. 950.5
  overPrice?: number; // American odds for the over, optional
  underPrice?: number; // American odds for the under, optional
  sportsbook: string;
  note?: string;
  updatedAt: string;
}

export type ManualStatType =
  | "passing_yards"
  | "passing_tds"
  | "rushing_yards"
  | "rushing_tds"
  | "receiving_yards"
  | "receiving_tds"
  | "receptions";

export interface VegasScoreBreakdown {
  playerId: string;
  /** 0-100, normalized within position group */
  vegasScore: number;
  /** Rank implied by vegasScore within position (1 = best) */
  vegasPositionRank: number;
  futuresContribution: number; // 0-100 subscore from futures odds
  manualContribution: number | null; // 0-100 subscore from manual lines, if any
  hasFutures: boolean;
  hasManual: boolean;
}

export interface DraftEdge {
  playerId: string;
  analystPositionRank: number;
  vegasPositionRank: number;
  /** analystPositionRank - vegasPositionRank. Positive = Vegas likes them
   * more than analysts (buy signal). Negative = analysts like them more. */
  rankGap: number;
  /** Analyst consensus auction value, $ out of $200 budget. */
  analystAuctionValue: number;
  /** Vegas-implied auction value, $ out of $200 budget, from VBD scaling
   * of the Vegas score. */
  vegasAuctionValue: number;
  /** vegasAuctionValue - analystAuctionValue. Positive = pay more than
   * consensus because Vegas likes them more. */
  dollarEdge: number;
  /** Suggested max bid: what you should be willing to pay, blending
   * analyst consensus (the market/other bidders) with the Vegas edge. */
  suggestedMaxBid: number;
  signal: "strong-buy" | "buy" | "neutral" | "fade" | "strong-fade";
}

export interface LeagueSettings {
  teamCount: number;
  auctionBudget: number;
  scoring: "standard" | "half-ppr" | "ppr";
  rosterSlots: Record<string, number>;
}

// 9 starters (QB/RB/RB/WR/WR/TE/FLEX/DST/K) + 7 bench = 16 total roster spots per team.
export const DEFAULT_LEAGUE_SETTINGS: LeagueSettings = {
  teamCount: 12,
  auctionBudget: 200,
  scoring: "half-ppr",
  rosterSlots: {
    QB: 1,
    RB: 2,
    WR: 2,
    TE: 1,
    FLEX: 1,
    DST: 1,
    K: 1,
    BENCH: 7,
  },
};
