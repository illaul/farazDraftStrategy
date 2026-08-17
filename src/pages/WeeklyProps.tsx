import { useMemo, useState } from "react";
import type { WeeklyPropsState } from "../hooks/useWeeklyProps";
import { MANUAL_STAT_LABELS } from "../lib/manualLines";

const LEAN_STYLES: Record<string, { label: string; className: string }> = {
  over: { label: "Lean OVER", className: "bg-[#0ca30c]/15 text-[#3ddc3d] ring-1 ring-[#0ca30c]/35" },
  under: { label: "Lean UNDER", className: "bg-[#d03b3b]/15 text-[#f29a9a] ring-1 ring-[#d03b3b]/35" },
  none: { label: "Toss-up", className: "bg-white/5 text-[#898781] ring-1 ring-white/10" },
};

export function WeeklyProps({ data }: { data: WeeklyPropsState }) {
  const [search, setSearch] = useState("");

  const rows = useMemo(() => {
    let list = data.edges;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((e) => e.playerName.toLowerCase().includes(q) || e.team.toLowerCase().includes(q));
    }
    return list;
  }, [data.edges, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Weekly Props</h1>
        <p className="mt-1 text-sm text-[#898781]">
          Compares this week's live Vegas player-prop lines against the analyst panel's weekly
          projections, same units, same players -- a lean only shows once the gap clears a minimum
          size so noise doesn't read as a signal.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-vegas-border bg-vegas-panel p-4">
        <label className="text-sm font-medium text-[#c3c2b7]">Week</label>
        <input
          type="number"
          min={1}
          max={18}
          value={data.week}
          onChange={(e) => data.setWeek(Math.min(18, Math.max(1, parseInt(e.target.value, 10) || 1)))}
          className="w-20 rounded-lg border border-vegas-border bg-vegas-dark px-3 py-1.5 text-sm text-white focus:border-vegas-gold focus:outline-none"
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search player or team..."
          className="min-w-[180px] flex-1 rounded-lg border border-vegas-border bg-vegas-dark px-3 py-1.5 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
        />
        <button
          onClick={data.refresh}
          className="rounded-lg border border-vegas-border px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
        >
          Refresh
        </button>
      </div>

      <StatusBanners data={data} />

      {rows.length > 0 && (
        <section className="rounded-xl border border-vegas-border bg-vegas-panel">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-vegas-border text-left text-xs uppercase tracking-wide text-[#898781]">
                  <th className="px-3 py-2">Player</th>
                  <th className="px-3 py-2">Stat</th>
                  <th className="px-3 py-2 text-right">Vegas Line</th>
                  <th className="px-3 py-2 text-right">Analyst Proj</th>
                  <th className="px-3 py-2 text-right">Edge</th>
                  <th className="px-3 py-2">Lean</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const style = LEAN_STYLES[e.lean];
                  return (
                    <tr key={`${e.playerName}-${e.statType}`} className="border-b border-vegas-border/50 hover:bg-white/5">
                      <td className="px-3 py-2">
                        <div className="font-medium text-white">{e.playerName}</div>
                        <div className="text-xs text-[#898781]">
                          {e.position} - {e.team}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-[#c3c2b7]">{MANUAL_STAT_LABELS[e.statType].replace(" (season O/U)", "")}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#c3c2b7]">
                        {e.vegasLine}
                        <div className="text-xs text-[#898781]">{e.vegasBookmakers.join(", ")}</div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#c3c2b7]">
                        {e.analystProjection}
                        <div className="text-xs text-[#898781]">{e.analystBasis === "panel" ? "panel avg" : "FP consensus"}</div>
                      </td>
                      <td
                        className="px-3 py-2 text-right tabular-nums font-medium"
                        style={{ color: e.edge >= 0 ? "#3ddc3d" : "#f29a9a" }}
                      >
                        {e.edge >= 0 ? "+" : ""}
                        {e.edge}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${style.className}`}>
                          {style.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function StatusBanners({ data }: { data: WeeklyPropsState }) {
  if (data.loading) {
    return (
      <div className="rounded-lg border border-vegas-border bg-vegas-panel px-4 py-2.5 text-sm text-[#c3c2b7]">
        Loading weekly props and projections...
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {data.propsNeedsUpgrade && (
        <div className="rounded-lg border border-[#c98500]/40 bg-[#c98500]/10 px-4 py-2.5 text-sm text-[#eda100]">
          Weekly player props need The Odds API <strong>Business tier</strong> ($99/mo) or higher --
          your current key doesn't include this market. Everything else in the app keeps working
          normally; this page will populate automatically once your key is upgraded.
        </div>
      )}
      {!data.propsNeedsUpgrade && data.propsSource === "unavailable" && (
        <div className="rounded-lg border border-vegas-border bg-vegas-panel px-4 py-2.5 text-sm text-[#898781]">
          Vegas props: {data.propsError ?? "unavailable"}
        </div>
      )}
      {data.projectionsSource === "unavailable" && (
        <div className="rounded-lg border border-vegas-border bg-vegas-panel px-4 py-2.5 text-sm text-[#898781]">
          Analyst projections: {data.projectionsError ?? "unavailable"}
        </div>
      )}
      {data.propsSource === "live" && data.projectionsSource === "live" && data.edges.length === 0 && (
        <div className="rounded-lg border border-vegas-border bg-vegas-panel px-4 py-2.5 text-sm text-[#898781]">
          Got both Vegas lines and analyst projections, but couldn't match any players between them
          yet for week {data.week}.
        </div>
      )}
      {data.propsSource === "live" && data.projectionsSource === "live" && data.edges.length > 0 && (
        <div className="rounded-lg border border-[#0ca30c]/30 bg-[#0ca30c]/10 px-4 py-2.5 text-sm text-[#3ddc3d]">
          {data.edges.length} player/stat comparisons for week {data.week}
          {data.projectionsBasis === "consensus" ? " (using FantasyPros' blended consensus projection -- no per-analyst breakdown was found for this endpoint)" : ""}.
        </div>
      )}
    </div>
  );
}
