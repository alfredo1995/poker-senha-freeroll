# Senha Freeroll de Poker — Documentação Técnica

Agenda web para consultar freerolls e senhas públicas de **GGPoker, ACR, WPT Global, PokerStars, 888poker, PartyPoker, ChampionPoker, KKPoker, PokerKing, Ignition e YaPoker**, com alertas no Telegram ~10 min antes do início.

---

## 🏗️ Arquitetura

```
┌─────────────────────────────────────────────────────────────┐
│                        Vercel (web/)                        │
│  ┌──────────┐   ┌──────────────┐   ┌────────────────────┐   │
│  │ Next.js  │──▶│ /api/        │──▶│ Supabase (Postgres)│   │
│  │ App Rtr  │   │ tournaments  │   │ tournaments table  │   │
│  │ (React)  │   │ cron/scan    │   └────────────────────┘   │
│  └──────────┘   └──────┬───────┘                            │
│                        │                                    │
│                        ▼                                    │
│              ┌──────────────────┐                           │
│              │ Scrapers (cheerio)│──▶ Fontes públicas       │
│              └────────┬─────────┘                           │
│                       │                                     │
│                       ▼                                     │
│              ┌──────────────────┐                           │
│              │ Telegram Bot API │                           │
│              └──────────────────┘                           │
└─────────────────────────────────────────────────────────────┘
        ▲ cron a cada 5min (GitHub Actions)
```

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
