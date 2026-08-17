import { useCallback, useEffect, useMemo, useState } from "react";
import type { DraftEdge, FuturesMarket, LeagueSettings, ManualLine, Player, VegasScoreBreakdown } from "../types";
import { fetchAnalystPlayers, type AnalystSource } from "../lib/analystData";
import { fetchVegasFutures } from "../lib/oddsApi";
import { computeVegasScoring } from "../lib/scoring";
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
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    (async () => {
      const [analystResult, futuresResult] = await Promise.all([
        fetchAnalystPlayers(league, getFantasyProsApiKey()),
        fetchVegasFutures(getOddsApiKey()),
      ]);
      if (cancelled) return;

      setPlayers(analystResult.players);
      setAnalystSource(analystResult.source);
      setAnalystError(analystResult.error ?? null);

      setFuturesMarkets(futuresResult.markets);
      setVegasSource(futuresResult.source);
      setVegasError(futuresResult.error ?? null);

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
    league,
    refresh,
    refreshManualLines,
  };
}
