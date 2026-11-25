# Alerta Freeroll de Poker (.NET 8 + SQLite + Docker + Google Cloud + Telegram)

Sistema leve de monitoramento contínuo para freerolls de **ACR Poker**, **GGPoker**, **WPT Global**, **PokerStars** e **PartyPoker**, com persistência idempotente em **SQLite (modo WAL)**, alertas via **Telegram** e suporte opcional ao **Remote Desktop Commander via MCP** para lobbies desktop protegidos.

## Arquitetura

- **Worker .NET 8**: `PeriodicTimer` com `HttpClient` resiliente (Polly / `Microsoft.Extensions.Http.Resilience`) e `AngleSharp` para páginas HTML.
- **SQLite WAL**: Armazena torneios descobertos e histórico de envios (`alert_deliveries`) com índice único para nunca duplicar mensagens após reinicializações.
- **Remote Desktop Commander (MCP Opcional)**: Quando `Monitor:Mcp:Enabled = true`, salas configuradas como `McpDesktop` (ou em fallback HTTP) consultam uma estação desktop via JSON-RPC 2.0 (`list_windows` + `capture_window_text`).
- **Google Cloud Free Tier**: Worker preparado para uma VM `e2-micro` com disco persistente e swap.

## Deploy no Google Cloud Free Tier

O Free Tier do Compute Engine cobre uma VM `e2-micro` não preemptiva por mês somente nas regiões `us-central1`, `us-west1` ou `us-east1`, até 30 GB-mês de disco persistente padrão e 1 GB/mês de tráfego de saída elegível da América do Norte. É necessário ter uma conta de faturamento ativa.

**Importante para manter o projeto gratuito:** o worker precisa alcançar a API do Telegram pela internet. A tabela oficial cobra US$ 0,005/h por IPv4 externo em uso numa VM padrão, e o Free Tier de IP cobre apenas 1 hora por mês por conta (aproximadamente US$ 3,60 por 30 dias com a VM sempre ligada), além de possível tráfego excedente. Portanto, `e2-micro` pode ter compute gratuito, mas este deploy contínuo não é totalmente gratuito no GCP com IPv4 público. Confira os [limites do Free Tier](https://cloud.google.com/free/docs/free-cloud-features#free-tier-usage-limits), os [preços de IP externo](https://cloud.google.com/vpc/network-pricing#external-ip-address-pricing) e configure alertas de orçamento antes de criar recursos.

1. No [Google Cloud Console](https://console.cloud.google.com/), selecione/crie um projeto e confirme o faturamento.
2. Crie uma VM Compute Engine com tipo `e2-micro`, Ubuntu 22.04/24.04, região `us-central1`, `us-west1` ou `us-east1`, e disco persistente padrão de no máximo 30 GB. Não adicione GPU nem discos ou serviços extras. A disponibilidade depende de quota e elegibilidade da conta.
3. Conecte-se à VM por SSH e copie ou clone este projeto para ela. No diretório do projeto, configure o bot do Telegram falando com `@BotFather` e obtenha o `BotToken` e o `ChatId` (por exemplo, via `@userinfobot`):
   ```bash
   cp .env.example .env
   nano .env
   ```
   Não publique nem compartilhe o `.env`; ele contém o token do bot.
4. Execute o setup na raiz do projeto:
   ```bash
   chmod +x deploy/google-cloud-setup.sh
   ./deploy/google-cloud-setup.sh
   ```
5. Confira o worker e os logs:
   ```bash
   sudo docker compose ps
   sudo docker compose logs -f freeroll-worker
   ```

O script instala Docker quando necessário, ativa swap para reduzir o risco de falta de memória durante o build e inicia o worker com Docker Compose. O volume `./data` mantém o SQLite no disco persistente da VM.

## Usando o Remote Desktop Commander via MCP (Opcional)

Lobbies desktop como **GGPoker** e **WPT Global** não expõem APIs públicas abertas. Para monitorá-los automaticamente:
1. Rode o servidor **Remote Desktop Commander MCP** em um PC Windows/Linux com os lobbies abertos (conectado via Tailscale/WireGuard à VM Google Cloud).
2. Mantenha `Monitor:Mcp:Enabled = true` e aponte `Monitor__Mcp__Endpoint` para o IP privado da rede mesh.
3. Caso não utilize MCP, altere `Monitor:Mcp:Enabled` para `false` e o worker continuará operando via feeds HTTP sem erros.
