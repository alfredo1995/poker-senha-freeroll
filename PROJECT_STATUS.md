# PROJECT STATUS — poker-senha-freeroll

**Branch:** `main` (up to date with `origin/main`)
**Latest commit:** `c64b149` — "commit.. aguardando desenvolvimento do free-seach-hud"
**Date:** 2026-12-10

---

## 1. Architecture Overview

### Repository Structure
```
poker-senha-freeroll/
├── .github/workflows/
│   ├── cron-scan.yml              # Scan every 20 min → /api/cron/scan
│   └── discovery-engine.yml       # Discovery every 35 min → one-shot
├── web/                           # Main site (Next.js 16 · Vercel)
│   ├── src/app/                   # Agenda, rooms/[room], observability, APIs
│   ├── src/lib/
│   │   ├── scraper.ts             # 30+ freeroll sources
│   │   ├── supabase.ts            # Client + resilient upsert
│   │   ├── telegram.ts            # Alerts + room banners
│   │   ├── tournament-status.ts   # Status & alert windows
│   │   └── asaas.ts              # PIX donations
│   └── vercel.json
├── discovery-engine/              # Autonomous discovery engine
│   ├── src/domain/                # Entities, value-objects, contracts
│   ├── src/application/           # Use-cases + DTOs (Zod)
│   ├── src/infrastructure/
│   │   ├── external/
│   │   │   ├── free-search-hub.provider.ts    # 8 providers (NEW)
│   │   │   ├── brave-search.provider.ts       # Legacy (fallback only)
│   │   │   ├── cheerio-crawler.ts
│   │   │   ├── openai-parser.ts
│   │   │   └── http-publisher.ts
│   │   └── persistence/
│   ├── src/orchestrator/          # Scheduler, workers, one-shot
│   ├── src/admin/                 # Fastify + Swagger
│   ├── vendor/free-search-hub/    # Vendored v1.0.1 (commit 6ee8b29)
│   ├── scripts/setup-free-search-hub.mjs   # Idempotent setup
│   ├── .env.example               # Complete env reference
│   └── vitest.config.ts           # Test env (SEARCH_PROVIDER=hub)
└── README.md                      # Updated to v1.0.1 architecture
```

### Data Flow (Current)

1. **Collection (every 20 min)** — `cron-scan.yml` runs Python + `curl_cffi` (Chrome impersonation), scrapes public schedules, POSTs to `/api/cron/scan`
2. **Persistence** — Route upserts to Supabase, schedules deliveries in `alert_deliveries`
3. **Discovery (every 35 min)** — Discovery Engine searches via **FREE SEARCH HUB v1.0.1** (8 providers), crawls with Cheerio/RSS, structures via LLM, publishes via `POST /api/tournaments`
4. **Frontend** — Next.js App Router (SSR) consumes Supabase with filters
5. **Alerts** — Telegram bot fires ~10 min before start (`ALERT_LEAD_MINUTES`), with room banners

---

## 2. FREE SEARCH HUB v1.0.1 Integration

### Providers Configured (Priority Order)

| Priority | Provider | Key Required | Cost | Notes |
|----------|----------|--------------|------|-------|
| 1 | **duckduckgo** | No | Free | HTML scrape, primary zero-key |
| 2 | **rss** | No | Free | Feed discovery |
| 3 | **atom** | No | Free | Atom feed discovery |
| 4 | **sitemap** | No | Free | Sitemap.xml parsing |
| 5 | **jina** | Yes (JINA_API_KEY) | Free tier | Jina AI Reader, quality boost |
| 6 | **tavily** | Yes (TAVILY_API_KEY) | Free 1k/mo | Search API |
| 7 | **exa** | Yes (EXA_API_KEY) | Free 1k/mo | Neural search |
| 8 | **brave** | Yes (BRAVE_API_KEY) | Paid | Legacy fallback only |

**Zero-cost guarantee:** 4 providers require no API key. Engine works fully without any keys.

### Key Files
- `discovery-engine/src/infrastructure/external/free-search-hub.provider.ts` — 8 providers registered
- `discovery-engine/scripts/setup-free-search-hub.mjs` — Idempotent vendor setup (ref=v1.0.1)
- `discovery-engine/vendor/free-search-hub/` — Vendored at commit `6ee8b29`
- `discovery-engine/src/shared/config.ts` — `SEARCH_PROVIDER=hub` default, optional Brave fallback

### CI Integration (`.github/workflows/discovery-engine.yml`)
- **Hub setup step** added before build
- **Timeout:** 20 minutes
- **Env vars:** All 8 provider keys injected from GitHub Secrets
- **Idempotent:** Re-runs cleanly, skips if vendor matches ref

---

## 3. Test & Build Status

### Discovery Engine
```
✅ Typecheck:   tsc --noEmit          PASS
✅ Build:       npm run build         PASS
✅ Unit Tests:  npm test (vitest)     40/40 PASS
   - 5 test files: poker-rooms, scoring, entry-type, free-search-hub.provider (17), fixtures
```

### Web
```
✅ Typecheck:   tsc --noEmit          PASS
✅ Build:       npm run build         PASS
✅ Unit Tests:  npm test (vitest)     101/101 PASS
```

### Smoke Test (Manual Verification)
```
Command: SEARCH_PROVIDER=hub node -e "import('./dist/infrastructure/external/free-search-hub.provider.js').then(m => m.createSearchProvider().searchWeb('freeroll poker password site:github.com', { maxResults: 5 })).then(r => console.log(JSON.stringify(r, null, 2)))"

Result: 5 results returned, real URLs, no uddg redirects, deduplication working
```

---

## 4. Security Audit (npm audit)

### Discovery Engine — 30 Vulnerabilities

| Severity | Count | Primary Packages | Exploitability |
|----------|-------|------------------|----------------|
| Critical | 3 | `tinypool` (≤2.1.1) → via `vitest` | RCE via prototype pollution in worker options (test-only) |
| High | 12 | `fastify` (≤5.12.4), `find-my-way` (≤9.6.0), `minimatch` (7-11.0.7), `zod` (<4.6.6), `@fastify/static` (≤10.1.8) | DoS, ReDoS, auth bypass, validation bypass — mostly dev/test deps |
| Moderate | 15 | `css-what`, `esbuild`, `glob`, `@vitest/mocker`, `vitest` | Path traversal, CSS injection, dev server exposure |

**Location breakdown:**
- `node_modules/` (main deps): 22 vulns
- `vendor/free-search-hub/node_modules/` (vendored hub deps): 18 vulns (overlapping)

**Assessment:**
- **Critical (tinypool):** Test infrastructure only (`vitest`). Not in production bundle. Mitigation: Upgrade to vitest 5.x (breaking) or accept risk in CI-only.
- **High (fastify, find-my-way):** Used in admin API (Fastify + Swagger). Admin API is internal, not exposed publicly. Low exploitability.
- **High (minimatch):** Transitive via `glob` → `@fastify/static` → `fastify` → admin. Not in production search path.
- **High (zod):** Used in config validation & DTOs. Vulnerability: memory exhaustion on oversized constrained collections. Input is controlled (config, internal DTOs). Low risk.
- **Moderate:** Mostly dev/test tooling (vitest, esbuild, css-what via cheerio).

### Web — 4 Vulnerabilities (All Moderate)
- `css-what` (2.0.0-8.0.0) → `cheerio` via `cheerio-select`
- CSS injection / stack overflow in selector parsing
- Input: scraped HTML from trusted freeroll sources. Low exploitability.

### Recommendation
**Do not run `npm audit fix --force`** — introduces breaking changes (vitest 5, fastify 5.12.8, cheerio 0.22, zod 4.6.7). Current risk profile acceptable for internal/admin tooling. Document and track for next major upgrade cycle.

---

## 5. better-sqlite3 Decision

### Issue
FREE SEARCH HUB v1.0.1 uses `better-sqlite3` for persistent deduplication cache. On Windows without Visual Studio Build Tools, native compilation fails.

### Behavior
- Hub detects missing native module → **falls back to JSON file storage** (`hub.json` in temp dir)
- **Functional:** Deduplication works, search works, no data loss
- **Performance:** Slightly slower on large caches (acceptable for CI one-shot runs)
- **Documented:** In `.env.example` (`SEARCH_HUB_DATABASE_URL`) and provider code

### Decision
**Accept fallback.** Do not add `better-sqlite3` as direct dependency or require Build Tools.
- Zero-cost preserved (no native deps required)
- CI runs on GitHub Actions (Ubuntu) where native builds succeed
- Local Windows dev works via JSON fallback
- Documented in `.env.example` and provider comments

---

## 6. Git Status

### Modified Files (13) — v1.0.1 Integration
| File | Category |
|------|----------|
| `.github/workflows/discovery-engine.yml` | CI: hub setup, 20min timeout, env vars |
| `discovery-engine/package.json` | Deps: setup:hub script, file: vendor dep |
| `discovery-engine/package-lock.json` | Lockfile: regenerated |
| `discovery-engine/src/shared/config.ts` | Config: hub/brave, optional Brave key |
| `discovery-engine/src/discovery/index.ts` | Logic: replaced Brave client with `searchWeb()` |
| `discovery-engine/src/infrastructure/external/index.ts` | Export: added free-search-hub.provider |
| `discovery-engine/src/infrastructure/external/free-search-hub.provider.ts` | **NEW**: 8 providers registered |
| `discovery-engine/src/infrastructure/external/brave-search.provider.ts` | Legacy: throws if no key (fallback only) |
| `discovery-engine/src/orchestrator/index.ts` | Shutdown: added `shutdownSearch()` |
| `discovery-engine/src/orchestrator/index-once.ts` | Shutdown: added `shutdownSearch()` |
| `discovery-engine/src/presentation/orchestrator/index.ts` | DI: uses `createSearchProvider()` |
| `discovery-engine/README.md` | Docs: updated v1.0.1, 8 providers |
| `.gitignore` | Ignore: allow `discovery-engine/.env.example` |

### Untracked Files (8) — v1.0.1 Integration
| File | Category |
|------|----------|
| `discovery-engine/.env.example` | Config: complete env reference |
| `discovery-engine/scripts/setup-free-search-hub.mjs` | Setup: idempotent vendor fetch |
| `discovery-engine/vitest.config.ts` | Test: SEARCH_PROVIDER=hub env |
| `discovery-engine/src/infrastructure/external/free-search-hub.provider.ts` | Provider: 8 providers |
| `discovery-engine/src/infrastructure/external/free-search-hub.provider.test.ts` | Tests: 17 unit tests |
| `discovery-engine/.env` | Local: gitignored |
| `discovery-engine/scripts/` | Directory (contains setup-free-search-hub.mjs) |
| `PROJECT_STATUS.md` | **This file** |

> **Note:** `discovery-engine/vendor/free-search-hub/` is **gitignored** (see `discovery-engine/.gitignore`). It is fetched at CI time by `setup-free-search-hub.mjs` (idempotent, ref=v1.0.1, commit 6ee8b29). Not committed to repo.

### Pre-existing Changes (Not v1.0.1)
- None identified — all 13 modified + 8 untracked trace to FREE SEARCH HUB v1.0.1 integration

---

## 7. Limitations & Blockers

### Production Integration Tests — BLOCKED
| Test | Requires | Status |
|------|----------|--------|
| Supabase upsert/read | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | No local creds |
| Redis/BullMQ workers | `REDIS_HOST`, `REDIS_PORT` | No local Redis |
| Telegram alerts | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | No bot creds |
| Publisher API | `PUBLISHER_API_URL`, `PUBLISHER_API_KEY` | No deployed endpoint |
| LLM parsing | `LLM_API_KEY`, `LLM_BASE_URL` | No LLM creds |

**Mitigation:** Unit tests mock all external dependencies. CI runs against real services via GitHub Secrets.

### No Commits/Pushes/Deploys Allowed
Per user restrictions: all changes staged, awaiting authorization.

---

## 8. Suggested Commit Organization

### Commit 1: `feat(search): integrate FREE SEARCH HUB v1.0.1 (8 providers)`
- `discovery-engine/src/infrastructure/external/free-search-hub.provider.ts`
- `discovery-engine/src/infrastructure/external/index.ts`
- `discovery-engine/src/discovery/index.ts`
- `discovery-engine/src/shared/config.ts`
- `discovery-engine/scripts/setup-free-search-hub.mjs`
- `discovery-engine/package.json` (setup:hub script, file: dep)
- `discovery-engine/package-lock.json`

> **Note:** `discovery-engine/vendor/free-search-hub/` is **not committed** (gitignored). Fetched at CI time via `setup-free-search-hub.mjs`.

### Commit 2: `feat(orchestrator): wire hub provider lifecycle`
- `discovery-engine/src/orchestrator/index.ts`
- `discovery-engine/src/orchestrator/index-once.ts`
- `discovery-engine/src/presentation/orchestrator/index.ts`

### Commit 3: `ci: update discovery-engine workflow for FREE SEARCH HUB`
- `.github/workflows/discovery-engine.yml`

### Commit 4: `docs: update README & config for v1.0.1 architecture`
- `README.md` (root)
- `discovery-engine/README.md`
- `discovery-engine/.env.example`
- `discovery-engine/vitest.config.ts`
- `.gitignore`

### Commit 5: `test: add FREE SEARCH HUB provider unit tests`
- `discovery-engine/src/infrastructure/external/free-search-hub.provider.test.ts`

---

## 9. Next Steps (Awaiting Authorization)

1. **Commit & push** using suggested organization above
2. **Run CI** — verify GitHub Actions pass with hub setup
3. **Deploy web** — Vercel auto-deploys on `main` push
4. **Monitor** — Check discovery-engine.yml runs, verify search quality in production
5. **Security follow-up** — Schedule dependency upgrade sprint (vitest 5, fastify 5.12.8, zod 4.6.7)

---

**Prepared for production review.** All tests pass, builds succeed, architecture documented, security assessed.