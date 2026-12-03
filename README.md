# First Bite Queue

**Hack the Audience 2026 · Creator: LOVE SOO · Render track**

LOVE SOO’s signature format is “14 years vegan, first time eating ___”. Fans already tell her what to try next — in the comments, where requests get buried and repeated (our study of 7 recent videos: 916 comments, 29 specific menu requests, the same dishes returning across 5 videos). First Bite Queue turns that into a product:

1. **Fans suggest and vote.** Duplicate requests (“birria tacos”, “Birria tacos from LA”) merge automatically so votes add up. Free fans get 3 suggestions and 10 votes a week.
2. **Soo picks from the top five every Monday.** Everyone who asked or voted is notified (in-app inbox + Web Push).
3. **Bite Along.** Fans who can get the same food rate it *blind* before Soo’s video is out. When Soo publishes her verdict card, the comparison unlocks: “Soo ★4.5 · Fans ★3.6 (34 bites)”, cry-level distribution, top fan lines, and fun badges (Same Tongue / Hot Take / Called it). “Can’t get it here” becomes a supply signal for brands.
4. **Brands see real demand** (category requests, month-over-month change, fan ratings, “can’t get it” counts — aggregates only) and request a First Bite slot with a $49 fee, refunded if Soo declines. Accepted slots carry a **Sponsored / #ad** label automatically.
5. **Soo Club** ($4.99/month) adds early previews, a monthly live Q&A and more suggestions. Paying never adds weight to a vote.

## Try it

Demo video (2:22): **https://youtu.be/1oWPqT2ORUY**

Pitch deck (PDF, 14 slides): **[docs/pitch-deck.pdf](docs/pitch-deck.pdf)**

Live demo: **https://first-bite-queue.onrender.com** (free Render instance — the first load after a quiet spell can take ~30 seconds). Pick a demo account (fan, Club member, creator console, brand) — sign-in is a role picker for judging; the product plan uses email magic links or Google.

Suggested walkthrough: suggest “pho” as a fan (watch the merge prompt) and then “birria taco” (Soo is already trying it, so the app sends you to its Bite Along instead) → open the Birria Tacos Bite Along and rate it blind → switch to **Soo & team** → *To film* → publish the verdict card → see the Soo vs fans comparison → *Brand inbox* → accept/decline → *Dashboard* shows revenue and Workflows runs.

**Reviewing notes.** Everyone who reviews shares one demo. After someone publishes the Birria card, open **Soo & team → Dashboard → Reset demo data** to bring back the blind Bite Along (it also removes anything added during review, including new accounts). The Soo vs fans comparison needs 10 ratings, so Birria has it (30+ sample ratings) but a dish you pick fresh in the console has none until fans rate it. A dish Soo has picked and not yet reviewed leaves the vote queue (“filming now”). The brand demand board is sample data and says so; the comment study above it is the real data.

## Render architecture

| Piece | Render service | What it does |
|---|---|---|
| Web app + API | Web Service (`first-bite-queue`) | Hono API + React PWA, health check at `/healthz` |
| Database | Render Postgres (`first-bite-db`) | votes are unique per user and dish (DB constraint) |
| Background jobs | **Render Workflows** (`first-bite-workflows`) | `tally-week`, `cluster-suggestions`, `render-verdict-card`, `bite-along-reveal`, `push-fanout`, `brand-request-pipeline`, `demand-snapshot` — each run gets its own instance, with retries on the ones that talk to people or money |
| Schedule | Cron Job (`first-bite-cron`, 4 times a day) | Workflows has no built-in schedule yet, so the cron starts the periodic tasks |

The web app starts Workflows runs with the Render SDK (`render.workflows.startTask("first-bite-workflows/<task>", args)`). Without `RENDER_API_KEY` (local dev, tests) the same job functions run inline, and every run is logged in `job_runs` so the creator dashboard shows where it ran.

Everything is in [`render.yaml`](render.yaml): Dashboard → **New → Blueprint** → this repo, then paste a Render API key into `RENDER_API_KEY` when asked.

`DEMO_ROLLING_WEEK=true` keeps the demo queue alive for judges: when voting closes, `tally-week` records the final ranking and rolls the deadline forward instead of starting an empty week.

## Load test (live demo, free Render instance)

`node scripts/loadtest.mjs https://first-bite-queue.onrender.com 30 20` — 20 concurrent readers for 30 s plus a signed-in fan voting in a loop:
1598 requests, 52.2 req/s, p50 343 ms, p95 738 ms, p99 1561 ms, 0 errors (all HTTP 200), measured 2026-11-30 from Seoul against Oregon on the 0.1-CPU free plan. See [docs/TECHNICAL.md](docs/TECHNICAL.md) for the scaling plan.

## More docs

- [docs/TECHNICAL.md](docs/TECHNICAL.md): architecture, Render Workflows tasks, DevOps (CI gate, monitoring, rate limits, rollback)
- [docs/BUSINESS.md](docs/BUSINESS.md): revenue streams, trust rules, unit economics
- [docs/AUDIENCE.md](docs/AUDIENCE.md): LOVE SOO audience research and the comment study
- [docs/pitch-deck.pdf](docs/pitch-deck.pdf): pitch deck (core value, market, features, business model, Render)

## Run locally

**You need:** Node.js 20 or newer (tested on 22), npm and git. Nothing else: without `DATABASE_URL` the app runs on an embedded Postgres (PGlite) stored in `.data/`, and background jobs run inline instead of on Render Workflows.

```bash
git clone https://github.com/giljongone/first-bite-queue.git
cd first-bite-queue
npm install
npm run build      # type-checks and builds the web app into dist/
npm start          # http://localhost:5301, seeds demo data on the first run
```

Then open http://localhost:5301 and choose **Sign in** → a demo account:
- **Maya (fan)** or **Leo (fan)**: vote, suggest a dish, Bite Along on this week’s pick
- **Ana (Soo Club member)**: 10 suggestions a week
- **Soo & team (creator console)**: top 10, pick a dish, publish a verdict card, brand inbox, dashboard
- **Casa Taco Demo (brand)**: demand board, request a First Bite slot (test-mode $49 fee)

Other commands:

```bash
npm test                      # 24 tests: domain rules, full service flow, HTTP checks, rate limits
PORT=8080 npm start           # another port
rm -rf .data && npm start     # start over with fresh demo data
node scripts/loadtest.mjs http://localhost:5301 30 20   # 20 readers for 30 s plus a voting fan
```

| Environment variable | Default | What it does |
|---|---|---|
| `PORT` | `5301` | HTTP port |
| `DATABASE_URL` | unset (PGlite in `.data/`) | Postgres connection string; Render sets it from the Blueprint |
| `PGLITE_DIR` | `.data/pglite` | Where the embedded database lives when `DATABASE_URL` is unset |
| `RENDER_API_KEY` + `WORKFLOW_SLUG` | unset (jobs run inline) | Start background jobs on Render Workflows instead of inline |
| `DEMO_ROLLING_WEEK` | unset | `true` keeps the same queue after the weekly deadline (used on the live demo) |

**Deploy your own copy on Render:** [render.com/deploy?repo=https://github.com/giljongone/first-bite-queue](https://render.com/deploy?repo=https://github.com/giljongone/first-bite-queue) reads `render.yaml` and creates the web service, Postgres, the Workflows service and the cron job. Paste a Render API key into `RENDER_API_KEY` when asked. The web service and Postgres can be free; the cron job and Workflows runs are paid.

## Honest scope notes

- Payments are **test mode** behind a `PaymentProvider` interface (Extriver PG or Stripe can replace it).
- Sign-in is a demo role picker.
- Soo is an original rice-bowl mascot; no photo, voice or likeness of the creator is used. The mascot, dish stickers, badges and icons were painted with Google Gemini (prompts and the cutting script are in `tools/art/`); layout, charts and the share card are code. All brands are fictional (“… Demo”).
- Autoscaling needs a Render Pro workspace, so the free demo runs one web instance (load test above).
- The Android widget from the PRD is not built; `GET /api/widget/state` (under 1 KB) is the data it would read.

## License

MIT
