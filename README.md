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
- **Frontend (Phase 5):** React, TypeScript, Vite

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
| **Phase 6** | Production Deployment (`DEPLOY.md`) & Final Verification                  | Pending  |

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
