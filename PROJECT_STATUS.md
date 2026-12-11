# SENHA FREEROLL POKER em produção

Validação de 10 de dezembro de 2026, no horário de Brasília.

## Persistência e publicação

- A Vercel passou a usar o par de URL e chave da Data API que já funcionava localmente. `SUPABASE_DATA_API_URL` e `SUPABASE_DATA_API_SERVICE_ROLE_KEY` estão configuradas no projeto de produção e no ambiente do Discovery. As APIs de produção confirmaram `ok: true` e `persistenceEnabled: true`. [Site](https://www.senhafreeroll.com) · [Status](https://www.senhafreeroll.com/api/status) · [Agenda](https://www.senhafreeroll.com/api/tournaments)
- Os 277 torneios da captura correspondem ao fallback de fontes públicas identificado por `persistenceEnabled: false` e `Unregistered API key`. O frontend agora lê a agenda do Supabase no domínio oficial.
- A consulta não autenticada à API de Actions devolvia 404 para o repositório privado. A credencial existente do GitHub autenticou a consulta dos logs e os disparos manuais. [Automações](https://github.com/alfredo1995/poker-senha-freeroll/actions)
- O primeiro ciclo autenticado publicou oito torneios com zero falhas. Os oito foram encontrados na API pública da agenda. Dois reenvios concorrentes de um evento real mantiveram o mesmo ID, uma linha no banco e a senha. [Discovery com oito publicações](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48693477957)

## Banco e agenda

| Medição | Resultado observado |
|---|---|
| Supabase | 594 torneios gravados em leitura após a coleta e 561 fontes ativas |
| Agenda pública | 260 torneios visíveis e 27 com código de senha na validação desktop e mobile |
| Filtro **Com senha** | 177 cartões, incluindo 150 identificados como **Freeroll aberto** |
| Consultas do Discovery | 101 identidades após a migração `009`, com 6.008 redundâncias consolidadas e backup das 6.109 linhas originais fora do Git |
| Torneios de mesma sala, nome e início | Sete linhas redundantes removidas da agenda. As linhas originais e seus alertas estão arquivados em `freeroll_archive.tournament_duplicates`. O índice único está ativo. |
| Hub | 21 adaptadores na revisão `e073f5f`. DuckDuckGo, Jina, Tavily e Exa retornaram resultados em buscas reais. |

As migrações de produção habilitaram a proteção de senha em escritas concorrentes, o controle de entrega com senha e a unicidade das consultas e dos torneios. A data do torneio faz parte da identidade. A migração escolhe a entrada com senha disponível e usa a mais recente quando as evidências têm a mesma prioridade.

## Operação na nuvem

- A coleta manual importou 28 registros de cinco páginas pelo coletor adicional. A etapa principal coletou 270, gravou 264 identidades e terminou sem erros de entrega. [Coleta em produção](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48694391532)
- A reexecução após as migrações encontrou nove novas fontes e confirmou que o publisher tinha processado todas as entradas elegíveis. Cinco fontes bloquearam o crawler naquele ciclo. [Discovery após as migrações](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48694394668)
- O bot e o canal responderam ao diagnóstico. O Telegram confirmou uma única mensagem identificada como teste, com ID `59`. As verificações seguintes usaram diagnóstico sem repetir o teste.
- Os workflows usam runners Linux e cache de dependências para reduzir o consumo de minutos. O agendamento do GitHub é aproximado e separado da antecedência configurada para o lembrete. Nenhum plano, crédito ou serviço pago foi contratado.

## Testes

102 testes do site e 40 do Discovery, builds e checagens TypeScript concluídos. As migrações foram exercitadas em PostgreSQL local e verificadas por consulta de catálogo no Supabase após aplicação. O comando ESLint do Discovery existe, com configuração ausente no repositório. A validação em Chromium desktop e mobile confirmou a persistência, o filtro de senha, a ausência do aviso temporário e zero erros de página.

As configurações e os comandos locais estão no [README](./README.md). A associação da CLI da Vercel ao projeto fica no diretório ignorado `.vercel`.
