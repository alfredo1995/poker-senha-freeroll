<div align="center">

# ♠️ Agenda web automatizada de freerolls de poker [🌐](https://www.senhafreeroll.com) 


Crawlers autônomos + Discovery Engine com LLM · GitHub Actions · Supabase · Alertas no Telegram

[![Next.js](https://img.shields.io/badge/Next.js%2016-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React%2019-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript%205-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node 22](https://img.shields.io/badge/Node.js%2022-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Python 3.11](https://img.shields.io/badge/Python%203.11-3776AB?style=flat-square&logo=python&logoColor=white)](https://python.org)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=flat-square&logo=supabase&logoColor=black)](https://supabase.com)
[![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com)
[![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev)

</div>

---

Desenvolvido por **Alfredo Gomes Pereira de Oliveira** · 📧 alfredogpdo@gmail.com · 📞 [+55 (31) 97503-8835](https://wa.me/5531975038835)

---

## 📋 Visão geral

O sistema monitora **30+ fontes públicas** de freerolls, extrai senhas e horários, publica em uma agenda web filtrável e envia alertas no Telegram ~10 minutos antes de cada torneio começar. Tudo roda sem servidor dedicado: coleta e descoberta no **GitHub Actions**, site na **Vercel**, dados no **Supabase (PostgreSQL)**.

**Salas suportadas:** GGPoker · ACR · WPT · PokerStars · 888poker · PartyPoker · CoinPoker · RedStar · PPPoker · Suprema · 7K Poker · ChampionPoker · KKPoker · PokerKing · Ignition · YaPoker · BetOnline · TigerGaming

---

## 🏗️ Arquitetura

```text
┌──────────────────────────────────────────────────────────────────┐
│                        GITHUB ACTIONS                            │
│  cron-scan.yml (coleta)            discovery-engine.yml (busca) │
│  Python 3.11 + curl_cffi           Node 22 + TS (one-shot)       │
└────────────┬────────────────────────────────┬────────────────────┘
             │ POST /api/cron/scan            │ FREE SEARCH HUB → LLM
             ▼                                ▼
┌──────────────────────────────────────────────────────────────────┐
│                     WEB (Next.js 16 · Vercel)                    │
│  /api/tournaments ......... lista e publica torneios (API )      │
│  /api/cron/scan ........... varredura + upsert + alertas Telegram│
│  /api/donations ........... cobrança PIX via Asaas               │
│  /api/status · /api/push · /api/discovered-sources · webhooks    │
└────────────┬─────────────────────────────────────────────────────┘
             │ upsert resiliente                    ▲
             ▼                                      │ publica
┌──────────────────────────┐        ┌──────────────────────────────┐
│   SUPABASE (PostgreSQL)  │        │      DISCOVERY ENGINE        │
│  tournaments             │◄───────│  Busca (FREE SEARCH HUB)     │
│  alert_deliveries        │        │  Crawl (Cheerio + RSS)       │
│  sources · documents     │        │  LLM (Groq/OpenAI) → Score   │
│  RLS + índice start_at   │        │  → Publisher                 │
└──────────────────────────┘        │  BullMQ + workers + Redis    │
                                    └──────────────────────────────┘
```

### Fluxo de dados

1. **Coleta** — `cron-scan.yml` consulta as fontes públicas e envia resultados do coletor adicional para `POST /api/cron/scan`.
2. **Persistência** — a rota faz upsert no Supabase e agenda entregas na tabela `alert_deliveries`.
3. **Descoberta** — o Discovery Engine consulta o Free Search Hub, visita fontes com Cheerio, extrai os dados e publica via `POST /api/tournaments`.
4. **Frontend** — a agenda (Next.js App Router, SSR) consome o Supabase com filtros por sala, buy-in e horário.
5. **Alertas** — o Telegram dispara avisos ~10 min antes do início (`ALERT_LEAD_MINUTES`), com banner por sala.

### Discovery Engine — pipeline interno

| Camada | Implementação |
|---|---|
| **Domain** | Entidades (`Freeroll`, `Source`), value-objects (`Fingerprint`, `Url`) e contratos de repositórios/serviços |
| **Application** | Use-cases: `DiscoverFreerolls`, `CrawlSource`, `ParseDocument`, `PublishFreerolls` + DTOs com Zod |
| **Infrastructure** | Brave Search provider, crawler Cheerio, parser OpenAI/Groq, publisher HTTP, repositórios Supabase, filas BullMQ |
| **Orquestração** | Scheduler + workers BullMQ sobre Redis, modo one-shot para CI |
| **Admin** | API Fastify com Swagger (monitoramento e dashboard) |

---

## 🧰 Stack técnica

### Web (`web/`) — front + API

| Tecnologia | Versão | Papel |
|---|---|---|
| **Next.js** | 16.x | App Router, SSR/SSG, rotas de API, sitemap e robots dinâmicos, PWA |
| **React** | 19.x | Interface da agenda, modal de doação, Service Worker |
| **TypeScript** | 5.9 | Tipagem estática de ponta a ponta |
| **@supabase/supabase-js** | 2.x | Cliente PostgreSQL + upsert resiliente |
| **Cheerio** | 1.x | Parsing HTML das 30+ fontes no scraper |
| **Vitest** | 5.x | Testes unitários (scraper, cache, status, API) |

### Discovery Engine (`discovery-engine/`) — coleta autônoma

| Tecnologia | Versão | Papel |
|---|---|---|
| **Node.js + TypeScript** | 22 / 5.x | Orquestrador, workers e scheduler |
| **BullMQ + ioredis** | 5.x | Filas, agendamento e deduplicação |
| **Free Search Hub** | Revisão `e073f5f` | 21 adaptadores no catálogo e busca por texto com fallback |
| **OpenAI SDK (Groq compatível)** | 4.x | Extração estruturada (JSON) de freerolls e senhas |
| **Cheerio + rss-parser** | — | Crawl de HTML e feeds RSS |
| **Fastify + Swagger** | 4.x | API administrativa com documentação |
| **Zod** | 3.x | Validação de config e DTOs |
| **Pino** | 8.x | Logging estruturado |
| **date-fns(-tz)** | 2.x | Manipulação de datas com timezone |

### Coleta no CI (`.github/workflows/`)

| Tecnologia | Papel |
|---|---|
| **Python 3.11 + curl_cffi** | HTTP com impersonation de Chrome para burlar Cloudflare; aceita `PROXY_URL` opcional |
| **GitHub Actions** | Dois workflows agendados, sem depender de máquina local |

### Dados e infra

| Tecnologia | Papel |
|---|---|
| **Supabase (PostgreSQL)** | Tabelas `tournaments`, `alert_deliveries`, sources e documents, com RLS e índice por `start_at` |
| **Upstash Redis** | Cache, estado, filas e rate limiting na nuvem |
| **Vercel** | Deploy do site e das rotas de API |
| **Docker** | Worker .NET legado e Discovery Engine |
| **Telegram Bot API** | Alertas automáticos com banners por sala |
| **Asaas** | Gateway de doações via PIX |
| **Domínio e DNS** | (Hostinger + Vercel) | Configure as variaveis publica na Vercel e GitHub para `senhafreeroll.com`

---

## 📂 Estrutura do repositório

```
poker-senha-freeroll/
├── .github/workflows/
│   ├── cron-scan.yml              # coleta e alertas via /api/cron/scan
│   └── discovery-engine.yml       # ciclos one-shot
├── web/                           # site principal (Next.js · Vercel)
│   ├── src/app/                   # agenda, rooms/[room], observability, APIs
│   ├── src/components/            # DonationModal, SWRegister
│   ├── src/lib/
│   │   ├── scraper.ts             # 30+ fontes de freeroll
│   │   ├── supabase.ts            # cliente + upsert resiliente
│   │   ├── telegram.ts            # alertas + banners por sala
│   │   ├── tournament-status.ts   # status e janelas de alerta
│   │   ├── asaas.ts              # PIX (ativo)
│   │   └── efi/livepix/pagbank   # gateways legados (não usados)
│   ├── supabase/                  # schema.sql + migrações
│   ├── scripts/                   # fetch-freerollpass.py, proxy_pool.py
│   └── vercel.json
├── discovery-engine/              # motor de descoberta autônomo
│   ├── src/domain/                # entidades, value-objects, contratos
│   ├── src/application/           # use-cases + DTOs (Zod)
│   ├── src/infrastructure/        # Brave, Cheerio, LLM, BullMQ, Supabase
│   ├── src/orchestrator/          # scheduler, workers, one-shot
│   ├── migrations/                # migrações SQL
│   └── src/admin/                 # API Fastify + Swagger
├── docker-compose.yml             # worker .NET legado
└── src/PokerFreerollAlert.Worker/ # worker .NET legado
```

---

## 🚀 Como rodar localmente

### Site web (Next.js)

```bash
npm ci --prefix web
npm run dev --prefix web
```

### Discovery Engine

```bash
npm run setup:hub --prefix discovery-engine
npm ci --prefix discovery-engine
npm run build --prefix discovery-engine
npm run start:once --prefix discovery-engine
```

Execute os comandos na raiz do repositório. O site abre em `http://localhost:3000`. O modo `start:once` é o mesmo dos workflows e funciona sem Redis. Use Redis para executar o orquestrador contínuo (`npm run dev --prefix discovery-engine`).

Para publicar no site local, use `PUBLISHER_API_URL=http://localhost:3000` no Discovery e disponibilize a mesma `PUBLISHER_API_KEY` nos dois processos. Essa chave fica somente no ambiente dos servidores locais.

### Testes e validação

```bash
cd web
npm test             # vitest
npm run typecheck    # tsc --noEmit
npm run build        # build de produção
```

O Discovery Engine também tem `npm test` (Vitest) e `npm run typecheck` próprios.

Execute `npm test --prefix web` na raiz para rodar os 102 testes do site. Os 76 testes do scraper estão incluídos nesse total. A agenda usa senhas confirmadas por uma fonte para a edição atual do torneio.

---

## 🔐 Variáveis de ambiente

- Site local em `web/.env.local`, com nomes de referência em `web/.env.local.example`. Discovery local em `discovery-engine/.env`, com nomes em `discovery-engine/.env.example`.
- Produção em **Vercel → senha-freeroll-poker → Settings → Environment Variables → Production**. O site também aceita o par `SUPABASE_DATA_API_URL` e `SUPABASE_DATA_API_SERVICE_ROLE_KEY`. A URL pública `NEXT_PUBLIC_SUPABASE_URL` serve como alternativa. Mantenha as credenciais do Supabase, da coleta, da publicação e do Telegram apenas no servidor.
- Discovery no GitHub em **Settings → Secrets and variables → Actions**. A coleta usa o ambiente **Settings → Environments → CRON_SECRET → Environment secrets**. Os secrets `SCAN_AUTH_SECRET` e `TOURNAMENT_PUBLISHER_API_KEY` precisam corresponder às respectivas variáveis da Vercel.
- No Supabase, a URL e a credencial de acesso ao projeto ficam em **Connect** e **Settings → API Keys**. A aplicação usa a Data API. As migrações usam o SQL Editor ou a API de gestão com `SUPABASE_ACCESS_TOKEN`, quando autorizado. A configuração local de gestão fica em `web/.env.local`.

### Site web (`web/`)

| Variável | Obrigatória | Descrição | Padrão |
|---|---|---|---|
| `SUPABASE_URL` | ✅ | URL do projeto Supabase | — |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Chave service_role (secreta) | — |
| `TELEGRAM_BOT_TOKEN` | ✅ | Token do BotFather | — |
| `TELEGRAM_CHAT_ID` | ✅ | Chat/canal de destino | — |
| `CRON_SECRET` | ✅ | Segredo que protege `/api/cron/scan` | — |
| `NEXT_PUBLIC_SITE_URL` | ⭐ | Domínio oficial (metadados, sitemap) | `https://www.senhafreeroll.com` |
| `ASAAS_ACCESS_TOKEN` | ✅ (PIX) | Token da Asaas | — |
| `ASAAS_API_URL` | — | URL da API Asaas | `https://api.asaas.com/v3` |
| `ALERT_LEAD_MINUTES` | — | Antecedência dos alertas | `120` |
| `PUBLISHER_API_KEY` | — | Protege o POST `/api/tournaments` | — |
| `TZ` | — | Fuso do container | `America/Sao_Paulo` |

> Variáveis `VERCEL_*`, `TURBO_*` e `NX_DAEMON` são injetadas pela Vercel.

### GitHub Actions

| Secret | Workflow | Valor |
|---|---|---|
| `SCAN_AUTH_SECRET` | `cron-scan.yml`, `cron-vecel.yml` | Secret do ambiente `CRON_SECRET`, correspondente à Vercel. Também aceita `CRON_SECRET`. |
| `TOURNAMENT_PUBLISHER_API_KEY` | `discovery-engine.yml` | Mesma chave da Vercel. Também aceita `PUBLISHER_API_KEY`. |
| `SUPABASE_DATA_API_URL` / `SUPABASE_DATA_API_SERVICE_ROLE_KEY` | `discovery-engine.yml` | Configuração da Data API do projeto. Também aceita `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`. |
| `JINA_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY` | `discovery-engine.yml` | Credenciais opcionais de busca |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | `discovery-engine.yml` | Credenciais do LLM |
| `PROXY_URL` | `cron-scan.yml` | Proxy opcional para o coletor |

### Discovery Engine (`discovery-engine/`)

| Variável | Obrigatória | Descrição | Padrão |
|---|---|---|---|
| `SUPABASE_URL` | ✅ | URL do Supabase | — |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Chave service_role | — |
| `REDIS_HOST` / `REDIS_PORT` | ✅ (workers) | Redis para BullMQ | `localhost:6379` |
| `REDIS_PASSWORD` | — | Senha do Redis | — |
| `BRAVE_API_KEY` | ✅ (fallback) | Chave da Brave Search API (fallback opcional) | — |
| `BRAVE_BASE_URL` | — | Base URL da Brave | `https://api.search.brave.com` |
| `LLM_API_KEY` | ✅ | Chave do LLM (OpenAI/Groq) | — |
| `LLM_BASE_URL` | — | Base URL do LLM | `https://api.openai.com/v1` |
| `LLM_MODEL` | — | Modelo LLM | `gpt-4o-mini` |
| `PUBLISHER_API_URL` | ✅ | API do site principal | `https://www.senhafreeroll.com` |
| `PUBLISHER_API_KEY` | ✅ | Chave de autenticação | — |
| `TIMEZONE` / `LOG_LEVEL` | — | Fuso / log | `America/Sao_Paulo` / `info` |

### FREE SEARCH HUB (`discovery-engine/`) — variáveis de busca

| Variável | Obrigatória | Descrição | Padrão |
|---|---|---|---|
| `SEARCH_PROVIDER` | — | `hub` (padrão) ou `brave` (legado) | `hub` |
| `SEARCH_FALLBACK_TO_BRAVE` | — | Fallback único para Brave quando hub falha | `true` |
| `SEARCH_HUB_DATABASE_URL` | — | Override storage (sqlite:./data/hub.db, json:./data/hub.json, ou :memory:) | tmpdir (ephemeral-safe) |
| `JINA_API_KEY` | — | Jina AI Reader (gratuito, melhora qualidade) | — |
| `TAVILY_API_KEY` | — | Tavily Search API (gratuito até 1k/mês) | — |
| `EXA_API_KEY` | — | Exa Search API (gratuito até 1k/mês) | — |

O Hub inclui 21 adaptadores. A busca por texto usa DuckDuckGo e Jina, com Tavily e Exa quando configurados. A coleta usa o crawler para fontes já conhecidas. O workflow limita a quatro consultas por ciclo e desativa o fallback para Brave.

O workflow define `PUBLISHER_API_URL` com o domínio oficial. No desenvolvimento, o endereço vem de `discovery-engine/.env`.

---

## ⚙️ CI/CD

| Workflow | Gatilho | O que faz |
|---|---|---|
| `cron-scan.yml` | `47 * * * *` e `17 */3 * * *` (UTC) | Atualiza a agenda e os alertas. A coleta Python roda no segundo horário e no disparo manual. As opções manuais `diagnose_telegram` e `test_telegram` verificam a conexão e enviam uma mensagem identificada como teste. |
| `cron-vecel.yml` | Manual | Executa a coleta do site de forma avulsa. |
| `discovery-engine.yml` | `23 */4 * * *` (UTC), push em `discovery-engine/**` e manual | Instala o Hub da revisão fixada, compila e executa o ciclo sem Redis. O tempo limite é de oito minutos. |
| Deploy web | push na `main` | Build automático na Vercel (Root Directory = `web`). |

O Supabase Cron verifica os lembretes a cada minuto quando há torneios próximos. A antecedência em produção vem de `ALERT_LEAD_MINUTES` na Vercel. O job usa `freeroll_scan_auth` no Supabase Vault e chama o endpoint autenticado no modo `alertsOnly`. A coleta completa segue o agendamento do GitHub Actions. [Supabase Cron](https://supabase.com/docs/guides/cron)

### Migrações do banco existente

Confira as migrações em `web/supabase/migrations` e `discovery-engine/supabase/migrations`. A migração web `20261210_preserve_passwords_and_track_alerts.sql` protege senhas em atualizações concorrentes e registra quando uma entrega do Telegram incluiu a senha. A `20261210230000_merge_duplicate_tournament_rows.sql` arquiva as linhas e alertas originais em `freeroll_archive`, consolida eventos de mesma sala, nome e início e estabelece um índice único. A `20261210231000_schedule_telegram_reminders.sql` registra o job de lembretes. A `009_discovery_query_identity.sql` garante a unicidade de consultas inclusive quando a sala está vazia. `PROJECT_STATUS.md` registra as validações de produção.

O filtro **Com senha** inclui freerolls abertos. O cartão mantém a indicação **Freeroll aberto** e a contagem de senhas efetivamente publicadas vem dos códigos disponíveis na agenda.

```bash
git add -A
git commit -m "feat: descrição da alteração"
git push origin main
```
---

## 🕷️ Fontes de freerolls (scraper)

| Fonte | Formato | Senha |
|---|---|---|
| ACR Poker (oficial) | `acr-official-schedule` | ✅ |
| Freerolls Brasil | `freerolls-brasil` | ✅ |
| Freeroll Passwords | `labeled-posts` | ✅ |
| FreerollPasswords.com | `password-cards` | ✅ |
| Cardmates | `cardmates-daily/weekly` | ✅ |
| GipsyTeam | `gipsyteam` | ⚠️ parcial |
| World Poker Deals | `worldpokerdeals` | ⚠️ parcial |
| AnyGamesir | `anygamesir` | ⚠️ parcial |
| PokerDicas | `pokerdicas` | ⚠️ parcial |
| MundoPoker | `mundopoker` | ⚠️ parcial |
| CoinPoker Promotions | `coinpoker-promotions` | ⚠️ parcial |
| PokerNews BR/EN | `pokernews` | ⚠️ parcial |
| FreerollPass | `freerollpass(-room)` | ⚠️ parcial |
| Suprema | `suprema-public-schedule` | ⚠️ parcial |
| FreerollsDB / Freeroll.today / FreerollTracker | — | ⚠️ parcial |
| Rakeback.com / RakeTheRake / Universal Poker | — | ⚠️ parcial |
| PartyPoker Round the Clock | `partypoker-hourly` | ⚠️ parcial |

---

## 💳 Doações via PIX (Asaas)

Cobranças geradas pela rota `/api/donations` usando `web/src/lib/asaas.ts`:

- `ASAAS_ACCESS_TOKEN` — token de acesso da Asaas
- `ASAAS_API_URL` — URL da API (padrão `https://api.asaas.com/v3`)

---

## 🤖 IA no projeto

- **Ollama local** (`kilo.json`, qwen3.5:9b, RX 580 8 GB) — tarefas cotidianas, custo zero; Kiro Code/Cline via `http://localhost:11434/v1` + MCP com DevTools.
- **IAs pagas** (GitHub Copilot / Codex) — depuração complexa, contextos longos e refatorações.

---

## 📄 Licença

Veja [LICENSE](LICENSE).
