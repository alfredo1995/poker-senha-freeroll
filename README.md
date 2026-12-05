# ♠️ Senha Freeroll Poker

Agenda Web para consultar freerolls e senhas públicas combinando crawlers e discovery engine no GitHub Actions, banco no Supabase, alertas no Telegram e interface/API na Vercel.

Desenvolvido por **Alfredo Gomes Pereira de Oliveira** — 📧 alfredogpdo@gmail.com — 📞 [+55 (31) 97503-8835](https://wa.me/5531975038835)


## 🏗️ Arquitetura

```text
GitHub Actions (cron: 20 min / 35 min)
        │
        ▼
┌─────────────────────────────────────────────────────────┐
│  web/  (Next.js na Vercel)                              │
│  ├── /api/tournaments   lista e publica torneios        │
│  ├── /api/cron/scan     varredura + alertas Telegram    │
│  ├── /api/donations     cobrança PIX via Asaas          │  
└─────────────────────────────────────────────────────────┘
        │               ▲              ▲
        ▼               │              │
Supabase (Postgres) ◄───┘              │
        ▲                              │
        │                              │
Discovery Engine (discovery-engine/)   │
        │                              │
Brave Search → Crawler → LLM → BullMQ ─┘
```

### Como os dados fluem

1. **GitHub Actions** dispara dois workflows: `cron-scan.yml` (a cada 20 min) e `discovery-engine.yml` (a cada 35 min).
2. **Cron Scan**: Python + `curl_cffi` coleta páginas públicas e envia para `POST /api/cron/scan` no Vercel, que grava no Supabase e dispara alertas no Telegram.
3. **Discovery Engine**: Brave Search encontra novas fontes → crawler extrai → LLM estrutura → BullMQ gerência fila → publica via `POST /api/tournaments`.
4. **Frontend (Next.js)** consome os dados do Supabase e exibe a agenda filtrável.
5. **Redis** armazena cache, dedup e rate limiting.

---

## 🧰 Stack & Tecnologias

### Frontend (`web/`)
| Tecnologia | Versão | Uso |
|---|---|---|
| Next.js | 16.x | App Router, SSR/SSG |
| React | 19.x | Interface do usuário |
| TypeScript | 5.x | Tipagem estática |
| Supabase JS | 2.x | Cliente PostgreSQL |
| cheerio | 1.x | Parsing HTML das fontes |
| Vitest | 5.x | Testes unitários |

### Backend de dados
- **Supabase PostgreSQL** — tabelas `tournaments` e `alert_deliveries`, com row-level security e índice por `start_at`.
- Schema: `web/supabase/schema.sql`
- Migrações: `20261129_add_betonline_tigergaming.sql`, `20261129_add_extra_poker_rooms.sql`, `20261129_add_ignition_yapoker.sql`

### Coleta & Alertas
- `web/src/lib/scraper.ts` — 30+ fontes públicas de freeroll
- `web/src/lib/tournament-status.ts` — lógica de status (upcoming / starting_soon / late_registration) e janelas de alerta
- `web/src/lib/telegram.ts` — envio de alertas via Telegram Bot API com banners por sala
- `web/src/lib/asaas.ts` — cliente da Asaas para cobranças PIX

### Descoberta autônoma (`discovery-engine/`)
| Tecnologia | Uso |
|---|---|
| Node.js + TypeScript | Orquestrador com BullMQ + workers |
| Redis / ioredis | Filas, cache, rate limiting |
| Brave Search API | Descoberta de novas fontes na web |
| OpenAI / Groq LLM | Extração estruturada de dados de freerolls |
| Cheerio + Playwright/Python | Crawling de páginas dinâmicas |
| Fastify + Swagger | API administrativa (monitoramento, dashboard) |
| Supabase | Persistência de fontes, documentos e torneios |

### Infra
- **Vercel** — deploy do site web
- **GitHub Actions** — workflows agendados (cron)
- **Docker** — worker .NET legado e Discovery Engine

---

## 🔧 Tecnologias do Sistema — Papel de Cada Uma

| Tecnologia | Papel / O que faz |
|---|---|
| **Python + curl_cffi** | Executam os crawlers e o discovery engine no GitHub Actions, fazendo requisições HTTP com impersonation (Chrome) para burlar proteções como Cloudflare; aceita `PROXY_URL` opcional quando ativado. |
| **TypeScript, Node.js e Next.js** | Entregam a aplicação web, rotas/API e interface do sistema na nuvem (Vercel), usando Next.js 16 App Router e React 19. |
| **PostgreSQL (Supabase)** | Armazena de forma persistente os dados estruturados de fontes, documentos, torneios e senhas. |
| **Upstash Redis** | Atua como camada rápida de cache, controle de estado/fila e limitação/deduplicação durante a execução na nuvem. |
| **GitHub Actions** | Agenda e roda automaticamente os workflows (`cron-scan.yml` a cada 20 min e `discovery-engine.yml` a cada 35 min) sem depender da sua máquina. |
| **Brave Search API** | Busca novas páginas e fontes na web para alimentar a descoberta de freerolls. |
| **Groq LLM (qwen/qwen3.8-27b)** | Lê o conteúdo extraído das páginas e estrutura as informações/senhas em formato JSON. |
| **Telegram** | Envia alertas automáticos com os freerolls e senhas encontrados (~10 min antes do início). |
| **Cheerio** | Faz parsing e extração de HTML das fontes públicas de poker nos scrapers. |
| **BullMQ** | Gerencia filas, agendamento e workers do Discovery Engine. |
| **Fastify** | Fornece a API administrativa do Discovery Engine (monitoramento, dashboard, Swagger). |
| **Playwright** | Automação de navegador para crawling dinâmico de páginas que dependem de JavaScript. |
| **Vitest** | Framework de testes unitários da aplicação web (`web/`). |
| **Telegram Bot API** | Envio programático de alertas de freerolls via bot do Telegram. |

---

## 📂 Estrutura do repositório

```
poker-senha-freeroll/
├── README.md
├── .github/
│   └── workflows/
│       ├── cron-scan.yml          # scan a cada 20 min → Vercel /api/cron/scan
│       └── discovery-engine.yml   # discovery a cada 35 min → discovery-engine
├── docker-compose.yml             # worker .NET legado + Docker
├── Dockerfile
├── kilo.json                      # config IA local (Ollama)
├── package.json                   # raiz (puppeteer)
├── web/                           # ← Site principal (Next.js na Vercel)
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx           # agenda pública filtrável
│   │   │   ├── layout.tsx         # SEO + metadados
│   │   │   ├── api/
│   │   │   │   ├── tournaments/   # GET lista / POST publica (Discovery Engine)
│   │   │   │   ├── cron/scan/     # varredura programada + alertas Telegram
│   │   │   │   ├── donations/     # POST cria cobrança PIX (Asaas)
│   │   │   │   └── webhooks/livepix/ # webhook LivePix (não usado no fluxo principal)
│   │   │   ├── sitemap.ts
│   │   │   └── robots.ts
│   │   ├── components/
│   │   │   └── DonationModal.tsx  # modal de doação PIX
│   │   ├── lib/
│   │   │   ├── scraper.ts         # 30+ fontes de freeroll
│   │   │   ├── asaas.ts           # cliente Asaas (PIX ativo)
│   │   │   ├── efi.ts             # EFI/Gerencianet (legado, não usado)
│   │   │   ├── livepix.ts         # LivePix (legado, não usado no fluxo principal)
│   │   │   ├── pagbank.ts         # PagBank/PagSeguro (legado, não usado)
│   │   │   ├── supabase.ts        # cliente Supabase + upsert resiliente
│   │   │   ├── telegram.ts        # alertas Telegram + banners por sala
│   │   │   ├── tournament-status.ts # lógica de status / janelas de alerta
│   │   │   ├── types.ts           # tipos TypeScript
│   │   │   └── site.ts            # URL do site
│   │   └── public/rooms/          # ícones e banners de salas
│   ├── supabase/
│   │   ├── schema.sql
│   │   └── migrations/
│   ├── .env.example
│   ├── next.config.ts
│   ├── vercel.json
│   ├── tsconfig.json
│   └── package.json
├── discovery-engine/              # ← Motor de descoberta autônomo
│   ├── src/
│   │   ├── orchestrator/          # BullMQ + workers + scheduler
│   │   ├── discovery/             # busca Brave Search
│   │   ├── crawler/               # fetch HTML/RSS
│   │   ├── parser/                # extração determinística + LLM
│   │   ├── publisher/             # publica no site principal
│   │   ├── admin/                 # API Fastify + Swagger
│   │   └── shared/                # config (zod), types, poker-rooms, logger
│   ├── migrations/
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   └── README.md
└── src/PokerFreerollAlert.Worker/ # worker .NET legado
```

---

## 🗄️ Banco de dados (Supabase)

Tabela `tournaments` — armazena os torneios de freeroll coletados:

| Campo | Tipo | Descrição |
|---|---|---|
| `id` | text PK | Identificador (SHA-256 truncado por fingerprint) |
| `room` | text | Sala de poker (check constraint) |
| `name` | text | Nome do torneio |
| `start_at` | timestamptz | Início do torneio |
| `guaranteed_usd` | numeric | Premiação garantida em USD |
| `password` | text | Senha do torneio |
| `password_status` | text | `available` \| `pending` \| `none` \| `unknown` |
| `password_available_at` | timestamptz | Quando a senha será liberada |
| `source_name` | text | Nome da fonte |
| `source_url` | text | URL da fonte |
| `updated_at` | timestamptz | Última atualização |

Tabela `alert_deliveries` — controle de envios de alerta Telegram por torneio e lead time, evitando duplicados (unique constraint em `tournament_id + lead_minutes`).

Salas suportadas: `GGPoker`, `ACR`, `WPT`, `PokerStars`, `888poker`, `PartyPoker`, `CoinPoker`, `RedStar`, `PPPoker`, `Suprema`, `7K Poker`, `ChampionPoker`, `KKPoker`, `PokerKing`, `Ignition`, `YaPoker`, `BetOnline`, `TigerGaming`.

> Sem Supabase configurado, a agenda consulta as fontes diretamente (dados temporários, sem persistência).

---

## 🚀 Como rodar localmente

### 1. Site web (Next.js)
```bash
cd web
npm install
cp .env.example .env.local   # preencha as variáveis (veja seção abaixo)
npm run dev                  # http://localhost:3000
```

### 2. Discovery Engine
```bash
cd discovery-engine
npm install
cp .env.example .env         # preencha BRAVE_API_KEY, LLM_API_KEY, etc.
npm run build
npm run start:once           # executa um ciclo de descoberta
# ou
npm run dev                  # orquestrador com workers (precisa de Redis)
```

O Discovery Engine precisa de **Redis** (BullMQ) e, opcionalmente, do **crawler Python + Playwright** para páginas dinâmicas.

```

### 3. Testes e validação (web)
```bash
cd web
npm test             # vitest
npm run typecheck    # tsc --noEmit
npm run build        # build de produção
```

---

## 🔐 Variáveis de ambiente

Configure estas variáveis no painel da Vercel (Settings → Environment Variables) antes do deploy do site, e no `.env` do Discovery Engine.

### Site web (`web/`)

| Variável | Obrigatória | Descrição | Exemplo / Padrão |
|---|---|---|---|
| `SUPABASE_URL` | Sim | URL do projeto Supabase (HTTPS) | `https://xx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave service_role (secreta) do Supabase | — |
| `TELEGRAM_BOT_TOKEN` | Sim | Token do BotFather do Telegram | `123456:ABC-DEF...` |
| `TELEGRAM_CHAT_ID` | Sim | Chat/canal de destino dos alertas | `-1001234567890` |
| `CRON_SECRET` | Sim | Segredo para proteger `/api/cron/scan` | — |
| `ALERT_LEAD_MINUTES` | Não | Antecedência dos alertas Telegram (min) | `10` |
| `NEXT_PUBLIC_SITE_URL` | Não | URL pública do site | `https://senha-freeroll-poker.vercel.app` |
| `ASAAS_ACCESS_TOKEN` | Sim (pagamentos) | Token de acesso da Asaas | `$aact_prod_...` |
| `ASAAS_API_URL` | Não | URL da API da Asaas | `https://api.asaas.com/v3` |
| `TZ` | Não | Fuso horário do container | `America/Sao_Paulo` |
| `PUBLISHER_API_KEY` | Não | Chave para proteger POST `/api/tournaments` (Discovery Engine) | — |

> **Dica:** variáveis como `VERCEL_*`, `TURBO_*` e `NX_DAEMON` são injetadas automaticamente pela Vercel e não precisam ser preenchidas manualmente.

### Discovery Engine (`discovery-engine/`)

| Variável | Obrigatória | Descrição | Padrão |
|---|---|---|---|
| `SUPABASE_URL` | Sim | URL do Supabase | — |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave service_role | — |
| `REDIS_HOST` | Sim | Host do Redis | `localhost` |
| `REDIS_PORT` | Sim | Porta do Redis | `6379` |
| `REDIS_PASSWORD` | Não | Senha do Redis | — |
| `BRAVE_API_KEY` | Sim | Chave da Brave Search API | — |
| `BRAVE_BASE_URL` | Não | Base URL da Brave | `https://api.search.brave.com` |
| `LLM_API_KEY` | Sim | Chave da LLM (OpenAI/Groq) | — |
| `LLM_BASE_URL` | Não | Base URL da LLM | `https://api.openai.com/v1` |
| `LLM_MODEL` | Não | Modelo LLM | `gpt-4o-mini` |
| `PUBLISHER_API_URL` | Sim | URL da API do site principal | — |
| `PUBLISHER_API_KEY` | Sim | Chave de autenticação do publisher | — |
| `TIMEZONE` | Não | Fuso horário | `America/Sao_Paulo` |
| `LOG_LEVEL` | Não | Nível de log | `info` |

Veja `discovery-engine/.env.example` para a lista completa (incluindo crawler, monitoring, admin API, YouTube, etc.).

---

## 🤖 IA no projeto

Estamos trabalhando com IAs para manter o projeto com custo otimizado:

1. **Kilo Code e Cline→ Ollama local** (qwen3.5:9b via `kilo.json`) — tarefas cotidianas, custo zero, RX 580 (8 GB VRAM).
2. **Pipeline pago** (reserva para tarefas pesadas): GitHub e Codex → — depuração complexa, contextos longos e refatorações.

Configuração local em `kilo.json` apontando para `http://localhost:11434/v1`.

## 🎛️ Chrome DevTools MCP

**Chrome DevTools MCP** (Model Control Protocol) permite que o agente de IA do Kilo Code controle e inspecione o Google Chrome diretamente para:

- Navegar para páginas web
- Clicar em elementos e interagir com interfaces
- Testar interfaces do usuário (UI) dinamicamente
- Ler erros do console em tempo real
- Inspecionar requisições de rede (network requests)
- Coletar logs e insights do navegador

Essa integração estende as capacidades de automação do projeto, permitindo que o agente realize testes de interface, validações visuais e exploração de páginas que exigem interação complexa, complementando os crawlers existentes baseados em Python + `curl_cffi` e Playwright.

Configuração: O MCP se conecta ao Chrome via protocolo DevTools, podendo ser configurado através das variáveis de ambiente do `kilo.json` ou flags de inicialização do agente.

## 🕷️ Fontes de freerolls implementadas

O scraper (`web/src/lib/scraper.ts`) suporta mais de 30 fontes públicas:

| Fonte | Formato | Senha |
|---|---|---|
| ACR Poker (oficial) | `acr-official-schedule` | ✅ |
| Freerolls Brasil | `freerolls-brasil` | ✅ |
| Freeroll Passwords | `labeled-posts` | ✅ |
| FreerollPasswords.com | `password-cards` | ✅ |
| Poker Freeroll Passwords | `labeled-posts` | ✅ |
| GipsyTeam | `gipsyteam` | ⚠️ (algumas sem senha) |
| World Poker Deals | `worldpokerdeals` | ⚠️ |
| AnyGamesir | `anygamesir` | ⚠️ |
| PokerDicas | `pokerdicas` | ⚠️ |
| MundoPoker | `mundopoker` | ⚠️ |
| CoinPoker Promotions | `coinpoker-promotions` | ⚠️ |
| Cardmates | `cardmates-daily` / `cardmates-weekly` | ✅ |
| PokerNews BR / EN | `pokernews` | ⚠️ |
| FreerollPass (várias salas) | `freerollpass` / `freerollpass-room` | ⚠️ |
| Torneios.Poker Suprema | `suprema-public-schedule` | ⚠️ |
| FreerollsDB | `freerollsdb` | ⚠️ |
| Freeroll.today | `freeroll-today` | ⚠️ |
| FreerollTracker | `freeroll-tracker` | ⚠️ |
| Rakeback.com | `rakeback` | ⚠️ |
| Universal Poker | `universal-poker` | ⚠️ |
| RakeTheRake | `raketherake` | ⚠️ |
| PartyPoker Round the Clock | `partypoker-hourly` | ⚠️ |

---

## 📦 Dependências

```bash
# web (Next.js)
cd web && npm install

# Discovery Engine
cd discovery-engine && npm install
```

## 💳 Formas de pagamento

O sistema atualmente suporta **uma única gateway de pagamento**:

### Asaas Payment Gateway — **Ativo**

Todas as cobranças de doação (PIX) são geradas pela Asaas através da rota `/api/donations`, que utiliza o cliente em `web/src/lib/asaas.ts`.

- Funcionamento: cobranças PIX com vencimento em 1 dia (horário de Brasília).
- O endpoint `/api/donations` retorna:
  - `chargeId` — ID da cobrança na Asaas
  - `pixCopiaECola` — código PIX para cópia e colagem
  - `qrcodeBase64` — QR Code da cobrança
  - `value` — valor da doação

Variáveis necessárias:
- `ASAAS_ACCESS_TOKEN` — Token de acesso da Asaas
- `ASAAS_API_URL` — URL da API Asaas (padrão: `https://api.asaas.com/v3`)

> **Observação:** As integrações antigas com EFI/Gerencianet (`web/src/lib/efi.ts`), LivePix (`web/src/lib/livepix.ts`) e PagBank (`web/src/lib/pagbank.ts`) são **legadas** e não são mais usadas pelo fluxo de doações. Apenas Asaas está ativo.

---

## ⚙️ GitHub Actions & CI

Dois workflows rodam agendados no GitHub Actions:

| Workflow | Gatilho | O que faz |
|---|---|---|
| `cron-scan.yml` | `*/20 * * * *` (20 min) | Roda Python + `curl_cffi`, coleta páginas públicas e chama `POST /api/cron/scan` na Vercel. Salva no Supabase e envia alertas Telegram. |
| `discovery-engine.yml` | `*/35 * * * *` (35 min) | Roda o Discovery Engine (Node.js): busca novas fontes via Brave, extrai com LLM, publica via `/api/tournaments`. |

O `cron-scan.yml` também aceita `workflow_dispatch` com opção `diagnose_telegram` para exibir chat IDs pendentes do bot.

---

## 🚢 Deploy na Vercel

1. Importe o repositório no Vercel com **Root Directory = `web`**.
2. Configure as env vars da tabela acima (painel da Vercel → Settings → Environment Variables).
3. O build é automático a cada push na `main`.
4. Cron de varredura é externo (GitHub Actions `cron-scan.yml`), não depende do Vercel Cron.

```bash
git add -A
git commit -m "feat: descrição da alteração"
git push origin main
```

---

## ✅ Testes & validação

```bash
cd web
npm install
npm test             # vitest
npm run typecheck    # tsc --noEmit
npm run build        # build de produção
```

Testes existentes:
- `web/src/lib/scraper.test.ts` — validação dos parsers de fontes
- `web/src/lib/tournament-status.test.ts` — validação de status e janelas de alerta

---

## 📄 Licença

MIT License

Copyright (c) 2026 Alfredo Gomes Pereira de Oliveira

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
