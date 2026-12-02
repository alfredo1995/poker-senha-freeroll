# Senha Freeroll de Poker — Documentação Técnica

Agenda web para consultar freerolls e senhas públicas de **GGPoker, ACR, WPT Global, PokerStars, 888poker, PartyPoker, ChampionPoker, KKPoker, PokerKing, Ignition e YaPoker**, com alertas no Telegram ~10 min antes do início.

---

## 🏗️ Arquitetura

```mermaid
flowchart TD
    %% External triggers
    GH((🔄 GitHub Actions<br/>cron-scan.yml • discovery-engine.yml))
    
    %% Main site on Vercel
    subgraph Vercel["☁️ Vercel — web/ (Next.js 16)"]
        direction TB
        UI["🌐 Frontend<br/>Next.js App Router + React 19"]
        API["🔌 API Routes<br/>/api/tournaments • /api/cron/scan • /api/donations"]
        SCRAP["🕷️ Scrapers<br/>cheerio • curl_cffi"]
        TG["📬 Telegram Bot API<br/>alertas ~10 min antes"]
    end
    
    %% Discovery Engine
    subgraph Discovery["🔍 Discovery Engine<br/>discovery-engine/"]
        direction TB
        BRAVE["🔎 Brave Search API<br/>novas fontes"]
        CRAWL["🕸️ Crawler<br/>Node.js + Playwright/Python"]
        LLM["🧠 Groq LLM<br/>qwen/qwen3.8-27b → JSON"]
        BULL["⚙️ BullMQ + Redis<br/>filas e workers"]
        PUB["📤 Publisher<br/>HTTP API → site"]
    end
    
    %% Data layer
    subgraph Data["🗄️ Dados"]
        SUPABASE[("PostgreSQL<br/>Supabase<br/>tournaments • alert_deliveries")]
        REDIS[("Upstash Redis<br/>cache • dedup • rate limit")]
    end
    
    %% External web
    WEB["🌐 Fontes públicas de poker"]
    
    %% Flows — Discovery cycle (orange highlight)
    GH -.->|discovery cycle| Discovery
    GH -.->|cron scan| SCRAP
    
    BRAVE --> CRAWL
    CRAWL --> LLM
    LLM --> BULL
    BULL --> PUB
    PUB -->|POST /api/tournaments| API
    
    %% Main site flows
    UI --> API
    API --> SUPABASE
    SCRAP -->|POST /api/cron/scan| API
    SCRAP -->|fetch| WEB
    API --> TG
    
    %% Data connections
    SUPABASE <--> REDIS
    API <--> REDIS
    
    %% Styling — clean professional palette
    classDef vercel fill:#f0f7ff,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef discovery fill:#fffbeb,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef data fill:#f0fdf4,stroke:#059669,stroke-width:2px,color:#14532d
    classDef external fill:#faf5ff,stroke:#7c3aed,stroke-width:2px,color:#5b21b6
    classDef trigger fill:#f1f5f9,stroke:#475569,stroke-width:2px,color:#334155
    
    class UI,API,SCRAP,TG vercel
    class BRAVE,CRAWL,LLM,BULL,PUB discovery
    class SUPABASE,REDIS data
    class WEB external
    class GH trigger
    
    linkStyle default stroke-width:2px,fill:none,stroke:#94a3b8
    linkStyle 0,1 stroke:#d97706,stroke-width:3px,stroke-dasharray: 5 5
    linkStyle 7 stroke:#2563eb,stroke-width:3px
```

### Como os dados fluem

1. **GitHub Actions** dispara dois workflows agendados: `cron-scan.yml` (a cada 20 min) e `discovery-engine.yml` (a cada 35 min).
2. **Cron Scan**: Python + `curl_cffi` baixa páginas públicas de freerolls e envia para a API do Vercel, que grava no Supabase e dispara alertas no Telegram.
3. **Discovery Engine**: Brave Search API encontra novas fontes → crawler extrai conteúdo → Groq LLM estrutura os dados em JSON → BullMQ gerencia a fila → publicação via API para o site principal.
4. **Frontend (Next.js na Vercel)** consome os dados do Supabase e exibe a agenda de freerolls para o usuário.
5. **Upstash Redis** armazena cache, controle de deduplicação e rate limiting.

---

## 🧰 Stack & Tecnologias

### Frontend (`web/`)
| Tecnologia | Versão | Uso |
|---|---|---|
| Next.js | 16.4 | App Router, SSR/SSG |
| React | 19.2 | UI |
| TypeScript | 5.9 | Tipagem |
| Supabase JS | 2.119 | Cliente Postgres |
| cheerio | 1.2 | Parsing HTML das fontes |

### Backend de dados
- **Supabase PostgreSQL** — tabela `tournaments`, evita alertas duplicados.
- Schema: `web/supabase/schema.sql` + migração `20261129_add_betonline_tigergaming.sql`.

### Coleta & Alertas
- Scrapers em `web/src/lib/scraper.ts`.
- Status em `web/src/lib/tournament-status.ts`.
- Telegram em `web/src/lib/telegram.ts`.

### Worker legado (.NET)
- `src/PokerFreerollAlert.Worker` — .NET 8, EF Core SQLite, AngleSharp, Telegram.Bot 22.x. Não usado no deploy Vercel.

### Infra
- Vercel (deploy), GitHub Actions (cron), Docker (legado).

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
| **Docker** | Containeriza o worker legado .NET e serviços do Discovery Engine. |
| **.NET 8 / EF Core SQLite** | Worker legado (não usado no deploy Vercel, mantido como alternativa no repositório). |
| **Vitest** | Framework de testes unitários da aplicação web (`web/`). |
| **Telegram Bot API** | Envio programático de alertas de freerolls via bot do Telegram. |

---

## ☁️ Plataforma Cloud-Native — Eventos e Agendamentos

O sistema é uma **plataforma cloud-native orientada a eventos e agendamentos**, construída com os seguintes componentes:

- **Python (`curl_cffi`)**: crawlers e discovery engine rodando no GitHub Actions, realizando requisições HTTP com impersonation de navegador (Chrome) para contornar proteções anti-bot como Cloudflare; suporta `PROXY_URL` opcional.
- **TypeScript / Node.js / Next.js na Vercel**: aplicação web, rotas/API e interface do usuário entregues na nuvem.
- **PostgreSQL no Supabase**: banco de dados relacional persistente para fontes, documentos, torneios e senhas.
- **Upstash Redis**: camada rápida de cache, controle de estado/fila, limitação de taxa e deduplicação.
- **GitHub Actions**: orquestração de workflows agendados (`cron-scan.yml` a cada 20 min e `discovery-engine.yml` a cada 35 min), sem depender de máquina local.
- **Brave Search API**: busca de novas páginas e fontes na web para alimentar o motor de descoberta.
- **Groq LLM (`qwen/qwen3.8-27b`)**: leitura de conteúdo extraído das páginas e estruturação das informações/senhas em formato JSON.
- **Telegram**: envio de alertas automáticos com freerolls e senhas encontrados (~10 min antes do início).

### Padrões Arquiteturais

O sistema é estruturado com os seguintes padrões de projeto:

| Padrão | Descrição |
|---|---|
| **Pipeline** | Fluxo de processamento em etapas: descoberta (Brave Search) → crawler (Python/curl_cffi ou Playwright) → extração (Groq LLM ou parser determinístico) → publicação (API → site) → alerta (Telegram). |
| **Producer** | GitHub Actions e scrapers produzem eventos de varredura e descoberta que alimentam filas e workers. |
| **Circuit Breaker / Cooldown & Quarantine** | Fontes com falhas recorrentes são temporariamente desativadas ou colocadas em quarentena, evitando sobrecarga e spam de erros. |
| **Adapter / Strategy** | Cada fonte de dados tem seu adaptador/estrategia de scraping e parsing, permitindo adicionar ou trocar fontes sem alterar o núcleo do sistema. |

---

## 📂 Estrutura do código

```
web/
├── src/
│   ├── app/              # Next.js App Router (page, layout, api/*)
│   ├── lib/              # scraper, supabase, telegram, types, status
│   └── public/rooms/     # ícones de salas
├── supabase/             # schema + migrations
├── package.json
└── vercel.json
src/PokerFreerollAlert.Worker/  # worker .NET legado
.github/workflows/cron-scan.yml  # cron 5min
```

---

## 🗄️ Banco de dados

Tabela `tournaments` (Supabase). Campos principais: sala, nome, horário, premiação, senha, fonte, status de alerta. Sem Supabase configurado, a agenda consulta as fontes diretamente (dados temporários).

---

## 🚀 Comandos para iniciar

### Desenvolvimento local
```bash
cd web
npm install
npm run dev          # http://localhost:3000
```

### Validação
```bash
npm test             # vitest
npm run typecheck    # tsc --noEmit
npm run build        # build de produção
```

### Worker .NET (legado)
```bash
cd src/PokerFreerollAlert.Worker
dotnet run
```

---

## 🔐 Variáveis de ambiente

| Variável | Descrição |
|---|---|
| `SUPABASE_URL` | URL do projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave service_role (secreta) |
| `TELEGRAM_BOT_TOKEN` | Token do BotFather |
| `TELEGRAM_CHAT_ID` | Destino dos alertas |
| `CRON_SECRET` | Segredo do endpoint cron |
| `ALERT_LEAD_MINUTES` | `10` |
| `NEXT_PUBLIC_SITE_URL` | `https://senha-freeroll-poker.vercel.app` |

---

## 🤖 IA trabalhando no projeto

Estamos trabalhando em conjunto as IAs para manter o projeto com custo otimizado e fallback confiável:

### 1. Kilo Code → Groq Code (gratuito, renovação por cota)
- Uso diário gratuito com renovação horária (200/h) e diária (200K/dia).
- Ideal para tarefas cotidianas de código, geração de scrapers e ajustes de UI.

### 2. Fallback infinito — Deep Code / Ollama local (offline, custo zero)
- Rede de segurança quando as cotas gratuitas acabam.
- Roda localmente na **RX 580 (8 GB VRAM)** via Ollama.
- Modelos disponíveis: `ollama/deepseek-v2:latest`, `qwen3.5:9b`, `deepseek-v4.1-flash:cloud`.
- Garanta Ollama rodando: `ollama serve` e modelo baixado: `ollama pull deepseek-v2`
- Configuração em `kilo.json` (raiz) apontando para `http://localhost:11434/v1`.

### 3. Orçamentos mensais (pago, reserva para tarefas pesadas)
- Pipeline: **GitHub → Codex → Antigravity → Cline**
- Usado para depuração complexa, contextos longos e refatorações de maior impacto.

> Dica: troque o modelo via `/models` no Kilo e Deep Code conforme a necessidade da tarefa.

## 🔍 Fontes Já Implementadas no Codebase

O seu projeto já possui scrapers para a maioria dessas fontes:

| Fonte | Status | URL no Codebase |
|---|---|---|
| **Freerolls Brasil** | ✅ Implementado | `https://freerollsbrasil.com.br/salas/` |
| **Freeroll Passwords** | ✅ Implementado | `https://freeroll-password.com/ggpoker/` |
| **GipsyTeam** | ✅ Implementado | `web/src/lib/scraper.ts → parseGipsyTeam` |
| **World Poker Deals** | ✅ Implementado | `web/src/lib/scraper.ts → parseWorldPokerDeals` |
| **AnyGamesir** | ✅ Implementado | `web/src/lib/scraper.ts → parseAnyGamesir` |
| **MundoPoker** | ✅ Implementado | `web/src/lib/scraper.ts → parseMundoPoker` |
| **Cardmates** | ✅ Implementado | `web/src/lib/scraper.ts → parseCardmatesDaily/Weekly` |
| **PokerNews** | ✅ Implementado | Formato `pokernews` no types |
| **Partypoker** | ✅ Implementado | `parsePartyPokerHourly` |
| **ACR** | ✅ Implementado | `ACR Poker (oficial)` |
| **Freerollpass** | ✅ Implementado | `freerollpass format` |
| **PokerFreerollPasswords** | ✅ Implementado | `parsePokerFreerollPasswords` |

---

## 📦 Dependências

```bash
# web
npm install
# worker
dotnet restore
```

## 💳 Formas de Pagamento

O sistema atualmente suporta duas gateways de pagamento:

### 1. PIX (via EFI/Gerencianet) - **Ativo**
- Funcionamento: Cobranças PIX através da infraestrutura financeira brasileira (Gerencianet)
- Variáveis de ambiente necessárias (em `.env`):
  - `EFI_CLIENT_ID` - Client ID da Gerencianet
  - `EFI_CLIENT_SECRET` - Client Secret da Gerencianet
  - `EFI_API_URL` - URL da API (padrão: `https://api.gerencianet.com.br/v2`)
  - `EFI_SANDBOX` - `true` para ambiente de testes, `false` para produção
- O endpoint `/api/donations` cria cobranças PIX e retorna:
  - `pixCopiaECola` - Chave PIX para cópia e colagem
  - `qrcodeBase64` - QR code da cobrança
  - `txid` - ID da transação

### 2. Asaas Payment Gateway - **Configuração pendente**
- Para ativar, preencha as variáveis de ambiente no arquivo `.env`:
  - `ASAAS_ACCESS_TOKEN` - Token de acesso da Asaas
  - `ASAAS_API_URL` - URL da API Asaas (padrão: `https://api.asaas.com/v3`)
- O código em `web/src/lib/asaas.ts` implementa o cliente Asaas
- Útil para cobranças de assinaturas e pagamentos com cartão

> **Observação:** O fluxo atual de doações usa PIX via EFI/Gerencianet. A Asaas pode ser adicionada como gateway alternativo quando necessário.

---

## 🚢 Deploy & Push

1. Importe no Vercel, Root Directory = `web`.
2. Configure as env vars (tabela acima).
3. Cron via GitHub Actions (`.github/workflows/cron-scan.yml`) a cada 5 min.
4. Commit/push após cada tarefa concluída:

```bash
git add -A
git commit -m "feat: descrição"
git push origin main
```

---

## ✅ Verificação final

```bash
cd web && npm test && npm run typecheck && npm run build
```
