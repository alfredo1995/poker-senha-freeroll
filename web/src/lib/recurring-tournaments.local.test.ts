import { describe, expect, it } from "vitest";
import {
  classifyTournament,
  generateRecurringTournaments as generateCatalogRecurringTournaments,
  catalogSummary,
} from "./recurring-tournaments";

const now = new Date("2026-12-05T12:00:00.000Z"); // 09:00 BRT, sábado

describe("Local run: geração recorrente + classificação (sem rede)", () => {
  it("gera torneios recorrentes para as próximas 48h e imprime log", () => {
    const recurring = generateCatalogRecurringTournaments(now);

    const byRoom: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    for (const t of recurring) {
      byRoom[t.room] = (byRoom[t.room] ?? 0) + 1;
      byCategory[t.entry_type] = (byCategory[t.entry_type] ?? 0) + 1;
    }

    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify(
        {
          event: "recurring-generation-local",
          now: now.toISOString(),
          totalGenerated: recurring.length,
          lookaheadHours: 48,
          byRoom,
          byCategory,
          catalogSummary,
          sample: recurring
            .slice(0, 8)
            .map((t) => ({
              id: t.id,
              room: t.room,
              name: t.name,
              start_at: t.start_at,
              entry_type: t.entry_type,
              password_status: t.password_status,
            })),
        },
        null,
        2,
      ),
    );

    expect(recurring.length).toBeGreaterThan(0);
    expect(byRoom["PartyPoker"]).toBeGreaterThan(0);
    expect(byRoom["CoinPoker"]).toBeGreaterThan(0);
    expect(byRoom["GGPoker"]).toBeGreaterThan(0);
    expect(byRoom["WPT"]).toBeGreaterThan(0);
    expect(byRoom["Ignition"]).toBeGreaterThan(0);
  });

  it("classifica torneios de exemplo do catálogo", () => {
    const examples = [
      { room: "PartyPoker", name: "Free To Play - Round The Clock: $20 Gtd" },
      { room: "PartyPoker", name: "All-in or Fold Daily Freeroll: $200 Gtd" },
      { room: "PartyPoker", name: "Sunday Party Freeroll: $2,000 Gtd in tickets" },
      { room: "CoinPoker", name: "Level Up Freeroll" },
      { room: "GGPoker", name: "Super Segundas GGPoker" },
      { room: "GGPoker", name: "Expertpicks.com Freeroll" },
      { room: "WPT", name: "CardsChat $100 Bronze Freeroll" },
      { room: "Ignition", name: "Midweek Social $500 GTD" },
      { room: "Ignition", name: "On the House 1" },
      { room: "GGPoker", name: "microFestival: Daily Freeroll" },
      { room: "WPT", name: "Exclusive Freeroll | $10,000 GTD" },
    ];

    // eslint-disable-next-line no-console
    console.log(
      JSON.stringify(
        {
          event: "classification-local",
          classified: examples.map((e) => ({
            ...e,
            category: classifyTournament(e)?.category ?? null,
            canonicalName: classifyTournament(e)?.canonicalName ?? null,
          })),
        },
        null,
        2,
      ),
    );

    for (const e of examples) {
      const entry = classifyTournament(e);
      expect(entry).not.toBeNull();
      expect(entry!.room).toBe(e.room);
    }

    expect(
      classifyTournament({ room: "WPT", name: "Exclusive Freeroll | $10,000 GTD" })?.entryType,
    ).toBe("ticket");
  });
});
