# VegasDraft

An NFL fantasy football tool that compares **analyst consensus** against
**Vegas odds**, in two modes:

- **Draft Board** — pre-season auction prep for a 12-team, $200-budget,
  half-PPR league: flags players worth bidding above or below the "market"
  price.
- **Weekly Props** — in-season: compares this week's live Vegas player-prop
  lines against the analyst panel's weekly numeric projections (same stat,
  same units) to surface an Over/Under lean.

### Draft Board's three views

- **Edge View** (default) — the analyst-vs-Vegas comparison, QB/RB/WR/TE only:
  - **Analyst $ Value** — consensus auction value (what the market/other
    bidders will likely pay)
  - **Vegas $ Value** — an auction value derived from Vegas signals instead
    of analyst opinion
  - **Edge $** — the difference. Positive means Vegas is more bullish than
    analysts (a buy signal); negative means Vegas is more bearish (let the
    room overpay, fade it)
  - **Suggested Max Bid** — consensus price, nudged by half of your edge, so
    you get a premium for conviction without chasing the full jump to the
    Vegas number
- **Tiers** — all 6 positions (QB/RB/WR/TE/DST/K), grouped into "Tier 1",
  "Tier 2", ... by a real gap in $ value (`computeTiers` in
  `src/lib/tiers.ts`), each showing the analyst $ value and, for QB/RB/WR/TE,
  the Vegas rank and edge $ plugged in alongside so you can see how Vegas
  rates players within the same analyst-defined tier. DST/K are
  **analyst-only** here — see below for why.
- **Vegas Rank** — QB/RB/WR/TE only, ranked purely by Vegas signal with zero
  analyst input, for when you want to see what Vegas thinks completely
  independent of consensus opinion.

### Why DST and K are analyst-only

Research this session found no reliable Vegas season-long signal for either
position: no season-long field-goal market exists anywhere, and season-long
DST sack/interception props aren't available through this app's Odds API
integration (weekly in-season DST props do exist at sportsbooks, but that's
a different, in-season-only signal — not wired up here). So DST/K get their
own 3-tier analyst fallback chain (`fetchDstKPlayers` in `src/lib/tiers.ts`,
same FantasyPros → FFC → sample pattern as the core pipeline) and appear
only in the Tiers view, never in Edge View or Vegas Rank — there's nothing
to compare them against.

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

### Real vs. modeled auction $ values

**Read this if the $ figures on the board look wrong.** None of the three
analyst tiers above publish real auction prices directly — they supply a
*rank*, which `src/lib/vbd.ts` then converts into a dollar figure using a
value-based-drafting (VBD) model: rank → projected points via a hardcoded
curve → value-over-replacement → proportional share of the $2,400 pool. That
$ number is this app's own estimate, not a published market price, even when
the rank underneath it is real.

To fix that, `src/lib/auctionValues.ts` fetches real, crowd-sourced auction
values from **[MyFantasyLeague's AAV export](https://api.myfantasyleague.com/)**
— dollar figures aggregated from actual completed money-league auctions on
MFL, free and keyless. For every player it can match by name, the real AAV
figure **replaces** the modeled estimate; unmatched players keep the model as
a clearly labeled fallback. Look for the small green **`real`** tag next to
a dollar figure (Draft Board, Player Detail) — that's a real MFL price;
untagged $ values are still this app's own model.

The **Settings** page and the draft board's status banner show a running
count — e.g. *"Real auction $: 118/150 players (MyFantasyLeague AAV)"* — so
you can verify at a glance how much of the board is real vs. modeled. This
is additive and never blocking: MFL being unreachable just means every
player stays on the model, exactly like before this feature existed.

> **The one real open risk with this integration, more than any other in
> this app:** it's unconfirmed whether `api.myfantasyleague.com` sends CORS
> headers permitting a browser-side `fetch()` at all (every other API this
> app calls does, as far as could be observed). If real auction $ values
> never show up (Settings always reads "unavailable"), **check your
> browser's console for a CORS error first** — that's a different failure
> mode than everything else in this app (which is either "unreachable" or
> "wrong shape") and would mean this needs a small server-side proxy, not a
> tweak to `auctionValues.ts`. The exact endpoint params (`PERIOD`, `FCOUNT`,
> `IS_PPR` mapping) and response shape (id-keyed vs. name-keyed rows) are
> also unverified guesses — same "add a candidate key" fix pattern as the
> FantasyPros integration if the shape turns out different.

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

## Weekly Props (in-season)

Once the season starts, the **Weekly Props** page compares this week's Vegas
player-prop lines against the analyst panel's numeric projections for the
same players and stats — not ranks this time, actual values (e.g. "78.4 rush
yards"), so the two sides are directly comparable in the same units. A pick
only shows a lean (`Lean OVER`/`Lean UNDER`) once the gap between them clears
a minimum size (`MIN_EDGE_ABSOLUTE`/`MIN_EDGE_PERCENT` in
`src/lib/weeklyEdge.ts`); otherwise it's marked a toss-up so noise doesn't
read as a signal.

**This needs a paid tier you may not have yet.** Research this session
confirmed:

- **DraftKings and Bet365 have no public developer API at all** — no signup,
  no key. Not usable here, and not worth building against unofficially
  (breaks without warning, ToS risk).
- **The Odds API** (the same provider already used for season futures) does
  carry real weekly NFL player props during the season (Sept–Feb) — but only
  on its **Business tier ($99/mo, 200k requests)**, which also adds
  **Pinnacle** as a sharp-line anchor (widely considered the most accurate
  book — highest limits, least public-money skew). The free/Professional
  tiers don't include player props at all.
- FantasyPros' weekly projections come from the same key/integration as the
  draft panel — no extra cost beyond what you already have for the Draft
  Board.

The page is built to **degrade cleanly, not nag**: without the Business
tier, it shows one clear banner explaining exactly what's missing and why,
and does nothing else — it doesn't affect the Draft Board or any other page.
The upgrade is entirely optional; the rest of the app works fully without it.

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

**DST/K use a separately-scoped budget.** `computeAuctionValues` assumes
`players` is the FULL rosterable universe for the league's cap — calling it
on a small subset (like just 64 DST/K candidates) would wrongly let that
subset absorb the *entire* $2,400 pool, since it never reaches the assumed
192-slot cutoff on its own. `computeDstKAuctionValues` in `src/lib/tiers.ts`
scopes both the $ pool and the rosterable count down to DST/K's actual share
of a roster (2 of 16 slots, $300 of the $2,400) before calling the same
underlying `computeAuctionValuesForPool` function — this is exactly the kind
of bug worth checking for if you ever compute values on a position subset
elsewhere.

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
fallback (or bundled sample data) automatically. The Odds API key works at
any tier for the Draft Board; the **Weekly Props** page additionally needs
the Business tier (see below) or it'll just show why it's inactive.

```bash
npm run build      # production build to dist/
npm run typecheck  # tsc --noEmit
npm run lint        # eslint
```

## League settings

Defaults to a 12-team, $200-budget, half-PPR auction with a standard
QB/RB/RB/WR/WR/TE/FLEX/DST/K (9 starters) + 7-bench roster -- 16 total
roster spots per team (`src/types.ts`, `DEFAULT_LEAGUE_SETTINGS`). Team
count, budget, and scoring format are editable from the **Settings** page.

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
- **The MyFantasyLeague real-$ overlay is unverified from this sandbox,
  same as everything above — with one extra risk unique to it: unconfirmed
  CORS support.** See the callout in "Real vs. modeled auction $ values." If
  Settings always reads "Real auction $: unavailable," check the browser
  console for a CORS error before assuming it's just an endpoint/shape
  mismatch — that would need a proxy, not an edit to `auctionValues.ts`.
- **The Odds API's NFL futures coverage varies by season stage.** Markets
  like "Most Receiving Yards" may not be posted yet in the early offseason;
  the app handles an empty result gracefully, but coverage will improve
  closer to kickoff.
- **Weekly Props requires The Odds API Business tier ($99/mo)** — see above.
  Without it, the Weekly Props page shows an explanatory banner and nothing
  else; it doesn't degrade to a lesser data source the way the Draft Board
  does, since there's no meaningful free equivalent for player-level lines.
- **FantasyPros' weekly-projections endpoint/shape is an unverified guess**,
  same caveat as the draft-rankings endpoint — if it falls back to
  "consensus" instead of "panel" (shown right on the Weekly Props page), the
  live response didn't carry a per-expert breakdown in a recognized shape;
  check `extractStatValues`/`STAT_FIELD_KEYS` in `src/lib/fantasyPros.ts`.
- **The weekly edge thresholds are a starting heuristic**, not a validated
  betting model — tune `MIN_EDGE_ABSOLUTE`/`MIN_EDGE_PERCENT` in
  `src/lib/weeklyEdge.ts` to taste.
- **The tier-break thresholds (`TIER_GAP_PERCENT`/`TIER_GAP_MIN_ABSOLUTE` in
  `src/lib/tiers.ts`) are also a starting heuristic** — a 15%-or-$2 gap
  triggers a new tier; adjust if your tiers feel too fine- or coarse-grained.
- **DST/K sample rosters and kicker team assignments are a rough,
  editable placeholder** — kickers change teams often; correct
  `src/data/samplePlayers.ts` freely.
- This tool is for decision support only — it is not gambling advice and
  isn't affiliated with any sportsbook. Betting real money carries real
  financial risk; bet within your means.

## Project structure

```
src/
  types.ts              Core data types + default league settings
  data/samplePlayers.ts Bundled fallback player roster (tier 3)
  lib/
    fantasyPros.ts        FantasyPros named-panel client -- rank blending (draft,
                            now 6 positions) + weekly numeric projections (Weekly Props)
    analystData.ts        3-tier analyst fallback chain (FantasyPros -> FFC -> sample),
                            QB/RB/WR/TE only
    tiers.ts               Tier gap-detection (all 6 positions) + DST/K's own
                             3-tier analyst-only fallback chain and scoped $ budget
    auctionValues.ts        Real auction $ overlay (MyFantasyLeague AAV) --
                              replaces modeled $ with real crowd data when matched
    oddsApi.ts             The Odds API client -- season futures + weekly player props
    weeklyEdge.ts            Matches Vegas weekly lines vs analyst weekly projections
    nameMatch.ts             Shared fuzzy name-matching (players + analysts)
    manualLines.ts            localStorage CRUD for manual sportsbook lines
    vbd.ts                     Value-based drafting $ engine
    scoring.ts                  Combines futures + manual lines into Vegas Score & $ edge
    apiKey.ts, leagueSettings.ts   Local persistence helpers
  hooks/
    useDraftData.ts        Ties draft data sources + scoring together for the UI
    useWeeklyProps.ts       Ties weekly props + projections + edges together
  components/             SignalBadge, AuctionValueSourceBadge, EdgeBarChart
  pages/                  DraftBoard, PlayerDetail, WeeklyProps, ManualLines, Settings
```
