# Technical documentation

Live: https://first-bite-queue.onrender.com · Code: https://github.com/giljongone/first-bite-queue · Video: https://youtu.be/1oWPqT2ORUY

## Architecture

```
Browser (React PWA, service worker for Web Push)
   │  HTTPS, JSON
   ▼
Render Web Service  ──────────────►  Render Postgres
  Hono API + static app                (votes unique per user+dish,
  /healthz, rate limits                 job_runs, demand snapshots)
   │  render.workflows.startTask(...)        ▲
   ▼                                         │
Render Workflows (first-bite-workflows) ─────┘
  tally-week · cluster-suggestions · render-verdict-card · bite-along-reveal
  push-fanout · brand-request-pipeline · demand-snapshot
   ▲
Render Cron Job (first-bite-cron, 4×/day) starts the periodic tasks
```

| Layer | Technology | Why |
|---|---|---|
| Web app | React 18 + Vite, installable PWA | One codebase for phones and desktop; Web Push without an app store |
| API | Hono on Node 22 | Small, fast, typed; the same service also serves the static app |
| Database | Render Postgres (`pg`); PGlite locally and in tests | Real SQL constraints (one vote per user per dish), the same SQL in tests as in production |
| Background work | Render Workflows (`@renderinc/sdk`) | Each run gets its own instance, with retries on the tasks that notify people or move money |
| Schedule | Render Cron Job | Workflows has no built-in schedule yet |
| Infra as code | `render.yaml` Blueprint | One click creates web, Workflows, cron and Postgres |

## How Render Workflows is used
The web app never blocks a user on slow work. When something happens, it starts a Workflows run and records it in `job_runs`:

| Task | Started by | What it does | Retries |
|---|---|---|---|
| `push-fanout` | Pick, verdict published | In-app inbox + Web Push to suggesters, voters and Bite Along fans; removes expired push subscriptions | 3 |
| `bite-along-reveal` | Verdict published, every rating after it, cron | Unlocks blind ratings, computes fan average / cry-level distribution / top lines, awards Same Tongue / Hot Take / Called it, regenerates the share card | – |
| `render-verdict-card` | Via the reveal | 1080×1920 share image (SVG) with the Soo vs fans comparison | – |
| `brand-request-pipeline` | Brand request, accept, decline | Notifies the creator or brand; refunds the $49 fee on decline | 2 |
| `cluster-suggestions` | Every suggestion, cron | Merge counts and a review list of near-duplicate dishes | – |
| `tally-week` | Cron after Sunday 11:59 pm ET | Freezes the final ranking and opens the next week | 2 |
| `demand-snapshot` | Cron, daily | Requests per category for the brand demand board | – |

Each task runs on the `starter` size. If Workflows is unreachable, the API falls back to running the same function inline, so a Workflows outage never blocks a fan. The creator dashboard lists recent runs and where they ran (`render` started → `render-worker` succeeded).

## Data model
`users`, `weeks`, `clusters` (a dish, with merged duplicates), `suggestions`, `votes` (primary key user + suggestion), `episodes`, `verdict_cards`, `bite_ratings` (unique episode + user, phase blind / after_video), `badges`, `brand_requests`, `payments` (provider-agnostic, test mode in the demo), `push_subscriptions`, `notifications`, `job_runs`, `demand_snapshots`, `settings` (VAPID keys are generated on first boot and stored here, so no secret is copied around).

## Operations (DevOps)
**Scaling.** The API is stateless apart from the in-memory rate limiter, so it can run on several instances. Ranking reads are a single grouped query with indexes on `(week_id, status)` and `(week_id, suggestion_id)`. The free demo runs one instance; production would turn on Render autoscaling (Pro workspace) and move the rate-limit counters to Render Key Value (the key format is already Redis-style). Heavy work runs in Workflows, which scale per run.

**CI/CD.** `render.yaml` builds with `npm ci && npm test && npm run build`: 24 tests (domain rules, full service flow on an in-memory Postgres, HTTP auth/role checks, rate limiting, weekly deadline, ops safety) must pass or the deploy stops and the previous version keeps serving. Render exposes the service's environment during the build, so the test config blanks `DATABASE_URL` and `RENDER_API_KEY`: tests never touch the live database or start real Workflows runs. We learned this the hard way when one build's tests started real runs for a few seconds; a one-time repair (`src/db/repairs.ts`) removed what they left behind. Infrastructure changes go through the Blueprint, and each sync shows the diff before it is approved.

**Monitoring.** Render health check on `/healthz` (database round-trip time and Workflows mode). Render logs and metrics for the web service; Workflows runs are visible in the Render dashboard and in the creator console via `job_runs`, including failures with their error.

**Resilience.**
- Abuse guard: per user (or IP) limits on votes (30/min), suggestions (10/min), Bite Along ratings (10/min) and logins (20/min), returning 429 with `Retry-After`.
- Data integrity: one vote per user per dish and one Bite Along rating per user per episode are enforced by database constraints, not just the UI. Weekly caps (10 votes, 3 suggestions or 10 for members) are checked on the server.
- Retries on Workflows tasks that talk to people or money; inline fallback if Workflows is down.
- Rollback: Render keeps previous deploys; one click rolls back.

**Load test.** `scripts/loadtest.mjs` hits the live demo with 20 concurrent readers (ranking 70%, episodes 20%, health 10%) plus a signed-in fan voting in a loop. Results on the free instance (0.1 CPU) are in the README.

**Maintenance.** Dependencies are pinned in `package-lock.json`; update monthly and let the test gate catch regressions. Production would use a paid Postgres plan for daily backups and point-in-time recovery (the free demo database has none and expires after 30 days).

## Security and privacy
- The demo signs in with a role picker; production uses email magic links or Google sign-in.
- The brand demand board shows aggregates only; no fan identities leave the creator console.
- Payments sit behind a `PaymentProvider` interface; the demo provider is test mode and never moves money.
- The creator is represented by an original mascot painted with Google Gemini; no photo, voice or likeness is used without consent. All brands in the demo are fictional.

## Run locally
```bash
npm install
npm run build
npm start        # http://localhost:5301, seeds demo data on first run (embedded Postgres in .data/)
npm test
node scripts/loadtest.mjs http://localhost:5301 30 20
```
