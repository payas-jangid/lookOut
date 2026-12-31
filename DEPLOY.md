# Deployment Guide — lookOut

This guide covers deploying **lookOut** to production on **Neon PostgreSQL + Upstash Redis + Render (Docker) + Vercel**, as well as self-hosting the full stack via **Docker Compose**.

---

## Production Topology

```text
  Browser
     │
     ▼
  [ Vercel ] (apps/web static React SPA, VITE_API_URL -> Render)
     │  HTTPS REST + WSS WebSockets
     ▼
  [ Render ] (apps/server/Dockerfile: Express + ws + BullMQ worker)
     ├──▶ [ Neon PostgreSQL ] (DATABASE_URL, Prisma migrations)
     └──▶ [ Upstash Redis ]   (REDIS_URL rediss://, BullMQ + Pub/Sub + Cache + Rate Limit)
```

---

## 1. Provision Neon PostgreSQL

1. Create a database project in [Neon](https://neon.tech/) (e.g., `lookout`).
2. Copy the PostgreSQL connection string (`?sslmode=require`):
   ```text
   postgresql://<user>:<password>@<endpoint>.neon.tech/<db>?sslmode=require
   ```
3. You do not need to run migrations manually—when `STORAGE_MODE=prisma` and `RUN_MIGRATIONS=true`, [`docker-entrypoint.sh`](./apps/server/docker-entrypoint.sh) automatically runs `prisma migrate deploy` before starting the API server.

---

## 2. Provision Upstash Redis

1. Create a Redis database in [Upstash](https://upstash.com/) in the same region as your Render service.
2. Copy the TLS Redis URL (`rediss://...`):
   ```text
   rediss://default:<password>@<host>.upstash.io:6379
   ```
3. **Notes for managed / free-tier Redis:**
   - Set `POLL_TICK_MS=300000` (5 minutes) on free tiers so background scheduler ticks stay well inside monthly Redis command limits.
   - Because BullMQ stores job queues in Redis, avoid aggressive `allkeys-*` eviction policies when provisioning dedicated/paid Redis instances (`noeviction` is recommended for BullMQ).
   - **Alternative ($0 without command caps):** Render's **Key Value (Free plan)** (`25 MB`, internal `redis://...` URL, ephemeral) also works cleanly since all persistent state lives in Neon PostgreSQL.

---

## 3. Deploy Backend (`apps/server`) on Render

You can either import [`render.yaml`](./render.yaml) as a **Render Blueprint** or configure a **Docker Web Service** manually:

- **Runtime:** `Docker`
- **Dockerfile Path:** `./apps/server/Dockerfile`
- **Docker Build Context:** `.` (repository root)
- **Health Check Path:** `/health`

### Required Backend Environment Variables

| Variable                  | Value / Example                         | Notes                                                                              |
| :------------------------ | :-------------------------------------- | :--------------------------------------------------------------------------------- |
| `NODE_ENV`                | `production`                            | Rejects dev fallback `JWT_SECRET` at boot                                          |
| `LOG_LEVEL`               | `info`                                  | Structured JSON logs via Pino                                                      |
| `STORAGE_MODE`            | `prisma`                                | Use `prisma` for Postgres/Redis (`memory` for ephemeral zero-DB demo)              |
| `RUN_MIGRATIONS`          | `true`                                  | Runs `prisma migrate deploy` cleanly on container start                            |
| `FEED_MODE`               | `live`                                  | Uses `RssAtomFeedAdapter` + `HackerNewsFeedAdapter` (`mock` for offline test data) |
| `POLL_TICK_MS`            | `300000`                                | Scheduler tick interval in ms (300000 recommended on free Upstash tier)            |
| `JWT_SECRET`              | `<32+ char random string>`              | Auto-generated via `render.yaml` (`openssl rand -hex 32`)                          |
| `DATABASE_URL`            | Neon `postgresql://...?sslmode=require` | Omit only if `STORAGE_MODE=memory`                                                 |
| `REDIS_URL`               | Upstash `rediss://default:...@...:6379` | Omit only if `STORAGE_MODE=memory`                                                 |
| `CORS_ORIGIN`             | `https://<your-app>.vercel.app`         | Comma-separated allowed browser origins (no trailing `/`)                          |
| `RATE_LIMIT_WINDOW_SEC`   | `60`                                    | Sliding-window duration (seconds)                                                  |
| `RATE_LIMIT_MAX_REQUESTS` | `120`                                   | Per-user/IP API budget per window                                                  |
| `RATE_LIMIT_INGEST_MAX`   | `30`                                    | Per-user/IP source-poll & ingest budget per window                                 |

> **Zero-Infra Ephemeral Option:** If you want to spin up a preview without Neon/Upstash first, set `STORAGE_MODE=memory`, `RUN_MIGRATIONS=false`, and `FEED_MODE=live` (data resets on container restart).

---

## 4. Deploy Frontend (`apps/web`) on Vercel

1. Import the GitHub repository in [Vercel](https://vercel.com/).
2. Configure Project Settings:
   - **Root Directory:** `apps/web`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - [`apps/web/vercel.json`](./apps/web/vercel.json) provides SPA client-side route rewrites.
3. Add Vercel Environment Variable:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com` (no trailing slash; WebSocket client automatically maps `https://` -> `wss://<host>/ws`, or set `VITE_WS_URL` explicitly).
4. Deploy Vercel, copy your live `https://<your-app>.vercel.app` URL, set `CORS_ORIGIN` on Render to that exact origin, and redeploy/save the Render service.

---

## 5. Post-Deploy Smoke Verification

Verify the deployed backend & frontend end to end:

1. **Liveness & Readiness:**
   ```bash
   curl -fsS https://<your-render-service>.onrender.com/health
   curl -fsS https://<your-render-service>.onrender.com/ready
   ```
   Confirm `/ready` returns HTTP `200` with `"postgres": { "status": "up" }` and `"redis": { "status": "up" }`.
2. **OpenAPI & Metrics:** Open `https://<your-render-service>.onrender.com/docs` and `/metrics/json`.
3. **Live Browser Check:** Open your Vercel URL:
   - Click **Try Instant Guest Demo** -> **Load Starter Preset** -> confirm Watchlist tabs, clustered stories, and **WS Live** badge in the top bar.
   - Click **Manage -> Poll** on a source and confirm live cluster/alert updates arrive with `0` console errors or failed requests.

---

## 6. Keep-Alive Polling on Render Free (24/7 Alerts)

Render's free web service spins down after ~15 minutes of inactivity, which pauses the in-process `PollScheduler` (and therefore automated feed polling and Discord/Telegram webhook alerts).

To keep background polling running 24/7 at **$0**:

1. Create a free HTTP monitor on [cron-job.org](https://cron-job.org/) (or UptimeRobot).
2. Configure it to send `GET https://<your-render-service>.onrender.com/health` every **10–14 minutes**.
   - `/health` is lightweight and does not touch PostgreSQL or Redis (avoid pinging `/ready` on a tight loop if you want to save Neon/Upstash usage).
3. **Redis free-tier command cap note:** Upstash's free tier includes **500,000 commands/month**. Continuous 24/7 BullMQ polling + scheduler ticks can burn through that cap over a full month.
   - Set `POLL_TICK_MS=300000` (5 minutes) on Upstash Free to minimize idle Redis commands.
   - For worry-free 24/7 polling with no monthly command cap, prefer **Render Key Value (Free)** (`25 MB`, internal `redis://...` URL; ephemeral cache/queue is safe because feeds, clusters, bookmarks, and rules persist in Neon PostgreSQL).

---

## 7. Self-Hosted Production Stack (Docker Compose)

To run PostgreSQL, Redis, the Node backend, and the Nginx-served React frontend together on a single host or VPS:

```bash
export JWT_SECRET="$(openssl rand -hex 32)"
docker compose -f docker-compose.prod.yml up --build -d
```

- Frontend & reverse proxy (`/api`, `/ws`, `/health`, `/ready`, `/metrics`): `http://localhost:8080`
- Direct API port: `http://localhost:4000`
- Check container health:
  ```bash
  docker compose -f docker-compose.prod.yml ps
  curl -fsS http://localhost:8080/ready
  ```
