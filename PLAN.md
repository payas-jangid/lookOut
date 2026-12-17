# PulseSieve — Engineering Plan & Architecture Guardrails

> High-throughput, zero-LLM feed deduplication, story clustering, and real-time keyword alert engine.

---

## 1. Architectural Guardrails & Dependency Rules

### Non-Negotiable Core Invariants

1. **Idempotent Ingestion:** URL canonicalization (tracking-parameter stripping + normalization) + SHA-256 hash + Bloom Filter pre-check guarantee no URL is ingested twice, even under concurrent worker executions.
2. **Deterministic Deduplication & Clustering:** Text shingling, MinHash/LSH, SimHash, and Union-Find (DSU) cluster assignment must be deterministic pure functions verified against labeled precision/recall evaluation datasets.
3. **Linear-Time Multi-Rule Alerting:** The Aho-Corasick automaton compiles active user keyword rules (plus inclusion/exclusion terms) and evaluates incoming items in a single linear pass independent of rule count.
4. **Zero-Key Offline Testability:** External feed adapters (`FeedSourcePort`), persistence (`Repositories`), queues/caches (`CachePort`/`QueuePort`), and clock/logging sit behind clean TypeScript ports with deterministic in-memory/fixture adapters so unit, boundary, and integration suites run offline at `$0`.

### Layer Boundaries (Enforced via ESLint + Automated Architecture Tests)

```
transport/      (Express REST, Zod schemas, ws Gateway, OpenAPI)  ──▶ application/
infrastructure/ (Prisma, Redis/BullMQ, Feed adapters, InMemory, Pino) ──▶ application/ + domain/
application/    (Use-cases & Ports)                                 ──▶ domain/ + application/ports/ ONLY
domain/         (Pure TS DSA & invariants)                          ──▶ ZERO external/framework/DB/env imports
```

- `apps/server/src/domain/**` **MUST NOT** import `express`, `pg`, `ioredis`, `bullmq`, `@prisma/client`, `pino`, `ws`, `zod`, `node:*` runtime I/O modules, `process.env`, or any file from `application/`, `infrastructure/`, `transport/`, or `main.ts`.
- `apps/server/src/application/**` **MUST NOT** import `express`, `pg`, `ioredis`, `bullmq`, `@prisma/client`, `pino`, `ws`, `infrastructure/`, `transport/`, or `main.ts`.

---

## 2. Target Repository Layout

```text
pulsesieve/
├── .github/workflows/ci.yml
├── apps/
│   ├── server/
│   │   ├── prisma/                  # schema.prisma, migrations, seed scripts (Phase 2)
│   │   ├── src/
│   │   │   ├── domain/              # Pure TS DSA: canonicalizer, bloom, minhash, simhash, dsu, ahoCorasick, ranker
│   │   │   ├── application/         # Ports & use-cases: health, ingestPipeline, clusterQuery, watchlistService
│   │   │   ├── infrastructure/      # Config, Pino logger, Postgres/Prisma repos, Redis/BullMQ, Feed adapters, InMemory
│   │   │   ├── transport/           # Express HTTP routes, Zod validation, OpenAPI, ws alert gateway, rate limiter
│   │   │   └── main.ts              # Composition root & graceful shutdown
│   │   └── tests/
│   │       ├── unit/                # Pure domain & service unit tests
│   │       ├── boundaries/          # Layer isolation tests
│   │       ├── evals/               # Labeled duplicate & alert precision/recall suite (Phase 1+)
│   │       └── integration/         # HTTP/WS/DB integration tests (Phase 2+)
│   └── web/                         # Thin React + Vite Watchlist & Cluster UI (Phase 5)
├── load-tests/                      # k6 HTTP/WS & pipeline throughput scripts (Phase 4)
├── docker-compose.yml               # Local PostgreSQL (5433) + Redis (6380)
├── .env.example
├── PLAN.md
├── README.md
└── DEPLOY.md                        # Production deployment guide (Phase 6)
```

---

## 3. Phased Roadmap

### Phase 0 — Foundation & CI (`feat/phase-0-foundation`)

- [ ] Initialize git repository, `.gitignore`, `.env.example`, and npm workspace layout
- [ ] Configure strict TypeScript, ESLint (with `domain/` & `application/` boundary rules), Prettier, and Vitest
- [ ] Add `docker-compose.yml` (PostgreSQL on port `5433`, Redis on port `6380`) and Zod-validated runtime config
- [ ] Implement Pino structured logger and `/health` + `/ready` endpoints (real Postgres/Redis checks + InMemory test adapters)
- [ ] Add unit & boundary smoke tests and `.github/workflows/ci.yml` (lint, typecheck, build, test)

### Phase 1 — Pure Domain & DSA Engine (`feat/phase-1-domain-dsa`)

- [ ] Implement URL canonicalizer and configurable Bloom Filter
- [ ] Implement text shingler, MinHash + LSH buckets, and 64-bit SimHash near-duplicate detection
- [ ] Implement Union-Find (DSU) story cluster builder and cross-source velocity ranker
- [ ] Implement Aho-Corasick multi-pattern automaton with include/exclude keyword rule evaluation
- [ ] Add thorough unit tests and labeled duplicate-detection + rule-matching eval suite

### Phase 2 — Persistence, Auth & REST API (`feat/phase-2-persistence-api`)

- [ ] Define repository/cache TypeScript ports and deterministic InMemory adapters
- [ ] Design Prisma schema (`User`, `Source`, `Article`, `Cluster`, `Watchlist`, `AlertRule`, `AlertHit`) and run migrations
- [ ] Implement lightweight JWT auth, Zod validation, and structured error middleware
- [ ] Build REST API endpoints (sources, watchlists, alert rules, deduplicated cluster feed, search, alerts) + Swagger/OpenAPI
- [ ] Add service and API integration tests

### Phase 3 — Feed Ingestion Workers & Real-Time Alerts (`feat/phase-3-ingestion-realtime`)

- [ ] Implement `FeedSourcePort` with `RssAtomAdapter` (Reddit `.rss`, GitHub `.atom`, blogs with ETag/backoff), `HackerNewsAdapter`, and deterministic `MockFeedAdapter`
- [ ] Build BullMQ/Redis ingestion worker running the full idempotent DSA pipeline
- [ ] Wire Redis Pub/Sub + `ws` gateway for live watchlist alerts and cluster updates
- [ ] Add end-to-end worker and WebSocket integration tests

### Phase 4 — Observability, Rate Limiting & Load Benchmarks (`feat/phase-4-benchmarks-observability`)

- [ ] Add Redis sliding-window rate limiter, correlation IDs, and pipeline stage latency metrics
- [ ] Implement graceful shutdown draining workers, DB/Redis clients, and WebSocket connections
- [ ] Add **k6** HTTP/WS load scripts and benchmark DSA pipeline ingestion throughput & query p95/p99

### Phase 5 — Thin Frontend Feed & Watchlist UI (`feat/phase-5-web-ui`)

- [ ] Scaffold restrained React + TypeScript UI (`apps/web`) with Watchlist tabs, deduplicated cluster cards, live WebSocket alert drawer, and source/rule manager
- [ ] Verify running application in a real browser (`0` console errors, `0` failed requests)

### Phase 6 — Production Deployment & Polish (`feat/phase-6-deploy-docs`)

- [ ] Add production Dockerfiles and `DEPLOY.md` (Render + Neon Postgres + Upstash Redis + Vercel)
- [ ] Run final full verification and update `README.md` with directly measured benchmarks
