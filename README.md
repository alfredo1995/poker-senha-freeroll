# Senha Freeroll de Poker

Agenda web para consultar freerolls e senhas públicas de **GGPoker, ACR, WPT Global, PokerStars, 888poker, PartyPoker, ChampionPoker, KKPoker e PokerKing**, com alertas no Telegram aproximadamente 10 minutos antes do início.

## Arquitetura

- **Next.js** em `web/`, pronto para deploy na Vercel.
- **Supabase PostgreSQL** guarda torneios e evita alertas duplicados.
- **Telegram Bot API** envia mensagens com sala, horário de Brasília, premiação e senha quando publicada.
- **Coleta de fontes públicas**: além das fontes oficiais e regionais já existentes, a aplicação consulta páginas de PokerKing no FreerollPass e no Freeroll.today e usa a grade atualizada do FreerollTracker como fonte adicional de horários e senhas publicados. ChampionPoker e KKPoker também são salas aceitas pelo catálogo e pelos agregadores genéricos quando estes as identificam. Senhas de torneios restritos a convite, clube ou conta afiliada só entram quando a fonte as publica publicamente; anúncios oficiais da KKPoker podem oferecer tickets de freeroll sem senha, mas não significam que a inscrição seja aberta a todos.
- O agregador [Poker Freeroll Passwords](https://freerollpasswords.com/) também é consultado para salas compatíveis; a senha só é exibida quando a fonte a publica.
- Os cards usam ícones de marca locais em `web/public/rooms/` para identificar visualmente cada sala.

As fontes podem mudar, atrasar senhas ou bloquear consultas automatizadas. A agenda identifica a fonte de cada entrada, mostra quando a senha ainda não foi divulgada e permite uma atualização manual. Quando a senha for publicada para o mesmo torneio, a coleta atualiza o registro pendente. Confirme sempre o horário, a senha e a disponibilidade no lobby da sala. Se uma fonte estiver indisponível, os erros aparecem nos logs da Vercel e os dados já salvos continuam disponíveis. Sem Supabase configurado, a agenda busca as fontes diretamente e informa que os dados são temporários.

## Configuração do Supabase

1. Crie um projeto no [Supabase](https://supabase.com/).
2. No **SQL Editor**, execute [`web/supabase/schema.sql`](web/supabase/schema.sql).
   Em um projeto que jÃ¡ usa o schema anterior, execute [`web/supabase/migrations/20261129_add_extra_poker_rooms.sql`](web/supabase/migrations/20261129_add_extra_poker_rooms.sql) para permitir as novas salas.
3. Copie a URL do projeto e a chave `service_role` para as variáveis de ambiente da Vercel. Essa chave é secreta e não deve receber o prefixo `NEXT_PUBLIC_`.

## Configuração do Telegram

1. Crie um bot com `@BotFather` e copie o token.
2. Inicie uma conversa com o bot ou adicione-o ao grupo que receberá os avisos; configure o `TELEGRAM_CHAT_ID` correto.
3. Cadastre o token e o chat ID nas variáveis de ambiente da Vercel. Não os inclua no código ou em commits.

O botão Telegram da página abre `@SenhaFreerollPokerBot`; ele não inscreve visitantes automaticamente nos alertas. O envio continua dependendo do `TELEGRAM_CHAT_ID` configurado no servidor.

## Deploy na Vercel

1. Importe este repositório na [Vercel](https://vercel.com/).
2. Defina **Root Directory** como `web` e mantenha o framework Next.js detectado automaticamente.
3. Cadastre estas variáveis em **Project Settings → Environment Variables**:

   | Variável | Valor |
   | --- | --- |
   | `SUPABASE_URL` | URL do projeto Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | Chave secreta `service_role` do Supabase |
   | `TELEGRAM_BOT_TOKEN` | Token criado no BotFather |
   | `TELEGRAM_CHAT_ID` | Usuário, grupo ou canal de destino |
   | `CRON_SECRET` | Segredo aleatório longo para proteger o endpoint agendado |
   | `ALERT_LEAD_MINUTES` | `10` |
   | `NEXT_PUBLIC_SITE_URL` | `https://senha-freeroll-poker.vercel.app` |

4. No GitHub, em **Settings → Environments**, crie ou configure o ambiente `CRON_SECRET` e adicione nele um segredo também chamado `CRON_SECRET`, com o mesmo valor configurado na Vercel. Se não guardou esse valor, substitua-o nas duas plataformas e faça novo deploy.
5. O workflow [cron-scan.yml](.github/workflows/cron-scan.yml) chama `/api/cron/scan` a cada cinco minutos. O agendamento do plano Vercel Hobby é no máximo diário, então os alertas usam o GitHub Actions; os horários do GitHub podem sofrer atrasos e não são garantidos ao minuto.
6. Abra o domínio publicado. A primeira carga consulta o banco; **Atualizar agora** busca as fontes imediatamente.

O título, a descrição, os metadados sociais, o sitemap e o conteúdo usam o domínio `https://senha-freeroll-poker.vercel.app` e termos de busca como **senha freeroll poker** e **senha de freeroll hoje**. Após publicar, cadastre o domínio e envie `/sitemap.xml` pelo Google Search Console; a indexação depende do Google e não é imediata.

Para desenvolvimento local, copie `web/.env.local.example` para `web/.env.local`, preencha os mesmos valores e execute:

```bash
cd web
npm install
npm run dev
```

Validação local:

```bash
npm test
npm run typecheck
npm run build
```

O worker .NET e os arquivos Docker/Oracle que já existiam no repositório não fazem parte do deploy Vercel; a aplicação web ativa fica em `web/`.
