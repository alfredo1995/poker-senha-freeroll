# Senha Freeroll de Poker

Agenda web para consultar freerolls e senhas pÃºblicas de **GGPoker, ACR, WPT Global, PokerStars, 888poker, PartyPoker, ChampionPoker, KKPoker, PokerKing, Ignition e YaPoker**, com alertas no Telegram aproximadamente 10 minutos antes do inÃ­cio.

## Arquitetura

- **Next.js** em `web/`, pronto para deploy na Vercel.
- **Supabase PostgreSQL** guarda torneios e evita alertas duplicados.
- **Telegram Bot API** envia mensagens com sala, horÃ¡rio de BrasÃ­lia, premiaÃ§Ã£o e senha quando publicada.
- **Coleta de fontes pÃºblicas**: fontes oficiais e agregadores pÃºblicos. BetOnline e TigerGaming usam suas pÃ¡ginas dedicadas do FreerollPass; YaPoker tambÃ©m usa uma pÃ¡gina dedicada. O FreerollTracker complementa as salas que identifica. Ignition e outras salas sÃ³ aparecem quando uma fonte identifica a sala e publica dados de torneio e senha; requisitos de ticket, depÃ³sito ou elegibilidade continuam indicados pela fonte.
- O agregador [Poker Freeroll Passwords](https://freerollpasswords.com/) tambÃ©m Ã© consultado para salas compatÃ­veis; a senha sÃ³ Ã© exibida quando a fonte a publica.
- Os cards usam Ã­cones de marca locais em `web/public/rooms/` para identificar visualmente cada sala.

As fontes podem mudar, atrasar senhas ou bloquear consultas automatizadas. A agenda identifica a fonte de cada entrada, mostra quando a senha ainda nÃ£o foi divulgada e permite uma atualizaÃ§Ã£o manual. Quando a senha for publicada para o mesmo torneio, a coleta atualiza o registro pendente. Confirme sempre o horÃ¡rio, a senha e a disponibilidade no lobby da sala. Se uma fonte estiver indisponÃ­vel, os erros aparecem nos logs da Vercel e os dados jÃ¡ salvos continuam disponÃ­veis. Sem Supabase configurado, a agenda busca as fontes diretamente e informa que os dados sÃ£o temporÃ¡rios.

## ConfiguraÃ§Ã£o do Supabase

1. Crie um projeto no [Supabase](https://supabase.com/).
2. No **SQL Editor**, execute [`web/supabase/schema.sql`](web/supabase/schema.sql).
   Em um projeto que jÃƒÂ¡ usa o schema anterior, execute [`web/supabase/migrations/20261129_add_betonline_tigergaming.sql`](web/supabase/migrations/20261129_add_betonline_tigergaming.sql) para permitir as novas salas.
3. Copie a URL do projeto e a chave `service_role` para as variÃ¡veis de ambiente da Vercel. Essa chave Ã© secreta e nÃ£o deve receber o prefixo `NEXT_PUBLIC_`.

## ConfiguraÃ§Ã£o do Telegram

1. Crie um bot com `@BotFather` e copie o token.
2. Inicie uma conversa com o bot ou adicione-o ao grupo que receberÃ¡ os avisos; configure o `TELEGRAM_CHAT_ID` correto.
3. Cadastre o token e o chat ID nas variÃ¡veis de ambiente da Vercel. NÃ£o os inclua no cÃ³digo ou em commits.

O botÃ£o Telegram da pÃ¡gina abre `@SenhaFreerollPokerBot`; ele nÃ£o inscreve visitantes automaticamente nos alertas. O envio continua dependendo do `TELEGRAM_CHAT_ID` configurado no servidor.

## Deploy na Vercel

1. Importe este repositÃ³rio na [Vercel](https://vercel.com/).
2. Defina **Root Directory** como `web` e mantenha o framework Next.js detectado automaticamente.
3. Cadastre estas variÃ¡veis em **Project Settings â†’ Environment Variables**:

   | VariÃ¡vel | Valor |
   | --- | --- |
   | `SUPABASE_URL` | URL do projeto Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | Chave secreta `service_role` do Supabase |
   | `TELEGRAM_BOT_TOKEN` | Token criado no BotFather |
   | `TELEGRAM_CHAT_ID` | UsuÃ¡rio, grupo ou canal de destino |
   | `CRON_SECRET` | Segredo aleatÃ³rio longo para proteger o endpoint agendado |
   | `ALERT_LEAD_MINUTES` | `10` |
   | `NEXT_PUBLIC_SITE_URL` | `https://senha-freeroll-poker.vercel.app` |

4. No GitHub, em **Settings â†’ Environments**, crie ou configure o ambiente `CRON_SECRET` e adicione nele um segredo tambÃ©m chamado `CRON_SECRET`, com o mesmo valor configurado na Vercel. Se nÃ£o guardou esse valor, substitua-o nas duas plataformas e faÃ§a novo deploy.
5. O workflow [cron-scan.yml](.github/workflows/cron-scan.yml) chama `/api/cron/scan` a cada cinco minutos. O agendamento do plano Vercel Hobby Ã© no mÃ¡ximo diÃ¡rio, entÃ£o os alertas usam o GitHub Actions; os horÃ¡rios do GitHub podem sofrer atrasos e nÃ£o sÃ£o garantidos ao minuto.
6. Abra o domÃ­nio publicado. A primeira carga consulta o banco; **Atualizar agora** busca as fontes imediatamente.

O tÃ­tulo, a descriÃ§Ã£o, os metadados sociais, o sitemap e o conteÃºdo usam o domÃ­nio `https://senha-freeroll-poker.vercel.app` e termos de busca como **senha freeroll poker** e **senha de freeroll hoje**. ApÃ³s publicar, cadastre o domÃ­nio e envie `/sitemap.xml` pelo Google Search Console; a indexaÃ§Ã£o depende do Google e nÃ£o Ã© imediata.

Para desenvolvimento local, copie `web/.env.local.example` para `web/.env.local`, preencha os mesmos valores e execute:

```bash
cd web
npm install
npm run dev
```

ValidaÃ§Ã£o local:

```bash
npm test
npm run typecheck
npm run build
```

O worker .NET e os arquivos Docker/Oracle que jÃ¡ existiam no repositÃ³rio nÃ£o fazem parte do deploy Vercel; a aplicaÃ§Ã£o web ativa fica em `web/`.


## Stack e arquitetura técnica

### Frontend (`web/`)
- **Next.js 16** (App Router) + **React 19** + **TypeScript 5.9**, deploy na Vercel (Root Directory `web`).
- **Supabase JS** e **cheerio** para leitura/escrita e parsing HTML das fontes.
- Rotas de API: `/api/tournaments` e `/api/cron/scan`.
- Testes com **Vitest**, typecheck com `tsc --noEmit`.

### Backend de dados
- **Supabase PostgreSQL** (`web/supabase/schema.sql`, migração `20261129_add_betonline_tigergaming.sql`).
- Sem Supabase, a agenda consulta as fontes diretamente (dados temporários).

### Coleta e alertas
- Scrapers em `web/src/lib/scraper.ts`; status em `tournament-status.ts`; Telegram em `telegram.ts`.
- Cron a cada 5 min via GitHub Actions (`.github/workflows/cron-scan.yml`); alertas ~10 min antes.

### Worker legado (.NET)
- `src/PokerFreerollAlert.Worker`: .NET 8 Worker, EF Core SQLite, AngleSharp, Telegram.Bot 22.x. Não usado no deploy Vercel.

### Infraestrutura
- Docker (`Dockerfile`, `docker-compose.yml`), Vercel (`vercel.json`), GitHub Actions para cron.
