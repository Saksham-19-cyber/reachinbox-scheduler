# ReachInbox — Full-stack Email Job Scheduler

A production-style email scheduler: an **Express + TypeScript API**, a **BullMQ worker** backed by **Redis**, **PostgreSQL** (Prisma) as the source of truth, **Elasticsearch** for search, **Ethereal** for SMTP, **Slack OAuth** alerts on rate-limit hits, and a **Next.js + Tailwind** dashboard with Google login.

No cron anywhere — every send is a BullMQ **delayed job**.

```
reachinbox-scheduler/
├── docker-compose.yml     # Postgres, Redis (AOF on), Elasticsearch
├── sample-leads.csv       # lead list for the Compose → Upload List demo
├── backend/               # Express API + BullMQ worker (two processes)
│   ├── prisma/schema.prisma
│   ├── scripts/loadTest.ts
│   └── src/
│       ├── server.ts            # API + Bull Board
│       ├── worker.ts            # BullMQ worker process
│       ├── config/env.ts        # zod-validated config (all limits live here)
│       ├── queues/emailQueue.ts
│       ├── workers/processEmail.ts   # rate limit → claim → send → record
│       ├── services/            # scheduler, rateLimiter, senders, search, slack
│       ├── routes/              # auth, emails, slack
│       └── middleware/
└── frontend/              # Next.js 14 (App Router) + Tailwind + NextAuth
    └── src/
        ├── app/                 # login, (app)/scheduled, (app)/sent, (app)/email/[id], compose
        ├── components/ui/       # Button, Input, IconButton, Popover, Avatar, EmptyState, Spinner
        ├── components/emails/   # EmailList (shared by both tabs), EmailRow, StatusPill
        ├── components/compose/  # RecipientsField, RichTextEditor, SendLaterPopover
        ├── components/layout/   # Sidebar, UserMenu, SlackConnect
        ├── hooks/useApi.ts      # SWR + auth token
        └── lib/                 # api client, types, formatting, lead parsing
```

---

## 1. Run it locally

**Prerequisites:** Node 18+ (20/22 recommended), Docker.

### 1.1 Infra

```bash
docker compose up -d        # postgres :5432, redis :6379, elasticsearch :9200
```

### 1.2 Backend

```bash
cd backend
cp .env.example .env        # fill in GOOGLE_CLIENT_ID, JWT_SECRET, SLACK_* (see §2)
npm install
npx prisma migrate dev --name init
npm run dev                 # starts BOTH the API (:4000) and the worker
```

`npm run dev` runs two processes via `concurrently`. To run them separately (e.g. for the restart demo or to scale workers):

```bash
npm run dev:api
npm run dev:worker          # run this in 2+ terminals to see multi-worker safety
```

Production: `npm run build && npm start`.

- API: `http://localhost:4000`
- **Live BullMQ dashboard (Bull Board):** `http://localhost:4000/admin/queues` (basic auth `BULL_BOARD_USER` / `BULL_BOARD_PASS`, default `admin/admin`)

### 1.3 Frontend

```bash
cd frontend
cp .env.example .env.local  # GOOGLE_CLIENT_ID / SECRET, NEXTAUTH_SECRET
npm install
npm run dev                 # http://localhost:3000
```

---

## 2. Credentials & env setup

### Ethereal Email
Nothing to do by default. On first boot the API calls `nodemailer.createTestAccount()` `ETHEREAL_SENDER_COUNT` times (default 2), stores the accounts in the `Sender` table, and logs each login. Open **https://ethereal.email** → *Login* with those credentials to see captured messages. Every sent email also stores a direct Ethereal preview link, shown on the email's detail page.

To use fixed accounts instead, create them at https://ethereal.email/create and set:
```
ETHEREAL_SENDERS=[{"name":"Oliver Brown","user":"x@ethereal.email","pass":"..."},{"name":"Amanda Clark","user":"y@ethereal.email","pass":"..."}]
```

### Google OAuth
1. Google Cloud Console → APIs & Services → Credentials → *Create OAuth client ID* → **Web application**.
2. Authorized JavaScript origin: `http://localhost:3000`
3. Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
4. Put the client ID in **both** `backend/.env` (`GOOGLE_CLIENT_ID`) and `frontend/.env.local`; the secret only in the frontend.

### Slack app (rate-limit alerts)
1. https://api.slack.com/apps → *Create New App* → From scratch.
2. **OAuth & Permissions** → Redirect URL: `http://localhost:4000/api/slack/callback`; Bot scope: `incoming-webhook`.
3. *Basic Information* → copy **Client ID** and **Client Secret** into `backend/.env` (`SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`).
4. In the dashboard sidebar click **Connect Slack**, pick a channel, approve. A confirmation message lands in that channel immediately.

> Slack requires HTTPS redirect URLs for distributed apps, but `http://localhost` is accepted while developing. If yours complains, expose the backend with `ngrok http 4000` and set `BACKEND_URL` to the ngrok URL.

### All backend env vars

| Variable | Default | Purpose |
|---|---|---|
| `WORKER_CONCURRENCY` | `5` | BullMQ worker concurrency per process |
| `MIN_DELAY_BETWEEN_EMAILS_MS` | `2000` | Minimum gap between **any** two sends, across all workers |
| `MAX_EMAILS_PER_HOUR_PER_SENDER` | `200` | Hourly cap per sender account |
| `MAX_CAMPAIGN_HOURLY_LIMIT` | `1000` | Ceiling for the per-campaign "Hourly limit" set in Compose |
| `MAX_RECIPIENTS_PER_REQUEST` | `5000` | Recipients accepted per schedule call |
| `ETHEREAL_SENDER_COUNT` / `ETHEREAL_SENDERS` | `2` / – | Sender accounts (see above) |
| `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `SLACK_*`, `DATABASE_URL`, `REDIS_URL`, `ELASTICSEARCH_URL` | | wiring |

---

## 3. Architecture

```
 Next.js dashboard ──(Bearer JWT)──► Express API ──► Postgres (campaigns, email rows = source of truth)
        │                               │      └───► Elasticsearch (search index)
   NextAuth Google                      └──► BullMQ queue "email-send" (Redis, delayed jobs, AOF)
        │                                              │
   id_token ─► /api/auth/google                        ▼
   (verified with Google)                    BullMQ Worker(s) × N  ──► Ethereal SMTP (per-sender pool)
                                                   │    └──► Redis rate-limit counters (Lua)
                                                   └──► Slack incoming webhook (per user, from DB)
```

### 3.1 How scheduling works
1. `POST /api/campaigns` validates input (zod) and de-duplicates recipients.
2. One `Campaign` row + one `EmailJob` row per recipient is written to Postgres. Email *i* gets `scheduledAt = startTime + i × delayBetweenEmails` — this is the per-campaign spacing set in Compose.
3. Rows are bulk-indexed into Elasticsearch, then each row gets a **BullMQ delayed job** with `jobId = EmailJob.id` and `delay = scheduledAt − now` (`addBulk`, 500 per call).
4. The worker picks the job up when its delay elapses and runs `processEmail`:
   **status check → hourly-limit reservation → atomic claim → SMTP send → mark SENT**.

### 3.2 Persistence across restarts (no lost or repeated emails)
- **Redis runs with AOF** (`appendonly yes`, `noeviction`), so delayed jobs survive Redis restarts as well as API/worker restarts. When the worker comes back, BullMQ fires everything whose time has arrived and keeps waiting for the rest — nothing restarts from scratch.
- **Startup reconciliation:** on boot the worker re-adds every row still `SCHEDULED`/`RATE_LIMITED` in Postgres. Because `jobId === row id`, BullMQ ignores ones already queued, so this only fills gaps (e.g. Redis was wiped, or the API died between DB insert and enqueue).
- **Graceful shutdown:** `SIGINT/SIGTERM` → `worker.close()` lets in-flight sends finish; delayed jobs stay in Redis.

### 3.3 Idempotency — each email is sent at most once
1. **Deterministic job IDs** (`jobId = EmailJob.id`) — scheduling or recovering the same email twice can't create two jobs.
2. **Status guard** — a job for a row already `SENT`/`FAILED` exits immediately.
3. **Atomic claim** — `UPDATE … SET status='SENDING' WHERE id=? AND status IN ('SCHEDULED','RATE_LIMITED')`. Only one worker can win; any other gets `count = 0` and skips.
4. **Crash safety** — if a worker dies mid-send the row is left `SENDING`; when BullMQ re-delivers the stalled job it is marked `FAILED` ("delivery uncertain") instead of re-sent. This deliberately prefers *at-most-once* over a possible duplicate. Normal SMTP errors reset the row to `SCHEDULED` before rethrowing, so those *are* retried (3 attempts, exponential backoff).
5. Each message carries a deterministic `Message-ID: <emailJobId@reachinbox.scheduler>`.

### 3.4 Concurrency
`new Worker(queue, processEmail, { concurrency: WORKER_CONCURRENCY })`. Every piece of shared state lives in Postgres or Redis (atomic claim, Lua counters), so it's safe to raise concurrency **and** run several worker processes/machines at once.

### 3.5 Minimum delay between emails
Two layers:
- **Global throttle:** BullMQ's built-in **limiter** `{ max: 1, duration: MIN_DELAY_BETWEEN_EMAILS_MS }`. The limiter is stored in Redis, so it applies across all workers and instances. **Default: at least 2 seconds between any two sends.**
- **Per-campaign spacing:** the "Delay between 2 emails" value from Compose staggers `scheduledAt` (see 3.1).

### 3.6 Hourly rate limiting
Enforced **both per sender** (`MAX_EMAILS_PER_HOUR_PER_SENDER`, env) **and per campaign** (the "Hourly limit" from Compose), using Redis counters keyed by hour window:

```
rl:sender:{senderId}:{hourWindow}       hourWindow = floor(now / 1h)
rl:campaign:{campaignId}:{hourWindow}
```

A single **Lua script** checks both counters and increments them only if both are under their limits. Because it runs atomically inside Redis, parallel workers on any number of machines can never overshoot. Keys expire 2 h after creation.

**When a limit is hit**, the job is **not dropped or failed**:
1. It takes a ticket from `rl:overflow:{scope}:{nextWindow}` (`INCR`).
2. It is moved with `job.moveToDelayed(nextWindowStart + ticket × minDelay)` — the **same job**, re-delayed into the next hour window. Jobs hit the limit in their original schedule order, so tickets keep that order.
3. The row becomes `RATE_LIMITED` with its new `scheduledAt` (visible in the Scheduled tab with an amber pill).
4. A **Slack alert** is sent to the campaign owner (once per sender per hour, via `SET NX`).

If the next window is also full, the same logic pushes the job forward again.

### 3.7 Behaviour under load (1000+ emails at the same moment)
- Scheduling: rows are inserted with `createManyAndReturn` in chunks of 1000, indexed with ES `bulk`, and enqueued with `addBulk` — one request schedules thousands of emails in seconds.
- Sending: the global limiter drains the queue at most 1 email / `MIN_DELAY`. With the defaults, ~1800 emails/hour max throughput, further capped by 200/sender/hour.
- With a per-hour limit of *L*: the first *L* go out this hour, the rest roll into following windows in order, one Slack alert fires. Nothing is lost; the dashboard shows exactly when each one will go.
- Try it: `npm run load-test -- you@gmail.com 1000 20` (after logging in once) schedules 1000 emails at once with a 20/hour campaign limit.

### 3.8 Slack OAuth flow
`Connect Slack` → `POST /api/slack/install-url` returns the Slack authorize URL with a **signed, 10-minute `state` JWT** carrying the user id → user approves → Slack redirects to `/api/slack/callback` → backend exchanges the code (`oauth.v2.access`), stores the **incoming-webhook URL per user**, posts a confirmation, and redirects to the dashboard.
- The integration is read from Postgres on **every** alert (no caching), so connecting, disconnecting or reconnecting takes effect immediately without a redeploy.
- Not connected → alerts are a no-op. Webhook revoked on Slack's side → logged warning, the send itself is unaffected.
- The sidebar card also has **Test** and **Disconnect** buttons.

### 3.9 Search (Elasticsearch)
Every email row is indexed on creation and updated on each status change. The search bar on both tabs queries `GET /api/emails?type=…&q=…`, which runs a fuzzy `bool_prefix` `multi_match` on recipient (×3), subject (×2), body and sender email, filtered by user and tab. Indexing is best-effort: if ES is down, scheduling and sending still work and search falls back to SQL `ILIKE`.

### 3.10 Auth
NextAuth handles the real Google OAuth flow. In the `signIn` callback the frontend sends Google's **ID token** to `POST /api/auth/google`; the backend verifies its signature and audience with `google-auth-library`, upserts the user and returns its own 7-day JWT, which the frontend sends as `Authorization: Bearer …`. All routes except login are protected by NextAuth middleware.

---

## 4. API reference

| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/google` | `{ idToken }` → `{ token, user }` |
| GET | `/api/auth/me` | Current user |
| GET | `/api/senders` | Sender accounts, usage this hour, configured limits |
| POST | `/api/campaigns` | Schedule: `{ senderId, subject, body, recipients[], startTime, delayBetweenEmailsSec, hourlyLimit }` |
| GET | `/api/emails?type=scheduled\|sent&page&pageSize&q` | List / search (ES) |
| GET | `/api/emails/counts` | `{ scheduled, sent }` |
| GET | `/api/emails/:id` | Email detail (incl. Ethereal preview URL) |
| POST | `/api/slack/install-url` | Slack OAuth authorize URL |
| GET | `/api/slack/callback` | Slack OAuth redirect target |
| GET | `/api/slack/status` · POST `/api/slack/test` · DELETE `/api/slack` | Status / test / disconnect |
| GET | `/admin/queues` | Bull Board |
| GET | `/health` | DB + Redis health |

---

## 5. Features implemented

**Backend**
- Scheduler: BullMQ delayed jobs, one per email, `jobId = row id`; no cron libraries or OS cron.
- Persistence: Postgres source of truth, Redis AOF, startup reconciliation, graceful shutdown.
- Idempotency: deterministic job ids, status guard, atomic DB claim, at-most-once on crash.
- Concurrency: configurable `WORKER_CONCURRENCY`; safe with multiple worker processes.
- Delay: global Redis-backed BullMQ limiter (default 2 s) + per-campaign spacing.
- Rate limiting: per-sender (env) + per-campaign (UI) hourly limits via atomic Redis Lua counters; overflow rescheduled into the next hour in order.
- Multiple Ethereal senders with pooled SMTP transports.
- Elasticsearch indexing + fuzzy search with SQL fallback.
- Live Bull Board dashboard.
- Slack OAuth + live alert on limit hit, test, disconnect/reconnect.
- zod validation, consistent error responses, load-test script.

**Frontend**
- Real Google login (NextAuth), header user card with name, email, avatar, logout.
- Dashboard per the Figma: sidebar (ONB, user card, Compose, Scheduled/Sent with live counts), search bar, refresh.
- Scheduled & Sent tabs share one `EmailList` component: email, subject, time, status pill; skeleton loading, empty states, error state with retry, pagination, 5 s live refresh.
- Compose page: sender picker with hourly usage, recipients as chips with **CSV/TXT upload** and detected count, subject, delay between emails, hourly limit, rich-text body, **Send Later** popover with date-time picker and presets.
- Email detail page with sandboxed HTML body and Ethereal preview link.
- Connect Slack card; toasts for success/errors throughout.
- Typed API responses and props everywhere; reusable UI primitives.

---

## 6. Demo script (≤ 5 min)
1. `docker compose up -d`, `npm run dev` in both folders. Log in with Google.
2. **Connect Slack** → confirmation message appears in the channel.
3. Compose → upload `sample-leads.csv` (6 detected) → delay 5 s, hourly limit 3 → Send Later → *Now* → Done. Watch Scheduled drain into Sent; open one → *View on Ethereal*.
4. **Restart:** schedule a few emails 2 minutes out. `Ctrl+C` the backend. Wait past the scheduled time. Start again → they send immediately on boot, each exactly once (check Bull Board + Sent tab).
5. **Rate limit:** with hourly limit 3, the 4th+ emails turn amber "Rate limited · next hour" and the Slack alert arrives live.
6. Optional: `npm run load-test -- you@gmail.com 1000 20`, then show Bull Board and the Scheduled tab.

---

## 7. Assumptions & trade-offs
- **At-most-once on crash:** a worker dying mid-SMTP call marks that email `FAILED` instead of risking a duplicate. A provider supporting idempotency keys would allow exactly-once.
- **Rate-limit slot counted on attempt:** a send that later fails SMTP still used its slot for that hour (conservative toward the provider).
- **Hour windows are fixed UTC clock hours**, not a sliding 60-minute window: simpler, atomic, and predictable "resumes at" times; it can allow up to 2× the limit across a window boundary.
- **Global min delay** serializes sends across all senders (simple and clearly provider-safe). A per-sender throttle would be the next step for higher throughput.
- **Senders are shared** across users (Ethereal test accounts); per-user limits are covered by the per-campaign hourly limit.
- **Email/password fields on the login screen** are shown to match the design but only Google OAuth is enabled.
- **Attachments** shown in the Figma are not implemented (not in the written requirements).
- Elasticsearch is best-effort; Postgres is authoritative.
