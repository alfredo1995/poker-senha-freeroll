import { describe, expect, it } from "vitest";
import { collectTournaments, parseSourceHtml } from "./scraper";

const now = new Date("2026-11-26T12:00:00.000Z");

describe("parseSourceHtml", () => {
  it("parses a public tournament card with a password and Brazil local time", () => {
    const source = {
      name: "Freerolls Brasil",
      url: "https://freerollsbrasil.com.br/salas/acrpoker.html",
      rooms: ["ACR"] as const,
      format: "freerolls-brasil" as const,
    };
    const html = `
      <article class="tc-card">
        <h3 class="tc-title">TheNuts.com Bankroll Builder</h3>
        <div class="tc-start-time">16:05</div>
        <div class="tc-start-date">28.11 · Brasília</div>
        <span class="tc-meta-item"><span class="tc-meta-k">Sala</span>ACR Poker</span>
        <span class="tc-meta-item"><span class="tc-meta-k">Senha</span>THENUTS</span>
        <span class="tc-meta-item"><span class="tc-meta-k">Prizepool</span>$100</span>
      </article>`;

    const [tournament] = parseSourceHtml(html, source, now);

    expect(tournament).toMatchObject({
      room: "ACR",
      name: "TheNuts.com Bankroll Builder",
      password: "THENUTS",
      password_status: "available",
      guaranteed_usd: 100,
      start_at: "2026-11-28T19:05:00.000Z",
    });
  });

  it("parses a labeled password listing with its published GMT offset", () => {
    const source = {
      name: "Freeroll Passwords",
      url: "https://freeroll-password.com/ggpoker/",
      rooms: ["GGPoker"] as const,
      format: "labeled-posts" as const,
    };
    const html = `
      <p>Poker Room: GGPoker<br>
      Date: November 27, 2026<br>
      Time: 22:00 GMT+2<br>
      Prize Pool: $150<br>
      Name: Freetips.com $150<br>
      ID: not specified<br>
      Password: freetips</p>`;

    const [tournament] = parseSourceHtml(html, source, now);

    expect(tournament).toMatchObject({
      room: "GGPoker",
      password: "freetips",
      guaranteed_usd: 150,
      start_at: "2026-11-27T20:00:00.000Z",
    });
  });

  it("does not mistake an unpublished password for a real password", () => {
    const source = {
      name: "Freerolls Brasil",
      url: "https://freerollsbrasil.com.br/salas/ggpoker.html",
      rooms: ["GGPoker"] as const,
      format: "freerolls-brasil" as const,
    };
    const html = `
      <article class="tc-card">
        <h3 class="tc-title">GGPoker Community Freeroll</h3>
        <div class="tc-start-time">15:00</div>
        <div class="tc-start-date">28.11 · Brasília</div>
        <span class="tc-meta-item"><span class="tc-meta-k">Sala</span>GGPoker</span>
        <span class="tc-meta-item"><span class="tc-meta-k">Senha</span>Em breve</span>
      </article>`;

    const [tournament] = parseSourceHtml(html, source, now);

    expect(tournament.password).toBeNull();
    expect(tournament.password_status).toBe("pending");
  });

  it("adds upcoming ACR events from the official weekly schedule in Eastern time", () => {
    const source = {
      name: "ACR Poker (oficial)",
      url: "https://www.acrpoker.eu/promotions/freerolls/",
      rooms: ["ACR"] as const,
      format: "acr-official-schedule" as const,
    };
    const html = `
      <table>
        <tr><th>ET</th><th>Tournament Name</th><th>Detail</th></tr>
        <tr><td><strong>THURSDAY</strong></td><td></td><td></td></tr>
        <tr><td>12:00</td><td>$50 GTD – Freeroll 6-Max</td><td>6-Max</td></tr>
        <tr><td>15:00</td><td>$50 GTD – Freeroll 6-Max</td><td>6-Max</td></tr>
      </table>`;

    const tournaments = parseSourceHtml(html, source, now);

    expect(tournaments).toHaveLength(2);
    expect(tournaments[0]).toMatchObject({
      room: "ACR",
      name: "$50 GTD – Freeroll 6-Max",
      start_at: "2026-11-26T17:00:00.000Z",
      guaranteed_usd: 50,
      password: null,
      password_status: "unknown",
      source_name: "ACR Poker (oficial)",
    });
    expect(tournaments[1].start_at).toBe("2026-11-26T20:00:00.000Z");
  });

  it("parses Cardmates events with explicit dates and times as pending when the password is announced later", () => {
    const source = {
      name: "Cardmates",
      url: "https://cardmates.com.br/freerolls/888poker",
      rooms: ["888poker"] as const,
      format: "cardmates-daily" as const,
    };
    const html = `
      <h2>Senhas de freeroll hoje, sexta-feira 27/11 (atualizado às 11:50)</h2>
      <div class="table-overflow"><table>
        <tbody>
          <tr><th>Sala</th><th>Torneio</th><th>Horário (Brasília)</th><th>Prêmio</th><th>Senha</th></tr>
          <tr><td>888poker</td><td>Cardmates.com.br Freeroll</td><td>20:00</td><td>US$100</td><td>sai às 19:00 no Telegram da Cardmates</td></tr>
          <tr><td>888poker</td><td>PokerNews Exclusive Freeroll</td><td>ver lobby</td><td>US$150</td><td>revelada no site no dia</td></tr>
        </tbody>
      </table></div>`;

    const tournaments = parseSourceHtml(html, source, now);

    expect(tournaments).toHaveLength(1);
    expect(tournaments[0]).toMatchObject({
      room: "888poker",
      name: "Cardmates 888poker Freeroll",
      password: null,
      password_status: "pending",
      guaranteed_usd: 100,
      start_at: "2026-11-27T23:00:00.000Z",
    });
  });

  it("schedules Cardmates weekly freerolls for their next Brazil-local weekday and time", () => {
    const source = {
      name: "Cardmates",
      url: "https://cardmates.com.br/freerolls/cardmates",
      rooms: ["GGPoker", "888poker"] as const,
      format: "cardmates-weekly" as const,
    };
    const html = `
      <h2>Agenda semanal do Cardmates Freeroll (horário de Brasília)</h2>
      <div class="table-overflow"><table>
        <tbody>
          <tr><th>Sala</th><th>Torneio</th><th>Dia / Horário (BRT)</th><th>Senha / Acesso</th><th>Premiação</th></tr>
          <tr><td>888poker</td><td>Cardmates Freeroll BR Only (888poker)</td><td>Quartas, 20:00</td><td>A senha sai no canal do Telegram 30 minutos antes</td><td>$100 USD garantidos</td></tr>
          <tr><td>GGPoker</td><td>Cardmates Brazilian Freeroll</td><td>Sextas – 18:00</td><td>Senha no grupo do Telegram às 17h30</td><td>$150 USD garantidos</td></tr>
          <tr><td>7K Poker</td><td>Freeroll Cardmates</td><td>Quintas, 21:00</td><td>A senha sai no Telegram</td><td>R$ 500 garantidos</td></tr>
        </tbody>
      </table></div>`;

    const tournaments = parseSourceHtml(html, source, now);

    expect(tournaments).toHaveLength(2);
    expect(tournaments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          room: "GGPoker",
          name: "Cardmates GGPoker Freeroll",
          start_at: "2026-11-27T21:00:00.000Z",
          guaranteed_usd: 150,
          password_status: "pending",
        }),
        expect.objectContaining({
          room: "888poker",
          name: "Cardmates 888poker Freeroll",
          start_at: "2026-12-02T23:00:00.000Z",
          guaranteed_usd: 100,
          password_status: "pending",
        }),
      ]),
    );
  });

  it("promotes a pending Cardmates password when another source publishes it for the same event", async () => {
    const originalFetch = globalThis.fetch;
    const cardmatesHtml = `
      <h2>Senhas de freeroll hoje, sexta-feira 27/11</h2>
      <div class="table-overflow"><table>
        <tbody>
          <tr><th>Sala</th><th>Torneio</th><th>Horário (Brasília)</th><th>Prêmio</th><th>Senha</th></tr>
          <tr><td>888poker</td><td>Cardmates.com.br Freeroll</td><td>20:00</td><td>US$100</td><td>sai às 19:00 no Telegram</td></tr>
        </tbody>
      </table></div>`;
    const publishedPasswordHtml = `
      <p>Poker Room: 888poker<br>
      Date: November 27, 2026<br>
      Time: 20:00<br>
      Prize Pool: $100<br>
      Name: Cardmates.com.br Freeroll<br>
      Password: CMATES100</p>`;

    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url === "https://cardmates.com.br/freerolls/888poker") {
        return new Response(cardmatesHtml);
      }
      if (url === "https://freeroll-password.com/888poker/") {
        return new Response(publishedPasswordHtml);
      }
      return new Response("");
    };

    try {
      const { tournaments } = await collectTournaments(now);
      const tournament = tournaments.find(
        ({ name }) => name === "Cardmates 888poker Freeroll",
      );

      expect(tournament).toMatchObject({
        room: "888poker",
        password: "CMATES100",
        password_status: "available",
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("keeps tournaments in late registration (up to 60 minutes after start) so passwords remain available", () => {
    const source = {
      name: "Freerolls Brasil",
      url: "https://freerollsbrasil.com.br/salas/acrpoker.html",
      rooms: ["ACR"] as const,
      format: "freerolls-brasil" as const,
    };
    const lateRegNow = new Date("2026-11-28T19:40:00.000Z"); // 35m after 16:05 BRT (19:05Z)
    const html = `
      <article class="tc-card">
        <h3 class="tc-title">Late Reg Freeroll</h3>
        <div class="tc-start-time">16:05</div>
        <div class="tc-start-date">28.11 · Brasília</div>
        <span class="tc-meta-item"><span class="tc-meta-k">Sala</span>ACR Poker</span>
        <span class="tc-meta-item"><span class="tc-meta-k">Senha</span>LATEREG123</span>
        <span class="tc-meta-item"><span class="tc-meta-k">Prizepool</span>$50</span>
      </article>`;

    const [tournament] = parseSourceHtml(html, source, lateRegNow);

    expect(tournament).toMatchObject({
      room: "ACR",
      name: "Late Reg Freeroll",
      password: "LATEREG123",
      password_status: "available",
    });
  });
});
