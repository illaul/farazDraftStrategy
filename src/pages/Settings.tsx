import { useState } from "react";
import type { DraftDataState } from "../hooks/useDraftData";
import {
  getFantasyProsApiKey,
  getOddsApiKey,
  hasEnvApiKey,
  hasEnvFantasyProsApiKey,
  setFantasyProsApiKey,
  setOddsApiKey,
} from "../lib/apiKey";
import { loadLeagueSettings, saveLeagueSettings } from "../lib/leagueSettings";
import type { LeagueSettings } from "../types";
import type { AnalystSource } from "../lib/analystData";

const ANALYST_SOURCE_LABELS: Record<AnalystSource, string> = {
  "live-fantasypros": "FantasyPros (named panel: Ratcliffe / Orginski / Miller)",
  "live-ffc": "Fantasy Football Calculator (fallback)",
  sample: "Bundled sample (fallback)",
};

export function Settings({ data }: { data: DraftDataState }) {
  const [keyInput, setKeyInput] = useState(hasEnvApiKey() ? "" : getOddsApiKey());
  const [saved, setSaved] = useState(false);
  const [fpKeyInput, setFpKeyInput] = useState(hasEnvFantasyProsApiKey() ? "" : getFantasyProsApiKey());
  const [fpSaved, setFpSaved] = useState(false);
  const [league, setLeague] = useState<LeagueSettings>(() => loadLeagueSettings());

  function saveKey(e: React.FormEvent) {
    e.preventDefault();
    setOddsApiKey(keyInput.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function saveFpKey(e: React.FormEvent) {
    e.preventDefault();
    setFantasyProsApiKey(fpKeyInput.trim());
    setFpSaved(true);
    setTimeout(() => setFpSaved(false), 2000);
  }

  function saveLeague(e: React.FormEvent) {
    e.preventDefault();
    saveLeagueSettings(league);
    window.location.reload();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-white">Settings</h1>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <h2 className="mb-1 text-sm font-semibold text-white">FantasyPros API Key</h2>
        <p className="mb-3 text-xs text-[#898781]">
          Powers the primary analyst signal: a 3-analyst named panel (Jeff Ratcliffe, Tyler
          Orginski, Seth Miller). Never committed to the repo -- either set{" "}
          <code className="rounded bg-black/30 px-1">VITE_FANTASYPROS_API_KEY</code> in a local{" "}
          <code className="rounded bg-black/30 px-1">.env.local</code> file (see README), or enter
          it below to store it only in this browser's localStorage. If unset or unreachable, the
          app falls back to Fantasy Football Calculator ADP, then bundled sample data.
        </p>

        {hasEnvFantasyProsApiKey() ? (
          <div className="rounded-lg border border-[#0ca30c]/30 bg-[#0ca30c]/10 px-3 py-2 text-sm text-[#3ddc3d]">
            Using API key from .env.local (VITE_FANTASYPROS_API_KEY).
          </div>
        ) : (
          <form onSubmit={saveFpKey} className="flex flex-wrap items-center gap-2">
            <input
              value={fpKeyInput}
              onChange={(e) => setFpKeyInput(e.target.value)}
              placeholder="Paste your FantasyPros API key"
              type="password"
              className="min-w-[280px] flex-1 rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
            />
            <button type="submit" className="rounded-lg bg-vegas-gold px-4 py-2 text-sm font-semibold text-vegas-dark hover:opacity-90">
              Save
            </button>
            {fpSaved && <span className="text-xs text-[#3ddc3d]">Saved. Refresh data to use it.</span>}
          </form>
        )}
      </section>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <h2 className="mb-1 text-sm font-semibold text-white">Vegas Odds API Key</h2>
        <p className="mb-3 text-xs text-[#898781]">
          Powers The Odds API futures/outright calls. Never committed to the repo -- either set{" "}
          <code className="rounded bg-black/30 px-1">VITE_ODDS_API_KEY</code> in a local{" "}
          <code className="rounded bg-black/30 px-1">.env.local</code> file (see README), or enter it
          below to store it only in this browser's localStorage.
        </p>

        {hasEnvApiKey() ? (
          <div className="rounded-lg border border-[#0ca30c]/30 bg-[#0ca30c]/10 px-3 py-2 text-sm text-[#3ddc3d]">
            Using API key from .env.local (VITE_ODDS_API_KEY).
          </div>
        ) : (
          <form onSubmit={saveKey} className="flex flex-wrap items-center gap-2">
            <input
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste your The Odds API key"
              type="password"
              className="min-w-[280px] flex-1 rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white placeholder:text-[#666] focus:border-vegas-gold focus:outline-none"
            />
            <button type="submit" className="rounded-lg bg-vegas-gold px-4 py-2 text-sm font-semibold text-vegas-dark hover:opacity-90">
              Save
            </button>
            {saved && <span className="text-xs text-[#3ddc3d]">Saved. Refresh data to use it.</span>}
          </form>
        )}
      </section>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">League Settings</h2>
        <form onSubmit={saveLeague} className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Teams</label>
            <input
              type="number"
              value={league.teamCount}
              onChange={(e) => setLeague({ ...league, teamCount: parseInt(e.target.value, 10) || 0 })}
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white focus:border-vegas-gold focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Auction Budget ($)</label>
            <input
              type="number"
              value={league.auctionBudget}
              onChange={(e) => setLeague({ ...league, auctionBudget: parseInt(e.target.value, 10) || 0 })}
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white focus:border-vegas-gold focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#898781]">Scoring</label>
            <select
              value={league.scoring}
              onChange={(e) => setLeague({ ...league, scoring: e.target.value as LeagueSettings["scoring"] })}
              className="w-full rounded-lg border border-vegas-border bg-vegas-dark px-3 py-2 text-sm text-white focus:border-vegas-gold focus:outline-none"
            >
              <option value="standard">Standard</option>
              <option value="half-ppr">Half-PPR</option>
              <option value="ppr">PPR</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <button type="submit" className="rounded-lg bg-vegas-gold px-4 py-2 text-sm font-semibold text-vegas-dark hover:opacity-90">
              Save & Reload
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-vegas-border bg-vegas-panel p-5 text-sm">
        <h2 className="mb-3 text-sm font-semibold text-white">Data Source Diagnostics</h2>
        <dl className="space-y-2 text-[#c3c2b7]">
          <div className="flex justify-between gap-4">
            <dt className="text-[#898781]">Analyst data source</dt>
            <dd className="text-right">
              {data.analystSource ? ANALYST_SOURCE_LABELS[data.analystSource] : "loading..."}
            </dd>
          </div>
          {data.analystError && (
            <div className="flex justify-between gap-4">
              <dt className="text-[#898781]">Analyst error</dt>
              <dd className="text-right text-[#f29a9a]">{data.analystError}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-[#898781]">Vegas futures source</dt>
            <dd>{data.vegasSource ?? "loading..."}</dd>
          </div>
          {data.vegasError && (
            <div className="flex justify-between gap-4">
              <dt className="text-[#898781]">Vegas error</dt>
              <dd className="text-right text-[#f29a9a]">{data.vegasError}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-[#898781]">Futures markets fetched</dt>
            <dd>{data.futuresMarkets.length}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#898781]">Real auction $ data</dt>
            <dd className="text-right">
              {data.realValueSource === "live-mfl"
                ? `MyFantasyLeague AAV -- ${data.realValueMatchCount}/${data.realValueTotalCount} players matched`
                : data.realValueSource === "unavailable"
                  ? "Unavailable -- showing modeled estimates"
                  : "loading..."}
            </dd>
          </div>
          {data.realValueError && (
            <div className="flex justify-between gap-4">
              <dt className="text-[#898781]">Real auction $ error</dt>
              <dd className="text-right text-[#f29a9a]">{data.realValueError}</dd>
            </div>
          )}
        </dl>
        <button
          onClick={data.refresh}
          className="mt-4 rounded-lg border border-vegas-border px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
        >
          Refresh now
        </button>
      </section>
    </div>
  );
}
