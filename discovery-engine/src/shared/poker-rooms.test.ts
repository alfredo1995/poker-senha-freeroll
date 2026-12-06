import { describe, expect, it } from "vitest";
import { normalizeRoomName, PokerRoom } from "./poker-rooms.js";

describe("poker room aliases", () => {
  it("normalizes the requested rooms and their common aliases", () => {
    const cases: Array<[string, PokerRoom]> = [
      ["Party Poker", PokerRoom.PartyPoker],
      ["CoinPoker", PokerRoom.CoinPoker],
      ["ACR Poker", PokerRoom.ACR],
      ["888 Poker", PokerRoom.Eight88poker],
      ["WPT-Global", PokerRoom.WPT],
      ["Red Star Poker", PokerRoom.RedStar],
      ["Poker King", PokerRoom.PokerKing],
      ["GG Poker", PokerRoom.GGPoker],
      ["Suprema Poker", PokerRoom.Suprema],
      ["BetOnline Poker", PokerRoom.BetOnline],
      ["Poker Stars", PokerRoom.PokerStars],
      ["7K Poker", PokerRoom.SevenKPoker],
      ["Champion Poker", PokerRoom.ChampionPoker],
      ["KK Poker", PokerRoom.KKPoker],
      ["Ignition Poker", PokerRoom.Ignition],
      ["Ya Poker", PokerRoom.YaPoker],
      ["Jack Poker", PokerRoom.JackPoker],
    ];

    for (const [alias, expected] of cases) {
      expect(normalizeRoomName(alias)).toBe(expected);
    }
    expect(normalizeRoomName("unknown room")).toBeNull();
  });
});
