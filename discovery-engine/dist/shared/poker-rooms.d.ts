export declare enum PokerRoom {
    GGPoker = "GGPoker",
    ACR = "ACR",
    WPT = "WPT",
    PokerStars = "PokerStars",
    PartyPoker = "PartyPoker",
    CoinPoker = "CoinPoker",
    Eight88poker = "888poker",
    RedStar = "RedStar",
    PPPoker = "PPPoker",
    Suprema = "Suprema",
    SevenKPoker = "7K Poker",
    ChampionPoker = "ChampionPoker",
    KKPoker = "KKPoker",
    PokerKing = "PokerKing",
    Ignition = "Ignition",
    YaPoker = "YaPoker",
    BetOnline = "BetOnline",
    TigerGaming = "TigerGaming"
}
export declare const POKER_ROOM_ALIASES: Record<string, PokerRoom>;
export declare function normalizeRoomName(name: string): PokerRoom | null;
export declare function getRoomAliases(room: PokerRoom): string[];
//# sourceMappingURL=poker-rooms.d.ts.map