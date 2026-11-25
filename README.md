# Alerta Freeroll de Poker (.NET 8 + SQLite + Docker + Oracle Cloud + Telegram)

Sistema leve de monitoramento contínuo para freerolls de **ACR Poker**, **GGPoker**, **WPT Global**, **PokerStars** e **PartyPoker**, com persistência idempotente em **SQLite (modo WAL)**, alertas via **Telegram** e suporte opcional ao **Remote Desktop Commander via MCP** para lobbies desktop protegidos.

## Arquitetura

- **Worker .NET 8**: `PeriodicTimer` com `HttpClient` resiliente (Polly / `Microsoft.Extensions.Http.Resilience`) e `AngleSharp` para páginas HTML.
- **SQLite WAL**: Armazena torneios descobertos e histórico de envios (`alert_deliveries`) com índice único para nunca duplicar mensagens após reinicializações.
- **Remote Desktop Commander (MCP Opcional)**: Quando `Monitor:Mcp:Enabled = true`, salas configuradas como `McpDesktop` (ou em fallback HTTP) consultam uma estação desktop via JSON-RPC 2.0 (`list_windows` + `capture_window_text`).
- **Oracle Cloud Always Free**: Worker preparado para uma VM `VM.Standard.E2.1.Micro` com disco persistente e swap.

## Deploy no Oracle Cloud Always Free

Na oferta Always Free, cada tenancy pode usar até duas VMs `VM.Standard.E2.1.Micro` (AMD, 1 GB de RAM cada) ou os limites gratuitos da forma Ampere A1, além de armazenamento em bloco dentro da quota. A E2.1.Micro inclui uma VNIC com endereço IPv4 público. Crie os recursos na home region e confira que cada recurso está marcado **Always Free-eligible** antes de provisioná-lo.

**Para evitar cobranças:** selecione apenas imagens e recursos marcados Always Free, mantenha armazenamento dentro da quota gratuita e não crie recursos adicionais pagos. A Oracle exige um método de pagamento para verificação da conta e pode fazer uma autorização temporária no cartão. A Oracle também pode recuperar instâncias Always Free consideradas ociosas; capacidade na home region não é garantida. Leia os [limites e condições oficiais do Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) antes de criar a VM.

1. Acesse o [Oracle Cloud Console](https://cloud.oracle.com/) e confirme sua home region e quota Always Free.
2. Crie uma instância Linux Ubuntu 22.04/24.04 `VM.Standard.E2.1.Micro` na home region. Confirme **Always Free-eligible**, mantenha o boot volume dentro da quota grátis e habilite o IPv4 público incluído na forma para acesso e saída à internet.
3. Conecte-se à VM por SSH e copie ou clone este projeto para ela. No diretório do projeto, configure o bot do Telegram falando com `@BotFather` e obtenha o `BotToken` e o `ChatId` (por exemplo, via `@userinfobot`):
   ```bash
   cp .env.example .env
   nano .env
   ```
   Não publique nem compartilhe o `.env`; ele contém o token do bot.
4. Execute o setup na raiz do projeto:
   ```bash
   chmod +x deploy/oracle-cloud-setup.sh
   ./deploy/oracle-cloud-setup.sh
   ```
5. Confira o worker e os logs:
   ```bash
   sudo docker compose ps
   sudo docker compose logs -f freeroll-worker
   ```

O script instala Docker quando necessário, ativa swap para reduzir o risco de falta de memória durante o build e inicia o worker com Docker Compose. O volume `./data` mantém o SQLite no disco persistente da VM.

## Usando o Remote Desktop Commander via MCP (Opcional)

Lobbies desktop como **GGPoker** e **WPT Global** não expõem APIs públicas abertas. Para monitorá-los automaticamente:
1. Rode o servidor **Remote Desktop Commander MCP** em um PC Windows/Linux com os lobbies abertos (conectado via Tailscale/WireGuard à VM Oracle Cloud).
2. Mantenha `Monitor:Mcp:Enabled = true` e aponte `Monitor__Mcp__Endpoint` para o IP privado da rede mesh.
3. Caso não utilize MCP, altere `Monitor:Mcp:Enabled` para `false` e o worker continuará operando via feeds HTTP sem erros.
