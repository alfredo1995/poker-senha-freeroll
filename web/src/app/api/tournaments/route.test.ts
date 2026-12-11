import { describe, expect, it } from "vitest";
import { buildResponse } from "./route";
import { toTournament, type TournamentRow } from "@/lib/types";

const row = {
  id: "supabase-tournament-1",
  room: "ACR",
  name: "ACR Freeroll",
  start_at: new Date(Date.now() + 60 * 60_000).toISOString(),
  guaranteed_usd: 100,
  buy_in_usd: null,
  password: "ACRTEST1",
  password_status: "available",
  password_available_at: null,
  entry_type: "password",
  source_name: "Test source",
  source_url: "https://example.com/freerolls",
  updated_at: "2026-12-06T00:00:00.000Z",
} satisfies TournamentRow;

describe("GET /api/tournaments response mapping", () => {
  it("preserves Supabase rows after converting snake_case fields to camelCase", async () => {
    const response = buildResponse([toTournament(row)], [], true);
    const payload = await response.json();

    expect(payload.tournaments).toHaveLength(1);
    expect(payload.tournaments[0]).toMatchObject({
      id: row.id,
      room: row.room,
      name: row.name,
      startAt: row.start_at,
      password: row.password,
      passwordStatus: row.password_status,
      sourceName: row.source_name,
    });
    expect(payload).toMatchObject({
      queriedCount: 1,
      filteredCount: 1,
      persistenceEnabled: true,
      sourceOutcomes: [],
    });
    expect(payload.warning).toBeUndefined();
  });

  it("uses the mapped room and name when deciding whether a freeroll needs a password", async () => {
    const openFreeroll = toTournament({
      ...row,
      room: "CoinPoker",
      name: "Level Up Freeroll",
      password: null,
      password_status: "unknown",
    });
    const response = buildResponse([openFreeroll], [], true);
    const payload = await response.json();

    expect(payload.tournaments).toHaveLength(1);
    expect(payload.tournaments[0]).toMatchObject({
      room: "CoinPoker",
      name: "Level Up Freeroll",
      passwordStatus: "unknown",
    });
  });

  it("keeps a diagnostic warning when Supabase returns no rows", async () => {
    const warning = "Supabase query returned no tournament rows.";
    const response = buildResponse([], [], true, warning);
    const payload = await response.json();

    expect(payload).toMatchObject({
      tournaments: [],
      queriedCount: 0,
      filteredCount: 0,
      warning,
    });
  });

  it("keeps pending records and deduplicates the same event without merging similar events", async () => {
    const pending = toTournament({ ...row, id: "pending", password: null, password_status: "pending" });
    const duplicate = toTournament({ ...row, name: row.name.toLowerCase() });
    const distinct = { ...pending, id: "next-event", startAt: new Date(Date.parse(row.start_at) + 60_000).toISOString() };
    const payload = await buildResponse([pending, duplicate, distinct], [], true).json();
    expect(payload.tournaments.map(({ id }: { id: string }) => id)).toEqual([row.id, "next-event"]);
  });

  it("serves scraper fallback rows in the camelCase contract without persistence", async () => {
    const response = buildResponse(
      [toTournament(row)],
      [{ source: "https://example.com/freerolls", records: 1 }],
      false,
    );
    const payload = await response.json();

    expect(payload).toMatchObject({
      persistenceEnabled: false,
      sourceOutcomes: [{ source: "https://example.com/freerolls", records: 1 }],
      tournaments: [{ startAt: row.start_at, passwordStatus: "available" }],
    });
    expect(payload.tournaments[0]).not.toHaveProperty("start_at");
    expect(payload.tournaments[0]).not.toHaveProperty("password_status");
  });
});
