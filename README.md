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
"season-long player prop O/U lines" directly, so this app is built from
three real data sources plus one manual input, combined through a
documented, swappable pipeline.

### Analyst signal — a 3-tier fallback chain

Rather than FantasyPros' full ~150-expert blended consensus, this app uses a
**custom named panel of three analysts**, each a recent #1 finisher in
FantasyPros' own draft-accuracy contest:

1. **Jeff Ratcliffe** (FTN Fantasy) — FantasyPros multi-year (2023–2025) draft-accuracy #1
2. **Tyler Orginski** (FTN Fantasy) — FantasyPros 2024 single-season draft-accuracy #1
3. **Seth Miller** (Crossroads Fantasy Football) — FantasyPros 2025 single-season draft-accuracy #1

*(A fourth analyst, Jody Smith of Draft Sharks, was considered — he's actually
the FantasyPros multi-year #1 finisher too — but ruled out: Draft Sharks has
no official API, only a paid third-party scraping proxy on top of a separate
subscription. Seth Miller was chosen instead since he's independently
in-network at FantasyPros and resolvable through the same API/key as the
other two.)*

Their individual ranks are blended into one rank per player using
FantasyPros' own ECR method — rank converted to points, points **summed**
(not averaged) — with **equal weight** across the three analysts
(`ANALYST_WEIGHTS` in `src/lib/fantasyPros.ts`; easy to change if you'd
rather weight by accuracy instead). The blended rank feeds into the same VBD
dollar-value engine as everything else.

Analyst data actually resolves through 3 tiers, each falling through to the
next on any failure:

| Tier | Source | Notes |
|---|---|---|
| 1 (primary) | [FantasyPros API](https://www.fantasypros.com/api-data/) — your key | The 3-analyst named panel above. Requires a FantasyPros API key (personal keys are bundled with an HOF subscription, ~$8.99/mo annual). See `src/lib/fantasyPros.ts`. |
| 2 (fallback) | [Fantasy Football Calculator](https://fantasyfootballcalculator.com/api-docs) (free, no key) | Crowdsourced ADP + auction values from real mock drafts — market behavior, not expert opinion, but a solid free fallback if FantasyPros is unavailable. |
| 3 (last resort) | Bundled sample roster (`src/data/samplePlayers.ts`) | Always available. |

The **Settings** page and the draft board's status banner always show which
tier is actually active — including an explicit warning whenever tier 1
(the panel you're paying for) isn't the one in use.

### Vegas signal

| Signal | Source | Notes |
|---|---|---|
| Vegas futures | [The Odds API](https://the-odds-api.com/) (your key, free tier available) | There's no season-long player yardage/TD O/U market on this API — what's actually available pre-season are **futures/outright markets** (who leads the league in passing/rushing/receiving yards & TDs, MVP, Offensive ROY). The app discovers whichever of these markets are currently live and converts the odds to implied probability. |
| Manual sportsbook lines | You, via the **Manual Lines** page | Specific season O/U props (e.g. "Ja'Marr Chase Over/Under 1350.5 receiving yards") are common at DraftKings/FanDuel/BetMGM but aren't exposed by any free API. Enter them by hand and they blend into that player's Vegas Score alongside the futures data. |

If the Vegas futures call fails (network issue, no markets currently posted,
rate limit, etc.) it simply contributes nothing until a manual line or a
live market is available — never blocks the rest of the app.

> **Note on this build:** the sandboxed environment this app was built in
> blocks outbound calls to arbitrary domains (confirmed for both
> fantasypros.com and the-odds-api.com), so none of the live API calls could
> be tested end-to-end from here. Every client (`src/lib/fantasyPros.ts`,
> `src/lib/analystData.ts`, `src/lib/oddsApi.ts`) is written defensively — try
> the live call, catch any failure, fall through cleanly — verified in-sandbox
> by confirming the fallback chain itself behaves correctly (see the graceful
> degradation this produces, below), but the actual live response can only be
> confirmed by running this with a real key outside this sandbox.
>
> **The single biggest unverified risk:** `src/lib/fantasyPros.ts`'s exact
> endpoint path and its `extractExpertBreakdown()` field-name guesses for the
> embedded per-expert data are best-effort from public documentation, not a
> confirmed live response. If FantasyPros silently falls through to tier 2/3
> after you add a real key, check the Settings diagnostics error message
> first — the fix is almost always adding another candidate field name to the
> `*_KEYS` arrays in that file, or adjusting the request URL, not touching the
> blending math.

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
cp .env.example .env.local   # then paste your FantasyPros + The Odds API keys
npm run dev
```

`.env.local` is gitignored — your keys never get committed. If you'd rather
not use an env file, you can also paste either key into the in-app
**Settings** page; each is stored in `localStorage` only. The FantasyPros key
is optional — without it, the app runs on the Fantasy Football Calculator
fallback (or bundled sample data) automatically.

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
- **Fantasy Football Calculator (tier 2) is crowdsourced ADP, not expert
  opinion.** It's real market data and a fine fallback, but if you're seeing
  it active instead of the FantasyPros panel, check Settings diagnostics for
  why tier 1 fell through.
- **The FantasyPros integration's exact endpoint/response shape is an
  educated guess**, not verified against a live call (see the callout above)
  — it may need a small adjustment in `src/lib/fantasyPros.ts` once you test
  it with a real key.
- **The 3-analyst panel won't cover every deep bench player.** A player none
  of Ratcliffe/Orginski/Miller ranked simply won't appear while tier 1 is
  active — same limitation the FFC tier already has for deep sleepers.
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
  data/samplePlayers.ts Bundled fallback player roster (tier 3)
  lib/
    fantasyPros.ts        FantasyPros named-panel client + rank blending (tier 1)
    analystData.ts        3-tier analyst fallback chain (FantasyPros -> FFC -> sample)
    oddsApi.ts             The Odds API futures client
    nameMatch.ts             Shared fuzzy name-matching (players + analysts)
    manualLines.ts            localStorage CRUD for manual sportsbook lines
    vbd.ts                     Value-based drafting $ engine
    scoring.ts                  Combines futures + manual lines into Vegas Score & $ edge
    apiKey.ts, leagueSettings.ts   Local persistence helpers
  hooks/useDraftData.ts   Ties data sources + scoring together for the UI
  components/             SignalBadge, EdgeBarChart
  pages/                  DraftBoard, PlayerDetail, ManualLines, Settings
```
