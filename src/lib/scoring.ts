import type {
  DraftEdge,
  FuturesMarket,
  LeagueSettings,
  ManualLine,
  Player,
  Position,
  VegasScoreBreakdown,
} from "../types";
import { matchesPlayerName } from "./oddsApi";
import { computeAuctionValues } from "./vbd";

const FUTURES_WEIGHT = 0.4;
const MANUAL_WEIGHT = 0.6;

function minMaxNormalize(values: number[]): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return values.map(() => 50);
  return values.map((v) => ((v - min) / (max - min)) * 100);
}

/** Average devigged implied probability across every futures market outcome
 * that matches this player, at their position. */
function futuresRawScore(player: Player, markets: FuturesMarket[]): number | null {
  const relevant = markets.filter((m) => m.position === player.position);
  const probs: number[] = [];
  for (const market of relevant) {
    const outcome = market.outcomes.find((o) => matchesPlayerName(o.playerName, player.name));
    if (outcome) probs.push(outcome.impliedProbability);
  }
  if (probs.length === 0) return null;
  return probs.reduce((a, b) => a + b, 0) / probs.length;
}

/** Average normalized score (per stat type, normalized within that stat
 * type across all manual lines for the same position) for a player's
 * manually-entered sportsbook lines. Bigger O/U lines relative to peers
 * at the same position/stat = more bullish. */
function manualRawScoreByPlayer(
  players: Player[],
  manualLines: ManualLine[],
): Map<string, number> {
  const result = new Map<string, number>();
  const linesByStatType = new Map<string, ManualLine[]>();
  for (const line of manualLines) {
    const arr = linesByStatType.get(line.statType) ?? [];
    arr.push(line);
    linesByStatType.set(line.statType, arr);
  }

  const playerById = new Map(players.map((p) => [p.id, p]));
  const perPlayerScores = new Map<string, number[]>();

  for (const [, lines] of linesByStatType) {
    const relevantLines = lines.filter((l) => playerById.has(l.playerId));
    if (relevantLines.length === 0) continue;
    const normalized = minMaxNormalize(relevantLines.map((l) => l.line));
    relevantLines.forEach((l, idx) => {
      const arr = perPlayerScores.get(l.playerId) ?? [];
      arr.push(normalized[idx]);
      perPlayerScores.set(l.playerId, arr);
    });
  }

  for (const [playerId, scores] of perPlayerScores) {
    result.set(playerId, scores.reduce((a, b) => a + b, 0) / scores.length);
  }
  return result;
}

export interface VegasScoringResult {
  breakdownByPlayer: Map<string, VegasScoreBreakdown>;
  edgesByPlayer: Map<string, DraftEdge>;
}

export function computeVegasScoring(
  players: Player[],
  futuresMarkets: FuturesMarket[],
  manualLines: ManualLine[],
  league: LeagueSettings,
): VegasScoringResult {
  const manualScores = manualRawScoreByPlayer(players, manualLines);

  const rawByPosition = new Map<Position, { player: Player; futures: number | null; manual: number | null }[]>();
  for (const player of players) {
    const futures = futuresRawScore(player, futuresMarkets);
    const manual = manualScores.get(player.id) ?? null;
    const arr = rawByPosition.get(player.position) ?? [];
    arr.push({ player, futures, manual });
    rawByPosition.set(player.position, arr);
  }

  const breakdownByPlayer = new Map<string, VegasScoreBreakdown>();

  for (const [, group] of rawByPosition) {
    const futuresValues = group.filter((g) => g.futures !== null).map((g) => g.futures as number);
    const futuresNormalized =
      futuresValues.length > 0 ? minMaxNormalize(futuresValues) : [];
    let futuresIdx = 0;

    const manualValues = group.filter((g) => g.manual !== null).map((g) => g.manual as number);
    // manual scores are already 0-100 from minMaxNormalize in manualRawScoreByPlayer,
    // but re-normalize within this position group for consistency.
    const manualNormalized = manualValues.length > 0 ? minMaxNormalize(manualValues) : [];
    let manualIdx = 0;

    const withScores: { player: Player; vegasScore: number | null; futuresContribution: number | null; manualContribution: number | null }[] =
      [];

    for (const g of group) {
      const futuresContribution = g.futures !== null ? futuresNormalized[futuresIdx++] : null;
      const manualContribution = g.manual !== null ? manualNormalized[manualIdx++] : null;

      let vegasScore: number | null = null;
      if (futuresContribution !== null && manualContribution !== null) {
        vegasScore = futuresContribution * FUTURES_WEIGHT + manualContribution * MANUAL_WEIGHT;
      } else if (futuresContribution !== null) {
        vegasScore = futuresContribution;
      } else if (manualContribution !== null) {
        vegasScore = manualContribution;
      }

      withScores.push({ player: g.player, vegasScore, futuresContribution, manualContribution });
    }

    const withData = withScores
      .filter((w) => w.vegasScore !== null)
      .sort((a, b) => (b.vegasScore as number) - (a.vegasScore as number));
    const withoutData = withScores.filter((w) => w.vegasScore === null);

    let rank = 1;
    for (const w of withData) {
      breakdownByPlayer.set(w.player.id, {
        playerId: w.player.id,
        vegasScore: Math.round((w.vegasScore as number) * 10) / 10,
        vegasPositionRank: rank++,
        futuresContribution: w.futuresContribution ?? 0,
        manualContribution: w.manualContribution,
        hasFutures: w.futuresContribution !== null,
        hasManual: w.manualContribution !== null,
      });
    }
    // Players with no Vegas signal keep analyst order so they stay sortable,
    // continuing the rank sequence after the players we do have data for.
    for (const w of withoutData.sort(
      (a, b) => a.player.analystPositionRank - b.player.analystPositionRank,
    )) {
      breakdownByPlayer.set(w.player.id, {
        playerId: w.player.id,
        vegasScore: 0,
        vegasPositionRank: rank++,
        futuresContribution: 0,
        manualContribution: null,
        hasFutures: false,
        hasManual: false,
      });
    }
  }

  const vegasAuctionValues = computeAuctionValues(
    players.map((p) => ({
      id: p.id,
      position: p.position,
      positionRank: breakdownByPlayer.get(p.id)?.vegasPositionRank ?? p.analystPositionRank,
    })),
    league,
  );

  const edgesByPlayer = new Map<string, DraftEdge>();
  for (const player of players) {
    const breakdown = breakdownByPlayer.get(player.id);
    if (!breakdown) continue;
    const vegasAuctionValue = vegasAuctionValues.get(player.id) ?? 1;
    const dollarEdge = vegasAuctionValue - player.analystAuctionValue;
    const rankGap = player.analystPositionRank - breakdown.vegasPositionRank;
    const hasData = breakdown.hasFutures || breakdown.hasManual;

    let signal: DraftEdge["signal"] = "neutral";
    if (hasData) {
      if (dollarEdge >= 8) signal = "strong-buy";
      else if (dollarEdge >= 3) signal = "buy";
      else if (dollarEdge <= -8) signal = "strong-fade";
      else if (dollarEdge <= -3) signal = "fade";
    }

    const suggestedMaxBid = Math.max(1, Math.round(player.analystAuctionValue + dollarEdge * 0.5));

    edgesByPlayer.set(player.id, {
      playerId: player.id,
      analystPositionRank: player.analystPositionRank,
      vegasPositionRank: breakdown.vegasPositionRank,
      rankGap,
      analystAuctionValue: player.analystAuctionValue,
      vegasAuctionValue,
      dollarEdge,
      suggestedMaxBid,
      signal,
    });
  }

  return { breakdownByPlayer, edgesByPlayer };
}
