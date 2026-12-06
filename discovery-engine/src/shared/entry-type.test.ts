import { describe, expect, it } from "vitest";
import { inferEntryType } from "./entry-type.js";
import { EntryType } from "./types.js";

describe("entry type inference", () => {
  it.each([
    ["GGPoker MicroFestival Daily Freeroll", "", EntryType.Ticket],
    ["WPT Global Community Freeroll", "invite only", EntryType.Invite],
    ["CoinPoker Level Up Freeroll", "open entry, no password", EntryType.None],
    ["CardsChat Bronze Freeroll", "Password: CC100BRONZE", EntryType.Password],
  ])("classifies %s access correctly", (name, evidence, expected) => {
    expect(inferEntryType(name, evidence)).toBe(expected);
  });

  it("uses explicit type only when the text does not identify ticket or invite access", () => {
    expect(inferEntryType("Community freeroll", "", EntryType.None)).toBe(EntryType.None);
    expect(inferEntryType("Ticket entry", "", EntryType.Password)).toBe(EntryType.Ticket);
    expect(inferEntryType("Open freeroll", "password: ABC123", undefined, true)).toBe(
      EntryType.Password,
    );
  });
});
