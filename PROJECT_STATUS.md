# Estado do SENHA FREEROLL POKER em 10 de dezembro de 2026

## Produção

- O GitHub confirmou que a Vercel publicou a correção do deploy Hobby no commit `d73049d`. O domínio oficial retornou HTTP 200 no navegador desktop e mobile. [Deploy da Vercel](https://vercel.com/alfredo-gomes-projects-e1fd16c7/senha-freeroll-poker/4rzsuZtWiW7BAe9GwCL93eW9sQeb)
- A agenda do domínio ainda usa a coleta temporária. A API pública retorna `persistenceEnabled: false` e `Unregistered API key`, e `/api/status` responde `ok: false`. A mesma aplicação executada localmente leu o projeto Supabase existente com a credencial já configurada em `web/.env.local`. [Agenda em produção](https://www.senhafreeroll.com/api/tournaments)
- A execução manual de `cron-scan.yml` chegou ao endpoint autenticado e recebeu HTTP 401 antes de verificar o Telegram. A Vercel e o ambiente `CRON_SECRET` do GitHub precisam usar a mesma credencial autorizada. A entrega de teste continua pendente. [Execução manual da coleta](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48628194915)

## Dados e validação

| Medição | Resultado observado |
|---|---|
| Fontes ativas no Supabase | 524 após os ciclos locais, 24 acima da leitura inicial |
| Fontes consultadas pelo fallback público | 91 no ciclo observado |
| Torneios no Supabase | 347, com 18 futuros e 19 visíveis na agenda local, que inclui eventos recém-iniciados |
| Senhas com formato válido | 17 na agenda persistida e 44 no fallback observado em produção |
| Consultas em `discovery_queries` | 6.109 entradas, com 101 identidades distintas antes da migração |
| Validação de atualização | Três publicações de um torneio real mantiveram o mesmo ID, uma única linha e a senha registrada |
| Hub | 21 adaptadores no catálogo. DuckDuckGo, Jina, Tavily e Exa retornaram resultados em buscas reais sem Brave |

O Discovery Engine publicou lotes reais por meio do frontend local conectado ao Supabase existente. Um ciclo encontrou 10 fontes pela busca e nove pela expansão de links. O publisher usa o registro de publicações para reenviar somente eventos novos ou atualizados. O teste com dados reais encontrou duas publicações pendentes e as concluiu sem reenviar as já registradas.

O GitHub Actions instalou e compilou o snapshot fixado do Hub. A execução manual encontrou uma credencial inválida na consulta ao Supabase. A configuração do workflow passou a usar os secrets `SUPABASE_DATA_API_URL` e `SUPABASE_DATA_API_SERVICE_ROLE_KEY`, preenchidos com a configuração existente já validada localmente. [Execução manual do Discovery](https://github.com/alfredo1995/poker-senha-freeroll/actions/runs/48630738330)

Os testes unitários, a checagem TypeScript e os builds foram executados no site e no Discovery Engine. As duas novas migrações foram executadas em PostgreSQL local com dados de validação, incluindo consolidação de duplicatas, preservação de senha e reservas de alertas separadas. O Discovery Engine tem um comando ESLint sem arquivo de configuração no repositório.

## Operação e pendências

- As credenciais e suas localizações estão documentadas no README. A credencial da Data API serviu para leitura e gravação, mas o token administrativo local do Supabase retornou HTTP 401 na API de gestão.
- As migrações `web/supabase/migrations/20261210_preserve_passwords_and_track_alerts.sql` e `discovery-engine/supabase/migrations/009_discovery_query_identity.sql` aguardam acesso administrativo ao Supabase de produção.
- O acesso administrativo à Vercel é necessário para validar as variáveis usadas pelo deploy. Depois de restabelecer a persistência e a autenticação da coleta, valide o domínio e a entrega de teste pelo workflow. A agenda exibe o aviso enquanto serve dados sem persistência.
- Nenhum plano, crédito ou serviço pago foi contratado. O GitHub executa a coleta horária e o ciclo do Discovery a cada quatro horas, sujeitos ao agendamento da plataforma. Os alertas usam a primeira execução disponível após a antecedência configurada.
