import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchWeeklyPlayerProps, type WeeklyPropLine } from "../lib/oddsApi";
import { fetchFantasyProsWeeklyProjections, type WeeklyProjectionRow } from "../lib/fantasyPros";
import { computeWeeklyEdges, type WeeklyEdge } from "../lib/weeklyEdge";
import { getFantasyProsApiKey, getOddsApiKey } from "../lib/apiKey";

/** Rough default week guess from today's date -- NFL week 1 kicks off
 * roughly the first Thursday after Labor Day each year. This is only a
 * starting point for the week selector; the exact date shifts year to year,
 * so the user can always override it. */
function guessCurrentNflWeek(date: Date): number {
  const year = date.getMonth() >= 6 ? date.getFullYear() : date.getFullYear() - 1;
  const seasonAnchor = new Date(year, 8, 4); // ~Sept 4, a reasonable week-1 approximation
  if (date < seasonAnchor) return 1;
  const weeksSince = Math.floor((date.getTime() - seasonAnchor.getTime()) / (7 * 24 * 60 * 60 * 1000));
  return Math.min(18, Math.max(1, weeksSince + 1));
}

export interface WeeklyPropsState {
  loading: boolean;
  week: number;
  setWeek: (week: number) => void;

  propLines: WeeklyPropLine[];
  propsSource: "live" | "unavailable" | null;
  propsNeedsUpgrade: boolean;
  propsError: string | null;

  projectionRows: WeeklyProjectionRow[];
  projectionsSource: "live" | "unavailable" | null;
  projectionsBasis: "panel" | "consensus" | null;
  projectionsError: string | null;

  edges: WeeklyEdge[];
  refresh: () => void;
}

export function useWeeklyProps(): WeeklyPropsState {
  const [week, setWeek] = useState(() => guessCurrentNflWeek(new Date()));
  const [loading, setLoading] = useState(true);
  const [propLines, setPropLines] = useState<WeeklyPropLine[]>([]);
  const [propsSource, setPropsSource] = useState<"live" | "unavailable" | null>(null);
  const [propsNeedsUpgrade, setPropsNeedsUpgrade] = useState(false);
  const [propsError, setPropsError] = useState<string | null>(null);
  const [projectionRows, setProjectionRows] = useState<WeeklyProjectionRow[]>([]);
  const [projectionsSource, setProjectionsSource] = useState<"live" | "unavailable" | null>(null);
  const [projectionsBasis, setProjectionsBasis] = useState<"panel" | "consensus" | null>(null);
  const [projectionsError, setProjectionsError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    (async () => {
      const [propsResult, projectionsResult] = await Promise.all([
        fetchWeeklyPlayerProps(getOddsApiKey()),
        fetchFantasyProsWeeklyProjections(getFantasyProsApiKey(), week),
      ]);
      if (cancelled) return;

      setPropLines(propsResult.lines);
      setPropsSource(propsResult.source);
      setPropsNeedsUpgrade(propsResult.needsUpgrade);
      setPropsError(propsResult.error ?? null);

      setProjectionRows(projectionsResult.rows);
      setProjectionsSource(projectionsResult.source);
      setProjectionsBasis(projectionsResult.basis);
      setProjectionsError(projectionsResult.error ?? null);

      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [week, reloadToken]);

  const refresh = useCallback(() => setReloadToken((t) => t + 1), []);

  const edges = useMemo(
    () => computeWeeklyEdges(propLines, projectionRows, projectionsBasis ?? "consensus"),
    [propLines, projectionRows, projectionsBasis],
  );

  return {
    loading,
    week,
    setWeek,
    propLines,
    propsSource,
    propsNeedsUpgrade,
    propsError,
    projectionRows,
    projectionsSource,
    projectionsBasis,
    projectionsError,
    edges,
    refresh,
  };
}
