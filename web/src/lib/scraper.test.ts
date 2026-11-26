import { describe, expect, it } from "vitest";
import { parseSourceHtml } from "./scraper";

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
});
