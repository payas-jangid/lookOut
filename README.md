# lookOut

> A high-throughput, zero-LLM feed deduplication, story clustering, and real-time keyword alert backend.

Follow subreddits (`.rss`), Hacker News, GitHub release/commit feeds (`.atom`), and tech blogs under custom **Watchlists** (e.g., _Internships & OAs_, _Backend & Systems_, _Music & Hobbies_). Instead of dumping the same story reposted across 10 sources, **lookOut** collapses near-duplicates into a single canonical story cluster and pushes live keyword alerts over WebSockets.

---

## Architecture

```text
  [ Subreddits (.rss) / HN API / GitHub (.atom) / Blogs ]   (MockFeedAdapter in CI/Tests)
                           │
                           ▼
             ┌───────────────────────────┐
             │  BullMQ Ingestion Worker  │  (ETag / If-Modified-Since + Backoff)
             └─────────────┬─────────────┘
                           ▼
  ┌─────────────────────────────────────────────────┐
  │                 Pure Domain (DSA)               │
  │  URL Canonicalizer ─▶ Bloom Filter              │
  │  ─▶ Shingling + MinHash/LSH & SimHash           │
  │  ─▶ Union-Find (DSU) Story Clustering           │
  │  ─▶ Aho-Corasick Multi-Keyword Matcher          │
  └────────────────────────┬────────────────────────┘
                           │ Ports
         ┌─────────────────┴─────────────────┐
         ▼                                   ▼
  ┌───────────────────┐            ┌───────────────────┐
  │ Postgres (Prisma) │            │  Redis Pub/Sub    │
  │ Sources, Articles,│            │  & Cache / Queue  │
  │ Clusters, Rules   │            └─────────┬─────────┘
  └───────────────────┘                      ▼
         ▲                         ┌───────────────────┐
         └─── Express REST + Zod ──┤ ws Alert Gateway  │
                                   └─────────┬─────────┘
                                             ▼
                          [ Thin React Feed UI / k6 Load Tests ]
```

---

## Tech Stack

- **Runtime & Language:** Node.js, TypeScript (strict)
- **Backend & Real-Time:** Express.js, `ws` (WebSockets), Zod, Pino, OpenAPI/Swagger
- **Data & Queues:** PostgreSQL, Prisma ORM, Redis (`ioredis`), BullMQ
- **Algorithms (Zero-LLM Core):** URL Canonicalization, Bloom Filter, Shingling + MinHash/LSH, 64-bit SimHash, Union-Find (DSU), Aho-Corasick Multi-Pattern Automaton
- **Testing, Benchmarks & CI:** Vitest, Supertest, ESLint boundary rules, k6, Docker Compose, GitHub Actions
- **Frontend:** React, TypeScript, Vite
- **Deployment:** Multi-stage Dockerfiles, Nginx SPA/reverse proxy, Render Blueprint, Vercel, Neon PostgreSQL, Upstash Redis

---

## Roadmap & Status

See [`PLAN.md`](./PLAN.md) for architectural guardrails, layer boundaries, and detailed checklists.

| Phase       | Scope                                                                     | Status   |
| :---------- | :------------------------------------------------------------------------ | :------- |
| **Phase 0** | Foundation, Docker Compose, `/health` & `/ready`, Boundary Rules, CI      | Complete |
| **Phase 1** | Pure Domain & DSA Engine (Bloom, MinHash/LSH, SimHash, DSU, Aho-Corasick) | Complete |
| **Phase 2** | Persistence (Prisma), Ports/Adapters, Auth & REST API                     | Complete |
| **Phase 3** | Pluggable Feed Ingestion Workers & Real-Time `ws` Alerts                  | Complete |
| **Phase 4** | Rate Limiting, Observability & k6 Load Benchmarks                         | Complete |
| **Phase 5** | Thin React Watchlist & Cluster UI                                         | Complete |
| **Phase 6** | Production Deployment (`DEPLOY.md`) & Final Verification                  | Complete |

---

## Measured Benchmarks & Evals

Measured locally with `npm run bench` (zero-DB/network `InMemory` benchmark harness on Node.js) and Vitest eval suites (`npm test`):

| Benchmark / Eval             | Scope & Workload                                                                    | Observed Result                                                                                 |
| :--------------------------- | :---------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| **DSA Ingestion Pipeline**   | `2,000` cross-posted docs vs `500` active Aho-Corasick rules (`0` DB/network I/O)   | **`601 articles/sec`**, `2,000` docs → `500` clusters; `p50=1.42ms`, `p95=3.75ms`, `p99=5.32ms` |
| **HTTP Cached Feed**         | `1,000` `GET` requests at concurrency `25` (`0` failures)                           | **`1,204 req/sec`**, `p50=19.58ms`, `p95=23.99ms`, `p99=49.97ms`                                |
| **WebSocket Alert Fan-Out**  | `5` ingested alerts pushed across `25` concurrent WS clients                        | **`220.6ms`** total for `125` delivered frames                                                  |
| **Duplicate Detection Eval** | `40` labeled article pairs (`dedupEval.test.ts`)                                    | **`100.0%` precision**, **`100.0%` recall** (`TP=20, FP=0, FN=0, TN=20`)                        |
| **Alert Rule Eval**          | `25` labeled multi-rule cases + `500 rules x 1,000 docs` pass (`alertEval.test.ts`) | **`25/25` exact matches**                                                                       |

---

## Production Deployment

See [`DEPLOY.md`](./DEPLOY.md) for step-by-step cloud deployment (**Neon PostgreSQL + Upstash Redis + Render Docker + Vercel**) and self-hosted production Docker Compose (`docker compose -f docker-compose.prod.yml up --build -d`).

---

## Local Development

Full Postgres + Redis stack:

```bash
cp .env.example .env
docker compose up -d
npm install
npm run dev
```

Zero-dependency offline instant demo (in-memory storage + Web UI):

```bash
npm run dev:demo   # Terminal 1: API & WebSocket server
npm run dev:web    # Terminal 2: React Watchlist UI (Vite)
```

Run checks:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test
npm run test:realtime
npm run bench
```

Optional k6 scripts (requires `k6` installed locally or via `grafana/k6`):

```bash
k6 run load-tests/http-feed.k6.js
k6 run load-tests/ws-alerts.k6.js
```
