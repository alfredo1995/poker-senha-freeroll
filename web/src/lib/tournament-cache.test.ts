import { describe, expect, it } from "vitest";
import { parseTournamentCache, parseTournamentList } from "./tournament-cache";

const tournament = {
  id: "cached-1",
  room: "ACR",
  name: "ACR Freeroll",
  startAt: "2026-12-07T22:00:00.000Z",
  guaranteedUsd: 100,
  password: "ACRTEST1",
  passwordStatus: "available",
  passwordAvailableAt: null,
  sourceName: "Test source",
  sourceUrl: "https://example.com/freerolls",
  updatedAt: "2026-12-06T00:00:00.000Z",
};

describe("local tournament cache", () => {
  it("reads a valid cached schedule and its update timestamp", () => {
    const updatedAt = "2026-12-06T07:00:00.000Z";
    const cached = parseTournamentCache(
      JSON.stringify({ tournaments: [tournament], updatedAt, persistenceEnabled: true }),
    );

    expect(cached).toMatchObject({
      tournaments: [{ id: "cached-1", entryType: "password", buyInUsd: null }],
      updatedAt,
      persistenceEnabled: true,
    });
  });

  it("supports the previous fetchedAt cache format", () => {
    const fetchedAt = Date.parse("2026-12-06T07:00:00.000Z");
    const cached = parseTournamentCache(JSON.stringify({ tournaments: [tournament], fetchedAt }));

    expect(cached?.updatedAt).toBe(new Date(fetchedAt).toISOString());
  });

  it("rejects malformed or empty data instead of treating it as a valid fallback", () => {
    expect(parseTournamentCache("{")).toBeNull();
    expect(parseTournamentCache(JSON.stringify({ tournaments: [], updatedAt: new Date().toISOString() }))).toBeNull();
    expect(parseTournamentList([{ id: "missing-required-fields" }])).toBeNull();
  });

  it("keeps a valid empty API list distinct from a malformed payload", () => {
    expect(parseTournamentList([])).toEqual([]);
    expect(parseTournamentList(null)).toBeNull();
  });
});
