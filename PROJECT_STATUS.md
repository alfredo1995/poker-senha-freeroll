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
| Supabase | 619 torneios gravados, 571 fontes ativas e 350 fontes já monitoradas na leitura após o deploy |
| Agenda pública | 285 torneios visíveis com 43 códigos de senha na leitura após o deploy |
| Filtro **Com senha** | 177 cartões, incluindo 150 identificados como **Freeroll aberto** |
| Consultas do Discovery | 101 identidades após a migração `009`, com 6.008 redundâncias consolidadas e backup das 6.109 linhas originais fora do Git |
| Torneios de mesma sala, nome e início | Sete linhas redundantes removidas da agenda. As linhas originais e seus alertas estão arquivados em `freeroll_archive.tournament_duplicates`. O índice único está ativo. |
| Hub | 21 adaptadores na revisão `e073f5f`. DuckDuckGo, Jina, Tavily e Exa retornaram resultados em buscas reais. |

As migrações de produção habilitaram a proteção de senha em escritas concorrentes, o controle de entrega com senha e a unicidade das consultas e dos torneios. A data do torneio faz parte da identidade. A migração escolhe a entrada com senha disponível e usa a mais recente quando as evidências têm a mesma prioridade.

## Operação na nuvem

- A coleta manual gravou 264 identidades. A reexecução importou 28 registros pelo coletor adicional, gravou 283 identidades na etapa principal e teve zero envios repetidos e zero falhas de Telegram. [Primeira coleta](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48694391532) · [Reexecução](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48695152046)
- A última reexecução do Discovery completou quatro buscas e cinco crawls. A fila de publicação ficou vazia após as oito entregas do primeiro ciclo autenticado. [Discovery reexecutado](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48695155937)
- O bot e o canal responderam ao diagnóstico. O Telegram confirmou uma única mensagem identificada como teste, com ID `59`. As verificações seguintes usaram diagnóstico sem repetir o teste.
- O Supabase Cron verifica os lembretes a cada minuto quando há torneios próximos. A antecedência confirmada na Vercel é de 10 minutos. Os workflows usam runners Linux e cache de dependências para reduzir o consumo de minutos. Nenhum plano, crédito ou serviço pago foi contratado.

## Testes

102 testes do site e 40 do Discovery, builds e checagens TypeScript concluídos. As migrações foram exercitadas em PostgreSQL local e verificadas por consulta de catálogo no Supabase após aplicação. O comando ESLint do Discovery existe, com configuração ausente no repositório. A validação em Chromium desktop e mobile confirmou a persistência, o filtro de senha, a ausência do aviso temporário e zero erros de página.

As configurações e os comandos locais estão no [README](./README.md). A associação da CLI da Vercel ao projeto fica no diretório ignorado `.vercel`.

## Verificação de 11 de dezembro de 2026

- O domínio oficial respondeu HTTP 200. A API de status reportou 634 torneios gravados e 584 fontes ativas. A API da agenda confirmou persistência ativa e retornou 274 torneios públicos.
- Os dois workflows estavam ativos na API autenticada do GitHub. A configuração agenda a coleta a cada hora, com varredura adicional a cada três horas, e o Discovery a cada quatro horas.
- A execução completa passou em 102 testes web e 40 do Discovery. O registro anterior de 76 aprovados era da suíte do scraper. As cinco suítes restantes somam 26 testes.
- A correção da agenda restaura a data de Brasília, trata torneios sem horário definido e limita a classificação automática do CoinPoker à série Level Up. O scraper usa o histórico recente para associar nomes e exige uma fonte da edição atual para propagar a senha.

A migração `20261211030000_tournament_schedule_evidence.sql` foi aplicada no projeto Supabase que serve o domínio oficial. A consulta de catálogo confirmou o índice de torneios sem horário, e a leitura de produção voltou a informar persistência ativa. A coleta reexecutada com sucesso elevou o total para 654 torneios. A leitura do banco contou 364 fontes já verificadas e 101 consultas de descoberta. O Telegram confirmou a mensagem de teste 99. [Coleta](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48734451197) · [Telegram](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48734025622)

O ciclo de Discovery concluiu quatro tentativas de busca, com três falhas de provedor, e visitou cinco páginas sem falhas de crawling. O limite de saída do LLM também gerou HTTP 429. O workflow passou a solicitar até 500 tokens de saída por extração para reduzir esse limite solicitado. [Ciclo](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48734029059)
