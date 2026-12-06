import { describe, expect, it } from "vitest";
import {
  applyRecurringTournamentMatching,
  collectTournaments,
  findDiscoveredCandidateLinks,
  generateRecurringTournaments,
  getDiscoveredSourceCheckState,
  isPublicWebUrl,
  parseSourceHtml,
  RECURRING_TOURNAMENTS,
  normalizeRoom,
  scoreDiscoveredCandidate,
  validatePassword,
} from "./scraper";
import { POKER_ROOMS } from "./types";
import { isNoPasswordRequired } from "./tournament-status";

const now = new Date("2026-11-26T12:00:00.000Z");

describe("normalizeRoom", () => {
  it("normalizes the requested room names and common aliases", () => {
    const cases = [
      ["PartyPoker", "PartyPoker"],
      ["Coin Poker", "CoinPoker"],
      ["Americas Cardroom", "ACR"],
      ["888 Poker", "888poker"],
      ["WPT Global", "WPT"],
      ["Red Star Poker", "RedStar"],
      ["Poker King", "PokerKing"],
      ["GG Poker", "GGPoker"],
      ["Suprema Poker", "Suprema"],
      ["Bet Online", "BetOnline"],
      ["Poker Stars", "PokerStars"],
      ["7K Poker", "7K Poker"],
      ["Champion Poker", "ChampionPoker"],
      ["KK Poker", "KKPoker"],
      ["Ignition Poker", "Ignition"],
      ["Ya Poker", "YaPoker"],
      ["Jack Poker", "JackPoker"],
    ] as const;

    for (const [alias, room] of cases) {
      expect(normalizeRoom(alias, POKER_ROOMS)).toBe(room);
    }
    expect(normalizeRoom("JackPoker", POKER_ROOMS)).toBe("JackPoker");
    expect(normalizeRoom("WPT-Global", POKER_ROOMS)).toBe("WPT");
  });

  it("extracts a labeled tournament candidate for every requested poker room", async () => {
    const rooms = [
      ["PartyPoker", "Party Poker"],
      ["CoinPoker", "Coin Poker"],
      ["ACR", "Americas Cardroom"],
      ["888poker", "888 Poker"],
      ["WPT", "WPT Global"],
      ["RedStar", "Red Star Poker"],
      ["PokerKing", "Poker King"],
      ["GGPoker", "GG Poker"],
      ["Suprema", "Suprema Poker"],
      ["BetOnline", "Bet Online"],
      ["PokerStars", "Poker Stars"],
      ["7K Poker", "7K Poker"],
      ["ChampionPoker", "Champion Poker"],
      ["KKPoker", "KK Poker"],
      ["Ignition", "Ignition Poker"],
      ["YaPoker", "Ya Poker"],
      ["JackPoker", "Jack Poker"],
    ] as const;

    for (const [room, alias] of rooms) {
      const buyInText = room === "PartyPoker" ? "" : " — Buy-in: $0";
      const [tournament] = await parseSourceHtml(
        `<article>${alias} Partner Freeroll today 20:00 BRT — Password: ROOMPASS123 — Prize $50 GTD${buyInText}</article>`,
        {
          name: "Discovered partner source",
          url: "https://example.com/freerolls",
          rooms: POKER_ROOMS,
          format: "discovered-source",
        },
        now,
      );

      expect(tournament, alias).toMatchObject({
        room,
        password: "ROOMPASS123",
        password_status: "available",
        entry_type: "password",
        guaranteed_usd: 50,
        buy_in_usd: room === "PartyPoker" ? null : 0,
      });
    }
  });

  it.each(["none", "open", "ticket", "invite", "comingsoon", "telegram"])(
    "rejects access placeholders as passwords: %s",
    (placeholder) => {
      expect(validatePassword(placeholder)).toBeNull();
    },
  );
});

describe("discovered source triage", () => {
  it("prioritizes same-host freeroll pages and excludes unrelated or external links", () => {
    const html = `
      <article>
        <a href="/schedule">Poker freeroll password schedule</a>
        <a href="/about">About the site</a>
        <a href="https://other.example/freeroll">Poker freeroll password page</a>
        <a href="/account/freerolls">Poker freeroll password account</a>
      </article>`;

    expect(findDiscoveredCandidateLinks(html, "https://poker.example/", 2)).toEqual([
      { url: "https://poker.example/schedule", score: 18 },
      { url: "https://other.example/freeroll", score: 16 },
    ]);
    expect(scoreDiscoveredCandidate("about poker news")).toBe(0);
    expect(isPublicWebUrl("https://poker.example/freerolls")).toBe(true);
    expect(isPublicWebUrl("http://127.0.0.1/admin")).toBe(false);
    expect(isPublicWebUrl("file:///etc/passwd")).toBe(false);
  });

  it("backs off repeated failures but allows quarantined sources to be retried", () => {
    const state = getDiscoveredSourceCheckState(4, 60, false, now);
    expect(state).toMatchObject({ failureCount: 5, status: "quarantined" });
    expect(Date.parse(state.nextCheckAt) - now.getTime()).toBe(16 * 60 * 60_000);

    expect(getDiscoveredSourceCheckState(5, 60, true, now)).toMatchObject({
      failureCount: 0,
      status: "active",
      nextCheckAt: new Date(now.getTime() + 60 * 60_000).toISOString(),
    });
  });
});

describe("parseSourceHtml", () => {
  it("keeps an explicit password available when its field mentions Telegram", async () => {
    const tournaments = await parseSourceHtml(
      `<p>Poker Room: GGPoker<br>Date: December 7, 2026<br>Time: 20:00 BRT<br>Prize Pool: $100<br>Name: GGPoker Community Freeroll<br>Password: GGVALID12 (posted on Telegram)</p>`,
      {
        name: "Partner listing",
        url: "https://example.com/gg",
        rooms: ["GGPoker"],
        format: "labeled-posts",
      },
      now,
    );

    expect(tournaments[0]).toMatchObject({
      password: "GGVALID12",
      password_status: "available",
      entry_type: "password",
    });
  });

  it("extracts a freeroll from a nonstandard table with an English date and passcode label", async () => {
    const [tournament] = await parseSourceHtml(
      `<table><tbody><tr><td>WPT Global</td><td>Community Freeroll</td><td>Dec 7, 2026 20:00 BRT</td><td>Prize $125 GTD</td><td>Passcode: WPTPASS66</td></tr></tbody></table>`,
      {
        name: "New public source",
        url: "https://poker.example/events",
        rooms: POKER_ROOMS,
        format: "discovered-source",
      },
      now,
    );

    expect(tournament).toMatchObject({
      room: "WPT",
      start_at: "2026-12-07T23:00:00.000Z",
      guaranteed_usd: 125,
      password: "WPTPASS66",
      password_status: "available",
      entry_type: "password",
    });
  });

  it("keeps future-publication markers pending instead of treating them as passwords", async () => {
    const [tournament] = await parseSourceHtml(
      `<p>Poker Room: GGPoker<br>Date: December 7, 2026<br>Time: 20:00 BRT<br>Prize Pool: $50<br>Name: GGPoker Community Freeroll<br>Password: coming soon</p>`,
      {
        name: "Partner listing",
        url: "https://example.com/gg",
        rooms: POKER_ROOMS,
        format: "labeled-posts",
      },
      now,
    );

    expect(tournament).toMatchObject({
      password: null,
      password_status: "pending",
    });
  });

  it("does not expose passwords on ticket or invite entries", async () => {
    const [ticket] = await parseSourceHtml(
      `<article>GGPoker microFestival ticket entry today 20:00 BRT Password: TICKET123 Prize $100</article>`,
      {
        name: "Partner listing",
        url: "https://example.com/gg",
        rooms: POKER_ROOMS,
        format: "discovered-source",
      },
      now,
    );
    const [invite] = await parseSourceHtml(
      `<article>WPT Global invite only community freeroll today 20:00 BRT Password: INVITE123 Prize $100</article>`,
      {
        name: "Partner listing",
        url: "https://example.com/wpt",
        rooms: POKER_ROOMS,
        format: "discovered-source",
      },
      now,
    );

    expect(ticket).toMatchObject({
      password: null,
      password_status: "none",
      entry_type: "ticket",
    });
    expect(invite).toMatchObject({
      password: null,
      password_status: "none",
      entry_type: "invite",
    });
  });

  it("extracts a discovered JackPoker freeroll and does not infer a password-free entry", async () => {
    const [tournament] = await parseSourceHtml(
      `<article>Jack Poker freeroll today 20:00 Prize $100</article>`,
      {
        name: "Discovered source",
        url: "https://example.com/freerolls",
        rooms: POKER_ROOMS,
        format: "discovered-source",
      },
      now,
    );

    expect(tournament).toMatchObject({
      room: "JackPoker",
      guaranteed_usd: 100,
      password: null,
      password_status: "unknown",
      entry_type: "password",
    });
  });

  it("extracts ticket and invite entry types from access details", async () => {
    const [ticket] = await parseSourceHtml(
      `<article>GGPoker community freeroll ticket entry today 20:00 Prize $100</article>`,
      {
        name: "Discovered source",
        url: "https://example.com/freerolls",
        rooms: POKER_ROOMS,
        format: "discovered-source",
      },
      now,
    );
    const [invite] = await parseSourceHtml(
      `<article>WPT Global community freeroll invite only today 20:00 Prize $100</article>`,
      {
        name: "Discovered source",
        url: "https://example.com/freerolls",
        rooms: POKER_ROOMS,
        format: "discovered-source",
      },
      now,
    );

    expect(ticket).toMatchObject({ entry_type: "ticket", password_status: "none" });
    expect(invite).toMatchObject({ entry_type: "invite", password_status: "none" });
  });

  it("does not mistake an exclusive freeroll for an invitation", async () => {
    const [tournament] = await parseSourceHtml(
      `<article>WPT Global Exclusive Freeroll today 20:00 Prize $100</article>`,
      {
        name: "Discovered source",
        url: "https://example.com/freerolls",
        rooms: POKER_ROOMS,
        format: "discovered-source",
        allowNoPassword: true,
      },
      now,
    );

    expect(tournament.entry_type).not.toBe("invite");
  });

  it("parses a public tournament card with a password and Brazil local time", async () => {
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

    const [tournament] = await parseSourceHtml(html, source, now);

    expect(tournament).toMatchObject({
      room: "ACR",
      name: "TheNuts.com Bankroll Builder",
      password: "THENUTS",
      password_status: "available",
      guaranteed_usd: 100,
      start_at: "2026-11-28T19:05:00.000Z",
    });
  });

  it("parses a labeled password listing with its published GMT offset", async () => {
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

    const [tournament] = await parseSourceHtml(html, source, now);

    expect(tournament).toMatchObject({
      room: "GGPoker",
      password: "freetips",
      guaranteed_usd: 150,
      start_at: "2026-11-27T20:00:00.000Z",
    });
  });

  it("does not mistake an unpublished password for a real password", async () => {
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

    const [tournament] = await parseSourceHtml(html, source, now);

    expect(tournament.password).toBeNull();
    expect(tournament.password_status).toBe("pending");
  });

  it("adds upcoming ACR events from the official weekly schedule in Eastern time", async () => {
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

    const tournaments = await parseSourceHtml(html, source, now);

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

  it("parses Cardmates events with explicit dates and times as pending when the password is announced later", async () => {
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

    const tournaments = await parseSourceHtml(html, source, now);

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

  it("schedules Cardmates weekly freerolls for their next Brazil-local weekday and time", async () => {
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

    const tournaments = await parseSourceHtml(html, source, now);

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

  it("keeps tournaments in late registration (up to 60 minutes after start) so passwords remain available", async () => {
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

    const [tournament] = await parseSourceHtml(html, source, lateRegNow);

    expect(tournament).toMatchObject({
      room: "ACR",
      name: "Late Reg Freeroll",
      password: "LATEREG123",
      password_status: "available",
    });
  });
});

function makeScrapedTournament(overrides: Partial<{
  id: string;
  room: import("./types").PokerRoom;
  name: string;
  start_at: string;
  password: string | null;
  password_status: "available" | "unknown" | "none";
  source_name: string;
  source_url: string;
}> = {}): import("./scraper").ScrapedTournament {
  return {
    id: overrides.id ?? "t-1",
    room: overrides.room ?? "CoinPoker",
    name: overrides.name ?? "CoinPoker Level Up Freeroll",
    start_at: overrides.start_at ?? "2026-11-27T20:00:00.000Z",
    guaranteed_usd: null,
    buy_in_usd: null,
    password: overrides.password ?? null,
    password_status: overrides.password_status ?? "unknown",
    password_available_at: null,
    entry_type: "password",
    source_name: overrides.source_name ?? "Source A",
    source_url: overrides.source_url ?? "https://example.com/a",
    updated_at: "2026-11-27T12:00:00.000Z",
  };
}

describe("applyRecurringTournamentMatching", () => {
  it("copies a password to same-day same-hour recurring occurrences", () => {
    const tournaments = [
      makeScrapedTournament({ id: "a", password: "LEVELUP123", password_status: "available" }),
      makeScrapedTournament({ id: "b", password: null, password_status: "unknown" }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("LEVELUP123");
    expect(tournaments[1].password_status).toBe("available");
  });

  it("does not copy across different Brazil days", () => {
    const tournaments = [
      makeScrapedTournament({
        id: "a",
        password: "LEVELUP123",
        start_at: "2026-11-27T20:00:00.000Z",
      }),
      makeScrapedTournament({
        id: "b",
        password: null,
        start_at: "2026-11-28T20:00:00.000Z",
      }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBeNull();
  });

  it("does not copy across different Brazil hours", () => {
    const tournaments = [
      makeScrapedTournament({
        id: "a",
        password: "LEVELUP123",
        start_at: "2026-11-27T20:00:00.000Z",
      }),
      makeScrapedTournament({
        id: "b",
        password: null,
        start_at: "2026-11-27T23:00:00.000Z",
      }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBeNull();
  });

  it("only matches tournaments whose room fits the pattern", () => {
    const tournaments = [
      makeScrapedTournament({
        id: "a",
        room: "CoinPoker",
        password: "LEVELUP123",
        name: "CoinPoker Level Up Freeroll",
      }),
      makeScrapedTournament({
        id: "b",
        room: "GGPoker",
        password: null,
        name: "CoinPoker Level Up Freeroll",
      }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBeNull();
  });

  it("matches normalized WPT Global series titles without crossing occurrence slots", () => {
    const tournaments = [
      makeScrapedTournament({
        id: "published",
        room: "WPT",
        name: "WPT Global CardsChat $100 Bronze Freeroll",
        password: "BRONZE123",
        password_status: "available",
      }),
      makeScrapedTournament({
        id: "candidate",
        room: "WPT",
        name: "$100 CardsChat Bronze Level WPT Global",
        password: null,
      }),
      makeScrapedTournament({
        id: "next-occurrence",
        room: "WPT",
        name: "$100 CardsChat Bronze Level WPT Global",
        password: null,
        start_at: "2026-11-28T20:00:00.000Z",
      }),
    ];

    expect(applyRecurringTournamentMatching(tournaments).passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("BRONZE123");
    expect(tournaments[1].password_status).toBe("available");
    expect(tournaments[2].password).toBeNull();
  });

  it("only propagates verified passwords and keeps GGPoker communities isolated", () => {
    const unverified = [
      makeScrapedTournament({
        id: "unverified",
        room: "GGPoker",
        name: "GGPoker Reddit Community Freeroll",
        password: "REDDIT123",
        password_status: "unknown",
      }),
      makeScrapedTournament({
        id: "reddit-target",
        room: "GGPoker",
        name: "GGPoker Reddit Community Freeroll",
        password: null,
      }),
    ];
    expect(applyRecurringTournamentMatching(unverified).passwordsMatched).toBe(0);
    expect(unverified[1].password).toBeNull();

    const otherCommunity = [
      makeScrapedTournament({
        id: "reddit",
        room: "GGPoker",
        name: "GGPoker Reddit Community Freeroll",
        password: "REDDIT123",
        password_status: "available",
      }),
      makeScrapedTournament({
        id: "creator",
        room: "GGPoker",
        name: "GGPoker Creator Community Freeroll",
        password: null,
      }),
    ];
    expect(applyRecurringTournamentMatching(otherCommunity).passwordsMatched).toBe(0);
    expect(otherCommunity[1].password).toBeNull();
  });
});

describe("RECURRING_TOURNAMENTS registry", () => {
  it("includes the configured recurring events", () => {
    const ids = RECURRING_TOURNAMENTS.map((p) => p.id);
    expect(ids).toContain("anygamesir");
    expect(ids).toContain("coinpoker-level-up");
    expect(ids).toContain("ggpoker-community");
    expect(ids).toContain("raketherake");
    expect(ids).toContain("worldpokerdeals");
  });
});

describe("isNoPasswordRequired (PartyPoker buy-in rule)", () => {
  it("returns true for PartyPoker with no buy-in", () => {
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: null })).toBe(true);
  });
  it("returns true for PartyPoker buy-in 0 and 0.01", () => {
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: 0 })).toBe(true);
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: 0.01 })).toBe(true);
  });
  it("returns false for PartyPoker buy-in above 0.01", () => {
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: 5 })).toBe(false);
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: 1.1 })).toBe(false);
  });
  it("returns true for CoinPoker regardless of buy-in", () => {
    expect(isNoPasswordRequired({ room: "coinpoker", buyInUsd: 5 })).toBe(true);
  });
  it("returns false for other rooms", () => {
    expect(isNoPasswordRequired({ room: "ggpoker", buyInUsd: null })).toBe(false);
  });
});

describe("parseSourceHtml new formats", () => {
  const now = new Date("2026-11-27T12:00:00.000Z");

  it("parses a Telegram preview message with a password", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">GGPoker Community Freeroll hoje 20:00 BRT — senha: GGCOMMUNITY</div>
        <time datetime="2026-11-27T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBe("GGCOMMUNITY");
  });

  it("parses CardChat PT freeroll card", async () => {
    const source = {
      name: "CardChat PT",
      url: "https://www.cardschat.com/pt/",
      rooms: ["GGPoker", "888poker"] as const,
      format: "cardschat-pt" as const,
    };
    const html = `
      <article>
        GGPoker Freeroll BR 27/11 20:00 — Prêmio: $100 — Senha: CARDCHATPT
      </article>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(Array.isArray(tournaments)).toBe(true);
  });

  it("parses CardChat Freerolls page", async () => {
    const source = {
      name: "CardChat Freerolls",
      url: "https://www.cardschat.com/poker/cardschat-freerolls/",
      rooms: ["GGPoker"] as const,
      format: "cardschat-freerolls" as const,
    };
    const html = `
      <div class="freeroll">
        GGPoker Freeroll — 20:00 — $50 — senha CCFREE
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(Array.isArray(tournaments)).toBe(true);
  });
});

describe("Fix: Telegram password extraction (emoji + false positives)", () => {
  const now = new Date("2026-12-04T12:00:00.000Z");

  it("extracts password from emoji key format '🔑 : senha'", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">AnyGameSir Freeroll hoje 20:00 — 🔑 : ThankYou</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBe("ThankYou");
  });

  it("extracts password from emoji key format without colon '🔑senha'", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">GGPoker Community Freeroll hoje 20:00 — 🔑 GGCOMMUNITY</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBe("GGCOMMUNITY");
  });

  it("ignores false value 'sem senha' as a password", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">Freeroll hoje 20:00 — Senha: sem senha</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBeNull();
  });

  it("ignores false value 'not required' as a password", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">Freeroll hoje 20:00 — Password: not required</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBeNull();
  });

  it("ignores false value 'freeroll aberto' as a password", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">Freeroll hoje 20:00 — Senha: freeroll aberto</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBeNull();
  });

  it("still extracts a real password after the word 'senha' in text", async () => {
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">A senha ThankYou123 hoje 20:00</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    expect(tournaments[0].password).toBe("ThankYou123");
  });
});

describe("Fix: KYIV timezone conversion to BRT", () => {
  const now = new Date("2026-12-04T12:00:00.000Z");

  it("converts 20:00 KYIV to 15:00 BRT (UTC-3) on the same date", async () => {
    // Kyiv in December is UTC+2. 20:00 Kyiv = 18:00 UTC = 15:00 BRT.
    const source = {
      name: "Test Telegram",
      url: "https://t.me/s/test",
      rooms: ["GGPoker"] as const,
      format: "telegram-preview" as const,
    };
    const html = `
      <div class="tgme_channel_message">
        <div class="tgme_channel_message_text">AnyGameSir Freeroll 04.12.2026, 20:00 KYIV — 🔑 : ThankYou</div>
        <time datetime="2026-12-04T12:00:00Z"></time>
      </div>`;
    const tournaments = await parseSourceHtml(html, source, now);
    expect(tournaments.length).toBeGreaterThan(0);
    // 15:00 BRT = 18:00 UTC
    expect(tournaments[0].start_at).toBe("2026-12-04T18:00:00.000Z");
    expect(tournaments[0].password).toBe("ThankYou");
  });
});

describe("Fix: Recurring matching across name formats + persistence", () => {
  const now = new Date("2026-12-04T12:00:00.000Z");

  it("matches 'AnyGameSir' from Telegram with 'AnyGameSir.com $250 GTD' from site", () => {
    const tournaments = [
      {
        id: "tg-1",
        room: "GGPoker",
        name: "AnyGameSir Freeroll",
        start_at: "2026-12-04T18:00:00.000Z",
        guaranteed_usd: null,
        buy_in_usd: null,
        password: "ThankYou",
        password_status: "available",
        password_available_at: null,
        entry_type: "password",
        source_name: "Telegram",
        source_url: "https://t.me/s/test",
        updated_at: "2026-12-04T12:00:00.000Z",
      },
      {
        id: "site-1",
        room: "GGPoker",
        name: "AnyGameSir.com $250 GTD",
        start_at: "2026-12-04T18:00:00.000Z",
        guaranteed_usd: 250,
        buy_in_usd: null,
        password: null,
        password_status: "unknown",
        password_available_at: null,
        entry_type: "password",
        source_name: "Site",
        source_url: "https://example.com/site",
        updated_at: "2026-12-04T12:00:00.000Z",
      },
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments as import("./scraper").ScrapedTournament[]);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("ThankYou");
    expect(tournaments[1].password_status).toBe("available");
  });

  it("does not overwrite an existing password with null (persistence)", () => {
    const tournaments = [
      {
        id: "t-1",
        room: "GGPoker",
        name: "AnyGameSir Freeroll",
        start_at: "2026-12-04T18:00:00.000Z",
        guaranteed_usd: null,
        buy_in_usd: null,
        password: "ThankYou",
        password_status: "available",
        password_available_at: null,
        entry_type: "password",
        source_name: "Telegram",
        source_url: "https://t.me/s/test",
        updated_at: "2026-12-04T12:00:00.000Z",
      },
      {
        id: "t-2",
        room: "GGPoker",
        name: "AnyGameSir Freeroll",
        start_at: "2026-12-04T18:00:00.000Z",
        guaranteed_usd: null,
        buy_in_usd: null,
        password: null,
        password_status: "unknown",
        password_available_at: null,
        entry_type: "password",
        source_name: "Site",
        source_url: "https://example.com/site",
        updated_at: "2026-12-04T12:00:00.000Z",
      },
    ];
    // First run: Telegram password propagates to site occurrence
    const r1 = applyRecurringTournamentMatching(tournaments as import("./scraper").ScrapedTournament[]);
    expect(r1.passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("ThankYou");

    // Second run: site occurrence still has no password, should not be overwritten by null
    // (simulating a re-scrape where site has no password but Telegram already provided one)
    const r2 = applyRecurringTournamentMatching(tournaments as import("./scraper").ScrapedTournament[]);
    expect(r2.passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBe("ThankYou");
  });

  it("does not match across different rooms", () => {
    const tournaments = [
      {
        id: "t-1",
        room: "GGPoker",
        name: "AnyGameSir Freeroll",
        start_at: "2026-12-04T18:00:00.000Z",
        guaranteed_usd: null,
        buy_in_usd: null,
        password: "ThankYou",
        password_status: "available",
        password_available_at: null,
        entry_type: "password",
        source_name: "Telegram",
        source_url: "https://t.me/s/test",
        updated_at: "2026-12-04T12:00:00.000Z",
      },
      {
        id: "t-2",
        room: "PokerStars",
        name: "AnyGameSir Freeroll",
        start_at: "2026-12-04T18:00:00.000Z",
        guaranteed_usd: null,
        buy_in_usd: null,
        password: null,
        password_status: "unknown",
        password_available_at: null,
        entry_type: "password",
        source_name: "Site",
        source_url: "https://example.com/site",
        updated_at: "2026-12-04T12:00:00.000Z",
      },
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments as import("./scraper").ScrapedTournament[]);
    expect(passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBeNull();
  });

  it("matches name variants by recurring series and rejects unverified passwords", () => {
    const variants = [
      makeScrapedTournament({
        id: "password",
        name: "CoinPoker Level Up Freeroll",
        password: "LEVELUP123",
        password_status: "available",
      }),
      makeScrapedTournament({
        id: "listing",
        name: "Level Up Freeroll",
        password: null,
      }),
    ];
    expect(applyRecurringTournamentMatching(variants).passwordsMatched).toBe(1);
    expect(variants[1].password).toBe("LEVELUP123");

    const unverified = [
      makeScrapedTournament({
        id: "unverified",
        name: "CoinPoker Level Up Freeroll",
        password: "LEVELUP123",
        password_status: "unknown",
      }),
      makeScrapedTournament({
        id: "target",
        name: "Level Up Freeroll",
        password: null,
      }),
    ];
    expect(applyRecurringTournamentMatching(unverified).passwordsMatched).toBe(0);
    expect(unverified[1].password).toBeNull();
  });
});

describe("Gerador de torneios recorrentes abertos", () => {
  const now = new Date("2026-11-26T12:00:00.000Z"); // 09:00 BRT, quinta-feira

  it("gera ocorrências horárias do Free To Play da PartyPoker (freeroll aberto, sem senha)", () => {
    const tournaments = generateRecurringTournaments(now);
    const ftp = tournaments.filter(
      (t) => t.room === "PartyPoker" && t.name === "Free To Play - Round The Clock: $20 Gtd",
    );
    expect(ftp.length).toBeGreaterThan(0);

    const occurrence = ftp.find((t) => t.start_at === "2026-11-26T12:00:00.000Z"); // 09:00 BRT
    expect(occurrence).toBeDefined();
    expect(occurrence!.password).toBeNull();
    expect(occurrence!.password_status).toBe("none");
    expect(occurrence!.entry_type).toBe("none");
    expect(occurrence!.buy_in_usd).toBe(0);
    expect(occurrence!.guaranteed_usd).toBe(20.13);
    expect(occurrence!.source_name).toBe("Gerador de torneios recorrentes");
  });

  it("gera All-in or Fold diário às 17:00 BRT (buy-in grátis, sem senha)", () => {
    const tournaments = generateRecurringTournaments(now);
    const aiof = tournaments.filter(
      (t) => t.room === "PartyPoker" && t.name === "All-in or Fold Daily Freeroll: $200 Gtd",
    );
    const at17 = aiof.find((t) => t.start_at === "2026-11-26T20:00:00.000Z"); // 17:00 BRT
    expect(at17).toBeDefined();
    expect(at17!.password).toBeNull();
    expect(at17!.password_status).toBe("none");
    expect(at17!.buy_in_usd).toBe(0);
    expect(at17!.guaranteed_usd).toBe(200.2);
  });

  it("gera Sunday Party aos domingos às 17:00 BRT (prêmio em tickets, sem senha)", () => {
    const tournaments = generateRecurringTournaments(now);
    const sp = tournaments.filter(
      (t) => t.room === "PartyPoker" && t.name === "Sunday Party Freeroll: $2,000 Gtd in tickets",
    );
    const sunday = sp.find((t) => t.start_at === "2026-11-29T20:00:00.000Z"); // domingo, 17:00 BRT
    expect(sunday).toBeDefined();
    expect(sunday!.password_status).toBe("none");
    expect(sunday!.guaranteed_usd).toBe(2000);
  });

  it("gera Level Up da CoinPoker de hora em hora (buy-in 0, sem senha)", () => {
    const tournaments = generateRecurringTournaments(now);
    const lu = tournaments.filter(
      (t) => t.room === "CoinPoker" && t.name === "Level Up Freeroll",
    );
    expect(lu.length).toBeGreaterThan(0);

    const occurrence = lu.find((t) => t.start_at === "2026-11-26T12:00:00.000Z"); // 09:00 BRT
    expect(occurrence).toBeDefined();
    expect(occurrence!.password_status).toBe("none");
    expect(occurrence!.buy_in_usd).toBe(0);
    expect(occurrence!.guaranteed_usd).toBe(5);
  });

  it("gera Super Segundas GGPoker às segundas 19:00 BRT (freeroll aberto, sem senha)", () => {
    const tournaments = generateRecurringTournaments(now);
    const ss = tournaments.filter(
      (t) => t.room === "GGPoker" && t.name === "Super Segundas GGPoker",
    );
    const monday = ss.find((t) => t.start_at === "2026-11-30T22:00:00.000Z"); // 19:00 BRT
    expect(monday).toBeDefined();
    expect(monday!.password).toBeNull();
    expect(monday!.password_status).toBe("none");
    expect(monday!.buy_in_usd).toBe(0);
    expect(monday!.guaranteed_usd).toBe(1000);
  });

  it("não gera ocorrências passadas da agenda", () => {
    const tournaments = generateRecurringTournaments(now);
    const past = tournaments.filter((t) => Date.parse(t.start_at!) < now.getTime() - 60 * 60_000);
    expect(past).toHaveLength(0);
  });

  it("mantém ids estáveis entre chamadas (upsert idempotente)", () => {
    const a = generateRecurringTournaments(now).map((t) => t.id);
    const b = generateRecurringTournaments(now).map((t) => t.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });
});

describe("isNoPasswordRequired (filtro 'Com senha' inclui freerolls abertos)", () => {
  it("inclui os torneios recorrentes abertos no filtro 'Com senha'", () => {
    expect(isNoPasswordRequired({ room: "partypoker", name: "Free To Play - Round The Clock: $20 Gtd", buyInUsd: 0 })).toBe(true);
    expect(isNoPasswordRequired({ room: "partypoker", name: "All-in or Fold Daily Freeroll: $200 Gtd", buyInUsd: 0 })).toBe(true);
    expect(isNoPasswordRequired({ room: "partypoker", name: "Sunday Party Freeroll: $2,000 Gtd in tickets", buyInUsd: 0 })).toBe(true);
    expect(isNoPasswordRequired({ room: "coinpoker", name: "Level Up Freeroll", buyInUsd: 0 })).toBe(true);
    expect(isNoPasswordRequired({ room: "ggpoker", name: "Super Segundas GGPoker", buyInUsd: 0 })).toBe(true);
  });

  it("não inclui torneios pagos da PartyPoker acima de €0,01", () => {
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: 0.2 })).toBe(false);
    expect(isNoPasswordRequired({ room: "partypoker", buyInUsd: 1 })).toBe(false);
    expect(isNoPasswordRequired({ room: "ggpoker", name: "Outro torneio", buyInUsd: 0 })).toBe(false);
  });
});

describe("RECURRING_TOURNAMENTS (WPT e GGPoker)", () => {
  it("inclui os eventos recorrentes de WPT e GGPoker com casamento de senha", () => {
    const ids = RECURRING_TOURNAMENTS.map((p) => p.id);
    expect(ids).toContain("wpt-cardschat-100");
    expect(ids).toContain("wpt-pokerwired");
    expect(ids).toContain("wpt-canadianpoker");
    expect(ids).toContain("wpt-worldpokerdeals");
    expect(ids).toContain("ggpoker-reddit-community");
    expect(ids).toContain("ggpoker-cchat-freebuy");
    expect(ids).toContain("ggpoker-pokerdicas-6max");
    expect(ids).toContain("anygamesir");
  });
});

describe("Casamento automático de senhas (WPT Global e GGPoker)", () => {
  const make = (overrides: Partial<import("./scraper").ScrapedTournament> = {}): import("./scraper").ScrapedTournament => ({
    id: overrides.id ?? "t-1",
    room: overrides.room ?? "WPT",
    name: overrides.name ?? "CardsChat $100 Bronze Freeroll",
    start_at: overrides.start_at ?? "2026-12-04T20:00:00.000Z",
    guaranteed_usd: 100,
    buy_in_usd: null,
    password: overrides.password ?? null,
    password_status: overrides.password_status ?? "unknown",
    password_available_at: null,
    entry_type: "password",
    source_name: overrides.source_name ?? "Telegram",
    source_url: "https://t.me/s/test",
    updated_at: "2026-12-04T12:00:00.000Z",
  });

  it("copia senha do Telegram para ocorrência do portal CardsChat $100 Bronze (WPT, mesma hora BRT)", () => {
    const tournaments = [
      make({ id: "tg-1", password: "CC100BRONZE", password_status: "available" }),
      make({ id: "site-1", password: null, source_name: "CardChat Freerolls" }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("CC100BRONZE");
    expect(tournaments[1].password_status).toBe("available");
  });

  it("matche senha do PokerWired (WPT) entre fontes", () => {
    const tournaments = [
      make({ id: "a", room: "WPT", name: "PokerWired Freeroll", password: "PW123", password_status: "available" }),
      make({ id: "b", room: "WPT", name: "PokerWired Freeroll", password: null, source_name: "PokerWired.com" }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("PW123");
  });

  it("matche senha do CanadianPoker (WPT) entre fontes", () => {
    const tournaments = [
      make({ id: "a", room: "WPT", name: "CanadianPoker Freeroll", password: "CANADA", password_status: "available" }),
      make({ id: "b", room: "WPT", name: "CanadianPoker Freeroll", password: null }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("CANADA");
  });

  it("matche GGPoker Reddit Community Freeroll entre fontes", () => {
    const tournaments = [
      make({ id: "a", room: "GGPoker", name: "GGPoker Reddit Community Freeroll", password: "REDIT", password_status: "available" }),
      make({ id: "b", room: "GGPoker", name: "GGPoker Reddit Community Freeroll", password: null }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("REDIT");
  });

  it("matche RakeTheRake Freeroll da GGPoker entre fontes", () => {
    const tournaments = [
      make({ id: "a", room: "GGPoker", name: "RakeTheRake Freeroll", password: "RAKE", password_status: "available" }),
      make({ id: "b", room: "GGPoker", name: "RakeTheRake Freeroll", password: null }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("RAKE");
  });

  it("matche CChat Freebuy e PokerDicas 6-Max da GGPoker", () => {
    const cchat = [
      make({ id: "a", room: "GGPoker", name: "CChat $100 Freebuy", password: "CCHAT", password_status: "available" }),
      make({ id: "b", room: "GGPoker", name: "CChat $100 Freebuy", password: null }),
    ];
    expect(applyRecurringTournamentMatching(cchat).passwordsMatched).toBe(1);
    expect(cchat[1].password).toBe("CCHAT");

    const pd = [
      make({ id: "c", room: "GGPoker", name: "PokerDicas 6-Max Hyper Freeroll", password: "PD6MAX", password_status: "available" }),
      make({ id: "d", room: "GGPoker", name: "PokerDicas 6-Max Hyper Freeroll", password: null }),
    ];
    expect(applyRecurringTournamentMatching(pd).passwordsMatched).toBe(1);
    expect(pd[1].password).toBe("PD6MAX");
  });

  it("matche AnyGameSir da GGPoker entre Telegram e site", () => {
    const tournaments = [
      make({ id: "tg", room: "GGPoker", name: "AnyGameSir Freeroll", password: "ThankYou", password_status: "available" }),
      make({ id: "site", room: "GGPoker", name: "AnyGameSir.com $250 GTD", password: null }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("ThankYou");
  });

  it("não casa senhas de WPT com homônimos da GGPoker (escopo por sala)", () => {
    const tournaments = [
      make({ id: "a", room: "WPT", name: "CardsChat $100 Bronze Freeroll", password: "CC100", password_status: "available" }),
      make({ id: "b", room: "GGPoker", name: "CardsChat $100 Bronze Freeroll", password: null }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBeNull();
  });

  it("não casa eventos do mesmo nome em dias/horas diferentes do Brasil", () => {
    const tournaments = [
      make({ id: "a", room: "WPT", name: "CardsChat $100 Bronze Freeroll", start_at: "2026-12-04T20:00:00.000Z", password: "CC100", password_status: "available" }),
      make({ id: "b", room: "WPT", name: "CardsChat $100 Bronze Freeroll", start_at: "2026-12-05T20:00:00.000Z", password: null }),
    ];
    const { passwordsMatched } = applyRecurringTournamentMatching(tournaments);
    expect(passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBeNull();
  });

  it("does not copy a historical occurrence without an explicitly available password", () => {
    const current = [
      make({
        id: "current",
        room: "WPT",
        name: "PokerWired Freeroll",
        start_at: "2026-12-11T20:00:00.000Z",
        password: null,
      }),
    ];
    const historicalOccurrence = [
      {
        room: "WPT",
        name: "PokerWired Freeroll",
        start_at: "2026-12-04T20:00:00.000Z",
        password: "OLDPASS",
        password_status: "unknown" as const,
        entry_type: "password" as const,
        source_name: "PokerWired",
        source_url: "https://example.com",
      },
    ];
    expect(
      applyRecurringTournamentMatching(
        current,
        historicalOccurrence,
        new Date("2026-12-06T12:00:00.000Z"),
      ).passwordsMatched,
    ).toBe(0);
    expect(current[0].password).toBeNull();
  });

  it("reuses a recent available password for a matching weekly GGPoker occurrence", () => {
    const current = [
      make({
        id: "published",
        room: "GGPoker",
        name: "Reddit Community Freeroll",
        password: null,
        start_at: "2026-12-11T20:00:00.000Z",
      }),
      make({
        id: "scheduled",
        room: "GGPoker",
        name: "Reddit Community Freeroll",
        password: null,
        start_at: "2026-12-11T20:00:00.000Z",
      }),
    ];

    const historicalOccurrence = [
      {
        room: "GGPoker",
        name: "GGPoker Reddit Community Freeroll",
        start_at: "2026-12-04T20:00:00.000Z",
        password: "REDIT",
        password_status: "available" as const,
        entry_type: "password" as const,
        source_name: "Public community",
        source_url: "https://example.com/gg",
      },
    ];
    expect(
      applyRecurringTournamentMatching(
        current,
        historicalOccurrence,
        new Date("2026-12-06T12:00:00.000Z"),
      ).passwordsMatched,
    ).toBe(2);
    expect(current[0]).toMatchObject({
      password: "REDIT",
      password_status: "available",
      source_name: "Public community",
      source_url: "https://example.com/gg",
    });
    expect(current[1].password).toBe("REDIT");
  });

  it("does not reuse a password across different weekly slots, partner variants, or stale history", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    const historicalOccurrence = {
      room: "WPT",
      name: "CardsChat $100 Bronze Freeroll",
      start_at: "2026-12-04T20:00:00.000Z",
      password: "BRONZE123",
      password_status: "available" as const,
      entry_type: "password" as const,
      source_name: "CardsChat",
      source_url: "https://example.com/cardschat",
    };
    const differentWeekday = [
      make({
        room: "WPT",
        name: "CardsChat $100 Bronze Freeroll",
        start_at: "2026-12-12T20:00:00.000Z",
      }),
    ];
    const differentPartnerVariant = [
      make({
        room: "WPT",
        name: "CardsChat $100 Silver Freeroll",
        start_at: "2026-12-11T20:00:00.000Z",
      }),
    ];
    const staleOccurrence = [
      make({
        room: "WPT",
        name: "CardsChat $100 Bronze Freeroll",
        start_at: "2026-12-18T20:00:00.000Z",
      }),
    ];

    expect(
      applyRecurringTournamentMatching(differentWeekday, [historicalOccurrence], now)
        .passwordsMatched,
    ).toBe(0);
    expect(
      applyRecurringTournamentMatching(differentPartnerVariant, [historicalOccurrence], now)
        .passwordsMatched,
    ).toBe(0);
    expect(
      applyRecurringTournamentMatching(
        staleOccurrence,
        [{ ...historicalOccurrence, start_at: "2026-11-20T20:00:00.000Z" }],
        now,
      ).passwordsMatched,
    ).toBe(0);
    expect(differentWeekday[0].password).toBeNull();
    expect(differentPartnerVariant[0].password).toBeNull();
    expect(staleOccurrence[0].password).toBeNull();
  });

  it("nunca sobrescreve senha já salva com null em ciclo posterior", () => {
    const tournaments = [
      make({ id: "a", room: "WPT", name: "PokerWired Freeroll", password: "TESTPASS", password_status: "available" }),
      make({ id: "b", room: "WPT", name: "PokerWired Freeroll", password: null }),
    ];
    const r1 = applyRecurringTournamentMatching(tournaments);
    expect(r1.passwordsMatched).toBe(1);
    expect(tournaments[1].password).toBe("TESTPASS");

    const r2 = applyRecurringTournamentMatching(tournaments);
    expect(r2.passwordsMatched).toBe(0);
    expect(tournaments[1].password).toBe("TESTPASS");
  });

  describe("scraper fallback without upstream sources or persistence", () => {
    it("returns catalog occurrences when public fetches fail", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async () => new Response("", { status: 503 });
      try {
        const { tournaments } = await collectTournaments(now);
        expect(tournaments.length).toBeGreaterThan(0);
        expect(tournaments.some((tournament) => tournament.entry_type === "none")).toBe(true);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("parses a relevant public subpage even when persistence is unavailable", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/candidate-freeroll") {
          return new Response(
            `<article>ACR GGPoker Community Freeroll today 20:00 BRT Password: CANDIDATE123 Prize $50</article>`,
            { status: 200, headers: { "content-type": "text/html" } },
          );
        }
        return new Response(
          `<a href="/candidate-freeroll">Poker freeroll password schedule</a>`,
          { status: 200, headers: { "content-type": "text/html" } },
        );
      };
      try {
        const { tournaments } = await collectTournaments(now);
        expect(
          tournaments.some(
            (tournament) =>
              tournament.password === "CANDIDATE123" &&
              tournament.password_status === "available",
          ),
        ).toBe(true);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
