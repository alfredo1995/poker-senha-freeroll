# Freeroll Radar

Agenda web para consultar freerolls e senhas públicas de **GGPoker, ACR, WPT Global, PokerStars, 888poker e PartyPoker**, com alertas no Telegram aproximadamente 10 minutos antes do início.

## Arquitetura

- **Next.js** em `web/`, pronto para deploy na Vercel.
- **Supabase PostgreSQL** guarda torneios e evita alertas duplicados.
- **Cron da Vercel**, configurado para executar a coleta a cada minuto em `web/vercel.json`.
- **Telegram Bot API** envia mensagens com sala, horário de Brasília, premiação e senha quando publicada.
- **Coleta de fontes públicas**: páginas GGPoker/ACR/WPT/888poker/PartyPoker do Freerolls Brasil, páginas GGPoker/ACR/WPT/PokerStars/888poker do Freeroll Passwords e ACR Freeroll Passwords USA. O PokerStars não tem página de sala no Freerolls Brasil; sua fonte configurada é a página pública do Freeroll Passwords.

As fontes podem mudar, atrasar senhas ou bloquear consultas automatizadas. A agenda identifica a fonte de cada entrada, mostra quando a senha ainda não foi divulgada e permite uma atualização manual. Confirme sempre o horário, a senha e a disponibilidade no lobby da sala. Se uma fonte estiver indisponível, os erros aparecem nos logs da Vercel e os dados já salvos continuam disponíveis.

## Configuração do Supabase

1. Crie um projeto no [Supabase](https://supabase.com/).
2. No **SQL Editor**, execute [`web/supabase/schema.sql`](web/supabase/schema.sql).
3. Copie a URL do projeto e a chave `service_role` para as variáveis de ambiente da Vercel. Essa chave é secreta e não deve receber o prefixo `NEXT_PUBLIC_`.

## Configuração do Telegram

1. Crie um bot com `@BotFather` e copie o token.
2. Inicie uma conversa com o bot ou adicione-o ao grupo que receberá os avisos; configure o `TELEGRAM_CHAT_ID` correto.
3. Cadastre o token e o chat ID nas variáveis de ambiente da Vercel. Não os inclua no código ou em commits.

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
   | `NEXT_PUBLIC_SITE_URL` | URL pública principal, por exemplo `https://seu-dominio.vercel.app` |

4. Faça o deploy. O cron chama `/api/cron/scan`; a Vercel envia o `CRON_SECRET` no cabeçalho `Authorization`. Verifique se o plano da sua conta permite a frequência configurada no cron.
5. Abra o domínio publicado. A primeira carga consulta o banco; **Atualizar agora** busca as fontes imediatamente.

O título, a descrição, os metadados sociais e o conteúdo da página incluem termos de busca como **senha freeroll poker** e **senha de freeroll hoje**. Configure `NEXT_PUBLIC_SITE_URL` para gerar os links canônicos e o sitemap corretos; o arquivo `robots.txt` também disponibiliza o sitemap aos buscadores.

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
