import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { DraftDataState } from "../hooks/useDraftData";
import type { ManualStatType } from "../types";
import { MANUAL_STAT_LABELS, STAT_TYPES_BY_POSITION, deleteManualLine, upsertManualLine } from "../lib/manualLines";

export function ManualLines({ data }: { data: DraftDataState }) {
  const [params] = useSearchParams();
  const preselectedPlayerId = params.get("playerId") ?? "";

  const [playerId, setPlayerId] = useState(preselectedPlayerId);
  const [statType, setStatType] = useState<ManualStatType>("receiving_yards");
  const [line, setLine] = useState("");
  const [sportsbook, setSportsbook] = useState("DraftKings");
  const [overPrice, setOverPrice] = useState("");
  const [underPrice, setUnderPrice] = useState("");
  const [search, setSearch] = useState("");

  const player = data.players.find((p) => p.id === playerId);
  const statOptions = player ? STAT_TYPES_BY_POSITION[player.position] : Object.keys(MANUAL_STAT_LABELS);

  const filteredPlayers = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.trim().toLowerCase();
    return data.players.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [data.players, search]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!playerId || !line) return;
    upsertManualLine({
      playerId,
      statType,
      line: parseFloat(line),
      overPrice: overPrice ? parseInt(overPrice, 10) : undefined,
      underPrice: underPrice ? parseInt(underPrice, 10) : undefined,
      sportsbook,
    });
    data.refreshManualLines();
    setLine("");
    setOverPrice("");
    setUnderPrice("");
  }

  function remove(id: string) {
    deleteManualLine(id);
    data.refreshManualLines();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Manual Sportsbook Lines</h1>
        <p className="mt-1 text-sm text-[#898781]">
          Season-long player yardage/TD O/U totals aren't offered by a free odds API -- if you find
          one at DraftKings, FanDuel, BetMGM, etc, enter it here and it blends into that player's
          Vegas Score alongside any live futures data.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-3 rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Player</label>
            {player ? (
              <div className="flex items-center justify-between rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white">
                <span>
                  {player.name} ({player.position} - {player.team})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPlayerId("");
                    setSearch("");
                  }}
                  className="text-xs text-[#898781] hover:text-white"
                >
                  change
                </button>
              </div>
            ) : (
              <div className="relative">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search player..."
                  className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
                />
                {filteredPlayers.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-vegas-border bg-vegas-dark shadow-xl">
                    {filteredPlayers.map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => {
                          setPlayerId(p.id);
                          setSearch("");
                        }}
                        className="block w-full px-3 py-2 text-left text-sm text-white hover:bg-white/10"
                      >
                        {p.name} <span className="text-[#898781]">({p.position} - {p.team})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Stat Type</label>
            <select
              value={statType}
              onChange={(e) => setStatType(e.target.value as ManualStatType)}
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white focus:border-vegas-gold focus:outline-none"
            >
              {statOptions.map((s) => (
                <option key={s} value={s}>
                  {MANUAL_STAT_LABELS[s as ManualStatType]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">O/U Line</label>
            <input
              value={line}
              onChange={(e) => setLine(e.target.value)}
              type="number"
              step="0.5"
              placeholder="e.g. 950.5"
              required
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Sportsbook</label>
            <input
              value={sportsbook}
              onChange={(e) => setSportsbook(e.target.value)}
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white focus:border-vegas-gold focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Over Price (optional)</label>
            <input
              value={overPrice}
              onChange={(e) => setOverPrice(e.target.value)}
              type="number"
              placeholder="-115"
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Under Price (optional)</label>
            <input
              value={underPrice}
              onChange={(e) => setUnderPrice(e.target.value)}
              type="number"
              placeholder="-105"
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={!playerId || !line}
          className="rounded-lg bg-vegas-gold px-4 py-2 text-sm font-semibold text-vegas-dark transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save Line
        </button>
      </form>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">All Manual Lines ({data.manualLines.length})</h2>
        {data.manualLines.length === 0 ? (
          <p className="text-sm text-[#898781]">No lines entered yet.</p>
        ) : (
          <div className="space-y-2">
            {data.manualLines.map((l) => {
              const p = data.players.find((pl) => pl.id === l.playerId);
              return (
                <div key={l.id} className="flex items-center justify-between rounded-lg border border-vegas-border/70 px-3 py-2 text-sm">
                  <div>
                    <div className="text-white">
                      {p?.name ?? l.playerId} <span className="text-[#898781]">- {MANUAL_STAT_LABELS[l.statType]}</span>
                    </div>
                    <div className="text-xs text-[#898781]">{l.sportsbook}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-white">O/U {l.line}</span>
                    <button onClick={() => remove(l.id)} className="text-xs text-[#f29a9a] hover:text-[#ff8080]">
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
