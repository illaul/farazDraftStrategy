# VegasDraft

An NFL fantasy football auction-draft tool that compares **analyst consensus**
against **Vegas odds** to flag players worth bidding above or below the
"market" price, for a 12-team, $200-budget, half-PPR auction league.

For every rostered player it shows:

- **Analyst $ Value** — consensus auction value (what the market/other bidders
  will likely pay)
- **Vegas $ Value** — an auction value derived from Vegas signals instead of
  analyst opinion
- **Edge $** — the difference. Positive means Vegas is more bullish than
  analysts (a buy signal); negative means Vegas is more bearish (let the room
  overpay, fade it)
- **Suggested Max Bid** — a blended number: consensus price, nudged by half
  of your edge, so you get a premium for conviction without chasing the full
  jump to the Vegas number

## How the data works

There is no free, keyless API that publishes "analyst rankings" or
"season-long player prop O/U lines" directly, so this app is built from two
real data sources plus one manual input, combined through a documented,
swappable pipeline:

| Signal | Source | Notes |
|---|---|---|
| Analyst rank & auction value | [Fantasy Football Calculator](https://fantasyfootballcalculator.com/api-docs) (free, no key) | Crowdsourced ADP + auction values from real mock drafts, used as a stand-in for "analyst consensus." Swap for a paid FantasyPros key later behind the same `fetchAnalystPlayers()` function in `src/lib/analystData.ts` if you want hand-curated expert rankings instead. |
| Vegas futures | [The Odds API](https://the-odds-api.com/) (your key, free tier available) | There's no season-long player yardage/TD O/U market on this API — what's actually available pre-season are **futures/outright markets** (who leads the league in passing/rushing/receiving yards & TDs, MVP, Offensive ROY). The app discovers whichever of these markets are currently live and converts the odds to implied probability. |
| Manual sportsbook lines | You, via the **Manual Lines** page | Specific season O/U props (e.g. "Ja'Marr Chase Over/Under 1350.5 receiving yards") are common at DraftKings/FanDuel/BetMGM but aren't exposed by any free API. Enter them by hand and they blend into that player's Vegas Score alongside the futures data. |

If either live source fails (network issue, no markets currently posted,
rate limit, etc.) the app falls back automatically — analyst data falls back
to a bundled sample roster (`src/data/samplePlayers.ts`), Vegas futures
simply contribute nothing until a manual line or a live market is available.
The **Settings** page always shows which source is actually in use and why.

> **Note on this build:** the sandboxed environment this app was built in
> blocks outbound calls to arbitrary domains, so the live API calls could not
> be tested end-to-end from here. Both clients (`src/lib/analystData.ts`,
> `src/lib/oddsApi.ts`) are written defensively — try the live call, catch
> any failure, fall back cleanly — but you should confirm the live path once
> you run this yourself with real network access and (for Vegas data) your
> API key.

## The scoring math

`src/lib/vbd.ts` implements a simplified value-based drafting (VBD) engine:
a position-specific points-decay curve turns a rank into a projected-points
estimate, value-over-replacement is computed against a 12-team replacement
level, and total value-over-replacement is scaled so it sums to the league's
full cap (12 × $200 = $2,400, minus a $1 floor for every rosterable player).

The same engine is applied twice — once to analyst rank, once to the
Vegas-implied rank — which is what makes the two $ values directly
comparable. `src/lib/scoring.ts` blends futures-implied probability (40%
weight) and manual-line data (60% weight, since it's player-specific rather
than a blended award market) into one 0–100 Vegas Score per position, then
feeds the resulting rank into the same VBD function.

## Getting started

```bash
npm install
cp .env.example .env.local   # then paste your The Odds API key
npm run dev
```

`.env.local` is gitignored — your key never gets committed. If you'd rather
not use an env file, you can also paste the key into the in-app **Settings**
page; it's stored in `localStorage` only.

```bash
npm run build      # production build to dist/
npm run typecheck  # tsc --noEmit
npm run lint        # eslint
```

## League settings

Defaults to a 12-team, $200-budget, half-PPR auction with a standard
QB/RB/RB/WR/WR/TE/FLEX/DST/K + 6-bench roster (`src/types.ts`,
`DEFAULT_LEAGUE_SETTINGS`). Team count, budget, and scoring format are
editable from the **Settings** page.

## Known limitations / things to double check

- **Sample dataset is a snapshot, not gospel.** `src/data/samplePlayers.ts`
  is an editable starting roster ordered by approximate positional
  consensus as of when this was built — correct any ordering you disagree
  with, or replace it once live data is confirmed working.
- **Bye weeks in the sample dataset are placeholders** (cycled 5–14), not
  the real 2026 schedule.
- **Fantasy Football Calculator's ADP is crowdsourced, not hand-curated
  expert opinion.** It's real market data, but if you specifically want
  FantasyPros-style expert consensus rankings, that requires a paid API key
  — swap it into `fetchAnalystPlayers()`.
- **The Odds API's NFL futures coverage varies by season stage.** Markets
  like "Most Receiving Yards" may not be posted yet in the early offseason;
  the app handles an empty result gracefully, but coverage will improve
  closer to kickoff.
- This tool is for draft-prep decision support only — it is not gambling
  advice and isn't affiliated with any sportsbook.

## Project structure

```
src/
  types.ts              Core data types + default league settings
  data/samplePlayers.ts Bundled fallback player roster
  lib/
    analystData.ts       Fantasy Football Calculator client + sample fallback
    oddsApi.ts            The Odds API futures client
    manualLines.ts         localStorage CRUD for manual sportsbook lines
    vbd.ts                  Value-based drafting $ engine
    scoring.ts               Combines futures + manual lines into Vegas Score & $ edge
    apiKey.ts, leagueSettings.ts   Local persistence helpers
  hooks/useDraftData.ts   Ties data sources + scoring together for the UI
  components/             SignalBadge, EdgeBarChart
  pages/                  DraftBoard, PlayerDetail, ManualLines, Settings
```
