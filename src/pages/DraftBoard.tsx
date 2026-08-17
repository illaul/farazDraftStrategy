import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { DraftDataState } from "../hooks/useDraftData";
import type { Position } from "../types";
import { SignalBadge } from "../components/SignalBadge";
import { EdgeBarChart, type EdgeBarDatum } from "../components/EdgeBarChart";

type SortKey = "dollarEdge" | "analystAuctionValue" | "vegasAuctionValue" | "rankGap" | "analystOverallRank";

const POSITIONS: (Position | "ALL")[] = ["ALL", "QB", "RB", "WR", "TE"];

export function DraftBoard({ data }: { data: DraftDataState }) {
  const [position, setPosition] = useState<Position | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("dollarEdge");

  const rows = useMemo(() => {
    let list = data.players.filter((p) => (position === "ALL" ? true : p.position === position));
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.team.toLowerCase().includes(q));
    }
    return list
      .map((p) => ({ player: p, edge: data.edgesByPlayer.get(p.id), breakdown: data.breakdownByPlayer.get(p.id) }))
      .filter((r) => r.edge)
      .sort((a, b) => {
        const ea = a.edge!;
        const eb = b.edge!;
        if (sortKey === "analystOverallRank") return a.player.analystOverallRank - b.player.analystOverallRank;
        if (sortKey === "rankGap") return eb.rankGap - ea.rankGap;
        return (eb[sortKey] as number) - (ea[sortKey] as number);
      });
  }, [data.players, data.edgesByPlayer, data.breakdownByPlayer, position, search, sortKey]);

  const chartData: EdgeBarDatum[] = useMemo(() => {
    const withData = rows.filter((r) => r.breakdown?.hasFutures || r.breakdown?.hasManual);
    const sorted = [...withData].sort((a, b) => Math.abs(b.edge!.dollarEdge) - Math.abs(a.edge!.dollarEdge));
    return sorted.slice(0, 12).map((r) => ({
      id: r.player.id,
      name: r.player.name,
      position: r.player.position,
      dollarEdge: r.edge!.dollarEdge,
    }));
  }, [rows]);

  const totalPool = data.league.teamCount * data.league.auctionBudget;

  return (
    <div className="space-y-6">
      <DataStatusBanner data={data} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="League Pool" value={`$${totalPool.toLocaleString()}`} sub={`${data.league.teamCount} teams x $${data.league.auctionBudget}`} />
        <StatTile label="Scoring" value={data.league.scoring === "half-ppr" ? "Half-PPR" : data.league.scoring} sub="auction, 12-team" />
        <StatTile label="Players Tracked" value={String(data.players.length)} sub="QB / RB / WR / TE" />
        <StatTile
          label="Vegas Signal Coverage"
          value={`${Math.round((countWithData(data) / Math.max(1, data.players.length)) * 100)}%`}
          sub="have futures or manual lines"
        />
      </div>

      {chartData.length > 0 && (
        <section className="rounded-xl border border-vegas-border bg-vegas-panel p-4">
          <h2 className="mb-1 text-sm font-semibold text-white">Biggest Vegas Edges</h2>
          <p className="mb-3 text-xs text-[#898781]">
            Blue = Vegas values them above the analyst consensus auction price (consider bidding
            more). Red = Vegas values them below consensus (consider fading / letting the room
            overpay).
          </p>
          <EdgeBarChart data={chartData} />
        </section>
      )}

      <section className="rounded-xl border border-vegas-border bg-vegas-panel">
        <div className="flex flex-wrap items-center gap-3 border-b border-vegas-border p-3">
          <div className="flex overflow-hidden rounded-lg border border-vegas-border">
            {POSITIONS.map((pos) => (
              <button
                key={pos}
                onClick={() => setPosition(pos)}
                className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                  position === pos ? "bg-vegas-gold text-vegas-dark" : "bg-transparent text-[#c3c2b7] hover:bg-white/5"
                }`}
              >
                {pos}
              </button>
            ))}
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player or team..."
            className="min-w-[180px] flex-1 rounded-lg border border-vegas-border bg-vegas-dark px-3 py-1.5 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
          />
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="rounded-lg border border-vegas-border bg-vegas-dark px-3 py-1.5 text-sm text-white focus:border-vegas-gold focus:outline-none"
          >
            <option value="dollarEdge">Sort: Vegas Edge $</option>
            <option value="analystAuctionValue">Sort: Analyst $ Value</option>
            <option value="vegasAuctionValue">Sort: Vegas $ Value</option>
            <option value="rankGap">Sort: Rank Gap</option>
            <option value="analystOverallRank">Sort: Analyst Overall Rank</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-vegas-border text-left text-xs uppercase tracking-wide text-[#898781]">
                <th className="px-3 py-2">Rank</th>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2">Pos</th>
                <th className="px-3 py-2">Team</th>
                <th className="px-3 py-2 text-right">Analyst $</th>
                <th className="px-3 py-2 text-right">Vegas $</th>
                <th className="px-3 py-2 text-right">Edge $</th>
                <th className="px-3 py-2 text-right">Max Bid</th>
                <th className="px-3 py-2">Signal</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ player, edge, breakdown }) => (
                <tr key={player.id} className="border-b border-vegas-border/50 hover:bg-white/5">
                  <td className="px-3 py-2 tabular-nums text-[#898781]">{player.analystOverallRank}</td>
                  <td className="px-3 py-2">
                    <Link to={`/player/${player.id}`} className="font-medium text-white hover:text-vegas-gold">
                      {player.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-[#c3c2b7]">{player.position}</td>
                  <td className="px-3 py-2 text-[#c3c2b7]">{player.team}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#c3c2b7]">${edge!.analystAuctionValue}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#c3c2b7]">${edge!.vegasAuctionValue}</td>
                  <td
                    className="px-3 py-2 text-right tabular-nums font-medium"
                    style={{ color: edge!.dollarEdge >= 0 ? "#3ddc3d" : "#f29a9a" }}
                  >
                    {edge!.dollarEdge >= 0 ? "+" : ""}
                    {edge!.dollarEdge}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold text-vegas-gold">
                    ${edge!.suggestedMaxBid}
                  </td>
                  <td className="px-3 py-2">
                    <SignalBadge signal={edge!.signal} hasData={Boolean(breakdown?.hasFutures || breakdown?.hasManual)} />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-[#898781]">
                    No players match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function countWithData(data: DraftDataState): number {
  let n = 0;
  for (const b of data.breakdownByPlayer.values()) {
    if (b.hasFutures || b.hasManual) n++;
  }
  return n;
}

function StatTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-vegas-border bg-vegas-panel p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-[#898781]">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-white tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs text-[#898781]">{sub}</div>
    </div>
  );
}

function DataStatusBanner({ data }: { data: DraftDataState }) {
  if (data.loading) {
    return (
      <div className="rounded-lg border border-vegas-border bg-vegas-panel px-4 py-2.5 text-sm text-[#c3c2b7]">
        Loading analyst rankings and Vegas futures...
      </div>
    );
  }
  const parts: string[] = [];
  if (data.analystSource === "live-fantasypros") parts.push("Analyst data: FantasyPros named panel");
  if (data.analystSource === "live-ffc") parts.push("Analyst data: Fantasy Football Calculator (fallback -- FantasyPros unavailable)");
  if (data.analystSource === "sample") parts.push("Analyst data: bundled sample (all live sources failed)");
  if (data.vegasSource === "unavailable") parts.push("Vegas futures: unavailable");
  if (data.vegasSource === "live") parts.push("Vegas futures: live");

  // Flag anything short of the named panel -- you're paying for FantasyPros
  // specifically, so silently running on a fallback should be visible.
  const hasIssue = data.analystSource !== "live-fantasypros" || data.vegasSource === "unavailable";

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-sm ${
        hasIssue ? "border-[#c98500]/40 bg-[#c98500]/10 text-[#eda100]" : "border-[#0ca30c]/30 bg-[#0ca30c]/10 text-[#3ddc3d]"
      }`}
    >
      <span>{parts.join(" · ")}</span>
      <button onClick={data.refresh} className="rounded-md border border-current/40 px-2.5 py-1 text-xs font-medium hover:bg-white/10">
        Refresh data
      </button>
    </div>
  );
}
