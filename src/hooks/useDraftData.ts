import { useCallback, useEffect, useMemo, useState } from "react";
import type { DraftEdge, FuturesMarket, LeagueSettings, ManualLine, Player, VegasScoreBreakdown } from "../types";
import { fetchAnalystPlayers, type AnalystSource } from "../lib/analystData";
import { fetchVegasFutures } from "../lib/oddsApi";
import { computeVegasScoring } from "../lib/scoring";
import { computeTiers, fetchDstKPlayers } from "../lib/tiers";
import { fetchRealAuctionValues, overlayRealAuctionValues } from "../lib/auctionValues";
import { loadManualLines } from "../lib/manualLines";
import { getFantasyProsApiKey, getOddsApiKey } from "../lib/apiKey";
import { loadLeagueSettings } from "../lib/leagueSettings";

export interface DraftDataState {
  loading: boolean;
  players: Player[];
  analystSource: AnalystSource | null;
  analystError: string | null;
  futuresMarkets: FuturesMarket[];
  vegasSource: "live" | "unavailable" | null;
  vegasError: string | null;
  manualLines: ManualLine[];
  breakdownByPlayer: Map<string, VegasScoreBreakdown>;
  edgesByPlayer: Map<string, DraftEdge>;

  /** DST/K -- analyst-tier-only, see tiers.ts. Never enters `players` above. */
  dstKPlayers: Player[];
  dstKSource: AnalystSource | null;
  dstKError: string | null;

  /** Tier number (1 = best) per player id, spanning all 6 positions --
   * QB/RB/WR/TE from `players`, DST/K from `dstKPlayers`. */
  tierByPlayer: Map<string, number>;

  /** Real auction $ overlay (MyFantasyLeague AAV) -- an enhancement layer on
   * top of whichever source ranked players; see auctionValues.ts. Absence
   * never blocks anything, it just means every player stays on the app's
   * own modeled $ estimate (Player.auctionValueSource === "modeled"). */
  realValueSource: "live-mfl" | "unavailable" | null;
  realValueError: string | null;
  realValueMatchCount: number;
  realValueTotalCount: number;

  league: LeagueSettings;
  refresh: () => void;
  refreshManualLines: () => void;
}

export function useDraftData(): DraftDataState {
  const [league] = useState<LeagueSettings>(() => loadLeagueSettings());
  const [loading, setLoading] = useState(true);
  const [players, setPlayers] = useState<Player[]>([]);
  const [analystSource, setAnalystSource] = useState<AnalystSource | null>(null);
  const [analystError, setAnalystError] = useState<string | null>(null);
  const [futuresMarkets, setFuturesMarkets] = useState<FuturesMarket[]>([]);
  const [vegasSource, setVegasSource] = useState<"live" | "unavailable" | null>(null);
  const [vegasError, setVegasError] = useState<string | null>(null);
  const [manualLines, setManualLines] = useState<ManualLine[]>(() => loadManualLines());
  const [dstKPlayers, setDstKPlayers] = useState<Player[]>([]);
  const [dstKSource, setDstKSource] = useState<AnalystSource | null>(null);
  const [dstKError, setDstKError] = useState<string | null>(null);
  const [realValueSource, setRealValueSource] = useState<"live-mfl" | "unavailable" | null>(null);
  const [realValueError, setRealValueError] = useState<string | null>(null);
  const [realValueMatchCount, setRealValueMatchCount] = useState(0);
  const [realValueTotalCount, setRealValueTotalCount] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    (async () => {
      const [realResult, analystResult, futuresResult, dstKResult] = await Promise.all([
        fetchRealAuctionValues(league),
        fetchAnalystPlayers(league, getFantasyProsApiKey()),
        fetchVegasFutures(getOddsApiKey()),
        fetchDstKPlayers(getFantasyProsApiKey(), league),
      ]);
      if (cancelled) return;

      const { players: overlaidPlayers, matchedCount: coreMatched } = overlayRealAuctionValues(
        analystResult.players,
        realResult.rows,
      );
      const { players: overlaidDstK, matchedCount: dstKMatched } = overlayRealAuctionValues(
        dstKResult.players,
        realResult.rows,
      );

      setPlayers(overlaidPlayers);
      setAnalystSource(analystResult.source);
      setAnalystError(analystResult.error ?? null);

      setFuturesMarkets(futuresResult.markets);
      setVegasSource(futuresResult.source);
      setVegasError(futuresResult.error ?? null);

      setDstKPlayers(overlaidDstK);
      setDstKSource(dstKResult.source);
      setDstKError(dstKResult.error ?? null);

      setRealValueSource(realResult.source);
      setRealValueError(realResult.error ?? null);
      setRealValueMatchCount(coreMatched + dstKMatched);
      setRealValueTotalCount(overlaidPlayers.length + overlaidDstK.length);

      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [league, reloadToken]);

  const refresh = useCallback(() => setReloadToken((t) => t + 1), []);
  const refreshManualLines = useCallback(() => setManualLines(loadManualLines()), []);

  const { breakdownByPlayer, edgesByPlayer } = useMemo(
    () => computeVegasScoring(players, futuresMarkets, manualLines, league),
    [players, futuresMarkets, manualLines, league],
  );

  const tierByPlayer = useMemo(() => {
    const all = [...players, ...dstKPlayers].map((p) => ({
      id: p.id,
      position: p.position,
      value: p.analystAuctionValue,
    }));
    return computeTiers(all);
  }, [players, dstKPlayers]);

  return {
    loading,
    players,
    analystSource,
    analystError,
    futuresMarkets,
    vegasSource,
    vegasError,
    manualLines,
    breakdownByPlayer,
    edgesByPlayer,
    dstKPlayers,
    dstKSource,
    dstKError,
    tierByPlayer,
    realValueSource,
    realValueError,
    realValueMatchCount,
    realValueTotalCount,
    league,
    refresh,
    refreshManualLines,
  };
}
