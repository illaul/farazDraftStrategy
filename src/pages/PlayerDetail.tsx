import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import type { DraftDataState } from "../hooks/useDraftData";
import { SignalBadge } from "../components/SignalBadge";
import { AuctionValueSourceBadge } from "../components/AuctionValueSourceBadge";
import { MANUAL_STAT_LABELS } from "../lib/manualLines";
import { matchesPlayerName } from "../lib/oddsApi";

export function PlayerDetail({ data }: { data: DraftDataState }) {
  const { id } = useParams();
  const player = data.players.find((p) => p.id === id);

  if (!player) {
    return (
      <div className="rounded-xl border border-vegas-border bg-vegas-panel p-6 text-[#898781]">
        Player not found. <Link to="/" className="text-vegas-gold">Back to draft board</Link>
      </div>
    );
  }

  const edge = data.edgesByPlayer.get(player.id);
  const breakdown = data.breakdownByPlayer.get(player.id);
  const matchedMarkets = data.futuresMarkets.filter(
    (m) => m.position === player.position && m.outcomes.some((o) => matchesPlayerName(o.playerName, player.name)),
  );
  const playerManualLines = data.manualLines.filter((l) => l.playerId === player.id);

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm text-[#898781] hover:text-vegas-gold">
        &larr; Back to draft board
      </Link>

      <div className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">{player.name}</h1>
            <p className="text-sm text-[#898781]">
              {player.position} · {player.team} · Bye {player.bye} · Analyst {player.position}
              {player.analystPositionRank} · Overall #{player.analystOverallRank}
            </p>
          </div>
          {edge && <SignalBadge signal={edge.signal} hasData={Boolean(breakdown?.hasFutures || breakdown?.hasManual)} />}
        </div>

        {edge && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile
              label="Analyst $ Value"
              value={`$${edge.analystAuctionValue}`}
              badge={<AuctionValueSourceBadge source={player.auctionValueSource} />}
            />
            <Tile label="Vegas $ Value" value={`$${edge.vegasAuctionValue}`} />
            <Tile
              label="Dollar Edge"
              value={`${edge.dollarEdge >= 0 ? "+" : ""}$${edge.dollarEdge}`}
              accent={edge.dollarEdge >= 0 ? "#3ddc3d" : "#f29a9a"}
            />
            <Tile label="Suggested Max Bid" value={`$${edge.suggestedMaxBid}`} accent="#C9A24B" />
          </div>
        )}
      </div>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">Vegas Futures Signal</h2>
        {matchedMarkets.length === 0 ? (
          <p className="text-sm text-[#898781]">
            No live season-leader futures market currently mentions this player. Add a specific
            sportsbook line below via Manual Lines, or check back once markets are posted closer to
            the season.
          </p>
        ) : (
          <div className="space-y-2">
            {matchedMarkets.map((m) => {
              const outcome = m.outcomes.find((o) => matchesPlayerName(o.playerName, player.name))!;
              return (
                <div
                  key={`${m.marketKey}-${m.bookmaker}`}
                  className="flex items-center justify-between rounded-lg border border-vegas-border/70 px-3 py-2 text-sm"
                >
                  <div>
                    <div className="text-white">{m.marketTitle}</div>
                    <div className="text-xs text-[#898781]">{m.bookmaker}</div>
                  </div>
                  <div className="text-right">
                    <div className="tabular-nums text-white">
                      {outcome.price > 0 ? "+" : ""}
                      {outcome.price}
                    </div>
                    <div className="text-xs text-[#898781]">{(outcome.impliedProbability * 100).toFixed(1)}% implied</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Manual Sportsbook Lines</h2>
          <Link to={`/manual-lines?playerId=${player.id}`} className="text-xs text-vegas-gold hover:underline">
            + Add a line for {player.name.split(" ")[0]}
          </Link>
        </div>
        {playerManualLines.length === 0 ? (
          <p className="text-sm text-[#898781]">
            No manual lines entered yet. If you see a season-long O/U prop for this player at a
            sportsbook, add it for a more precise Vegas signal.
          </p>
        ) : (
          <div className="space-y-2">
            {playerManualLines.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-lg border border-vegas-border/70 px-3 py-2 text-sm">
                <div>
                  <div className="text-white">{MANUAL_STAT_LABELS[l.statType]}</div>
                  <div className="text-xs text-[#898781]">{l.sportsbook}</div>
                </div>
                <div className="tabular-nums text-white">O/U {l.line}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {breakdown && (
        <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5 text-sm text-[#c3c2b7]">
          <h2 className="mb-2 text-sm font-semibold text-white">Score Breakdown</h2>
          <p>
            Vegas Score: <span className="tabular-nums text-white">{breakdown.vegasScore}</span> / 100
            (position rank #{breakdown.vegasPositionRank})
          </p>
          <p className="mt-1 text-xs text-[#898781]">
            Futures contribution: {breakdown.hasFutures ? breakdown.futuresContribution.toFixed(1) : "n/a"} · Manual
            contribution: {breakdown.hasManual ? breakdown.manualContribution!.toFixed(1) : "n/a"}
          </p>
        </section>
      )}
    </div>
  );
}

function Tile({ label, value, accent, badge }: { label: string; value: string; accent?: string; badge?: ReactNode }) {
  return (
    <div className="rounded-lg border border-vegas-border/70 bg-vegas-dark/40 p-3">
      <div className="text-xs uppercase tracking-wide text-[#898781]">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums" style={{ color: accent ?? "white" }}>
        {value}
        {badge}
      </div>
    </div>
  );
}
