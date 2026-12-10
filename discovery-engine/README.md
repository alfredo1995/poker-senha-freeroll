# FreeRoll Discovery Engine

Automated freeroll discovery, extraction, and publication engine. Finds poker freeroll passwords across the internet, extracts structured data, and publishes to your site.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Discovery      │     │  Crawler        │     │  AI Parser      │
│  Engine         │────▶│  (HTTP/RSS/     │────▶│  (LLM +         │
│  (Brave Search) │     │   Playwright)   │     │   Deterministic)│
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                          │
                                                          ▼
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Source         │     │  Publisher      │     │  Deduplication  │
│  Registry       │◀────│  (API → Site)   │◀────│  (Fingerprint)  │
│  (Scoring)      │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

## Components

| Component | Technology | Purpose |
|-----------|------------|---------|
| Orchestrator | Node.js + TypeScript + BullMQ | Queue management, scheduling, workers |
| Discovery | FREE SEARCH HUB 1.0.1 (DuckDuckGo + Jina AI, optional Brave/Tavily/Exa) | Find new URLs via multi-provider search with fallback, cache and circuit breaker |
| Crawler | Node.js (Cheerio) + Python (Playwright) | Fetch HTML/RSS, extract text & links |
| AI Parser | OpenAI GPT-4o-mini | Extract structured freeroll data |
| Deterministic Parser | TypeScript | Fallback regex-based extraction |
| Database | Supabase (PostgreSQL) | Sources, documents, freerolls, passwords |
| Publisher | HTTP API | Publish to main site |
| Admin API | Fastify | Monitoring dashboard |

## Quick Start

### 1. Install Dependencies

```bash
cd discovery-engine
npm run setup:hub
npm ci
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your credentials
```

Required:
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- `LLM_API_KEY` (OpenAI or compatible)
- `PUBLISHER_API_URL` and `PUBLISHER_API_KEY` (your main site)

Optional (search works without any of them):
- `BRAVE_API_KEY` — only needed for `SEARCH_PROVIDER=brave` or as Hub fallback
- `JINA_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY` — raise free-tier limits when set
- `REDIS_HOST`, `REDIS_PORT` — only for the long-running BullMQ orchestrator

### 3. Run Database Migrations

Execute `migrations/001_initial_schema.sql` in Supabase SQL Editor. For an
existing database, apply migrations `006_jackpoker_room.sql`,
`007_recurring_password_searches.sql`, `008_add_freeroll_entry_type.sql`, and
`009_discovery_query_identity.sql` when they are pending.

### 4. Start Services

```bash
# Terminal 1: Start Redis
redis-server

# Terminal 2: Start Node.js orchestrator (workers + scheduler)
npm run dev

# Terminal 3: Start Python dynamic crawler (optional)
cd src/python && python crawler.py

# Terminal 4: Start Admin API
npm run admin
```

### 5. Access Admin Dashboard

- API: http://localhost:3001
- Swagger UI: http://localhost:3001/docs

## FREE SEARCH HUB integration

Web search for source discovery uses a pinned Free Search Hub source snapshot with 21 adapters.
The upstream manifest identifies itself as `1.0.1`. The bundled revision is newer than the `v1.0.1` tag. [Free Search Hub revision](https://github.com/alfredo1995/free-seach-hub/commit/e073f5f5c3eb47db1cc04ffc99cf5a5a8f41de2f)

**Responsibilities split:**

- **Hub** — provider orchestration, fallback, circuit breaker, cache, quotas,
  metrics, result normalization (DuckDuckGo, Jina AI, optional Brave/Tavily/Exa).
- **This engine** — poker-specific query generation, source classification,
  relevance scoring, crawling, parsing, deduplication, publishing, scheduling.

### Setup

```bash
npm run setup:hub
npm ci
```

The setup script verifies `scripts/free-search-hub.tar.gz` against its SHA-256,
installs dependencies from the upstream lockfile and builds the vendored dependency.
GitHub Actions uses the same script and can build without access to the private
upstream repository. To update the snapshot, archive `LICENSE`, `package.json`,
`package-lock.json`, `tsconfig.json`, `src` and `public` from the validated upstream
revision and update the revision and checksum in `scripts/setup-free-search-hub.mjs`.

### Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `SEARCH_PROVIDER` | `hub` | `hub` = FREE SEARCH HUB; `brave` = legacy Brave-only |
| `SEARCH_FALLBACK_TO_BRAVE` | `true` | On Hub failure, retry once via Brave when `BRAVE_API_KEY` is set |
| `SEARCH_HUB_DATABASE_URL` | tmpdir | Hub storage path (ephemeral-safe for CI) |
| `JINA_API_KEY` / `TAVILY_API_KEY` / `EXA_API_KEY` | — | Optional free-tier keys registered in the Hub |

### Reverting to the previous mechanism

```env
SEARCH_PROVIDER=brave
BRAVE_API_KEY=your-key
```

The legacy Brave path is fully preserved (`BraveSearchProvider` +
`SEARCH_FALLBACK_TO_BRAVE` inside the Hub path). No data migration is needed —
sources, documents and scores live in Supabase regardless of the search backend.

### Smoke test (real network, free providers)

```bash
npx tsx scripts/smoke-hub-search.ts "freeroll password ggoker today"
```

## Configuration

Key settings in `.env`:

| Setting | Default | Description |
|---------|---------|-------------|
| `DISCOVERY_SEARCH_INTERVAL_MINUTES` | 60 | How often to run discovery searches |
| `MONITORING_HIGH_RELEVANCE_INTERVAL` | 15 | Check high-relevance sources every N minutes |
| `DISCOVERY_MIN_RELEVANCE_SCORE` | 30 | Minimum score for a source to be monitored |
| `CRAWLER_MAX_CONCURRENT` | 5 | Max concurrent crawls |
| `PUBLISHER_BATCH_SIZE` | 10 | Freerolls per publish batch |

## Discovery Queries

The system runs searches in multiple languages:

- **English**: "freeroll password", "poker freeroll password", "daily freeroll password"
- **Portuguese**: "senha freeroll", "senha torneio poker", "freeroll hoje senha"
- **Spanish**: "contraseña freeroll", "password poker gratis"
- **Room-specific**: searches cover the 17 requested poker rooms, including
  GGPoker, WPT Global, PartyPoker, CoinPoker, ACR, 888poker, PokerStars,
  RedStar, PokerKing, Suprema, BetOnline, 7K Poker, ChampionPoker, KKPoker,
  Ignition, YaPoker, and JackPoker.
- Recurring GGPoker and WPT Global partner-event queries are seeded separately.
  Passwords are matched by room, normalized event identity, and occurrence
  date/time; an extracted password from an earlier date is not treated as
  available for a later occurrence.

Queries are stored in `discovery_queries` table and scheduled via BullMQ.
The lightweight web fallback also checks a bounded set of public, same-host
candidate pages and strongly relevant cross-references; it prioritizes links
with freeroll, tournament, schedule, or password signals. Dynamic-source
requests reject redirects, non-HTTP URLs, and oversized responses. The crawler
does not attempt authenticated pages or bypass access controls.

## Source Scoring

Sources earn relevance score based on:
- Publishes passwords: +30
- Complete information: +20
- Future tournaments: +15
- Updates info: +10
- Frequency: +15
- Excessive duplicates: -10
- Recurring failures: -15

High-score sources (>50) checked every 15 min, medium (30-50) every 2h, low (<30) every 12h.
Repeated failures increase the retry interval up to 24 hours. Failed and
quarantined sources remain eligible for a later probe and return to active
status after a successful check.

## AI Extraction Schema

```json
{
  "room": "GGPoker",
  "tournament_name": "Daily $100 Freeroll",
  "password": "POKER2026",
  "date": "2026-11-30",
  "time": "20:00",
  "timezone": "BRT",
  "prize_pool": 100,
  "currency": "USD",
  "buy_in": 0,
  "registration_url": "https://ggpoker.com/tournament/123",
  "confidence": 0.94,
  "evidence": "GGPOKER — Daily $100 Freeroll... Password: POKER2026"
}
```

## Deduplication

Freerolls deduplicated by fingerprint:
```
SHA256(room|normalized_name|date|prize_pool)[:24]
```

If same fingerprint exists, updates password if new one found with higher confidence.

## Publishing

Freerolls published to main site via `/api/tournaments` endpoint with:
- Room, name, start time, prize pool
- Password (with source attribution)
- Password status: "available" if found, "none" if open
- Source tracking for transparency

## Monitoring

Admin API endpoints:
- `GET /api/stats/overview` - System health
- `GET /api/queues/stats` - Queue depths
- `GET /api/sources` - Source list with scores
- `GET /api/freerolls` - Discovered freerolls
- `GET /api/publication-logs` - Publish history
- `POST /api/admin/trigger/discovery` - Manual discovery run

## Deployment

### Docker (Recommended)

```dockerfile
# docker-compose.yml
services:
  redis:
    image: redis:7-alpine
  
  orchestrator:
    build: .
    command: npm start
    environment:
      - REDIS_HOST=redis
    depends_on: [redis]
  
  python-crawler:
    build: ./src/python
    command: python crawler.py
    depends_on: [redis]
  
  admin:
    build: .
    command: npm run admin
    ports: ["3001:3001"]
    depends_on: [redis]
```

### Manual Deployment

1. Build: `npm run build`
2. Start: `npm start` (orchestrator) + `npm run admin` (admin API)
3. Run Python crawler separately if needed
4. Configure systemd/pm2 for process management

## Cost Optimization

- Brave Search: ~$3/1000 queries (2000/month free tier)
- OpenAI GPT-4o-mini: ~$0.15/1M tokens
- Redis: Free on most clouds (Upstash, Railway)
- Supabase: Free tier (500MB DB)

## License

MIT
