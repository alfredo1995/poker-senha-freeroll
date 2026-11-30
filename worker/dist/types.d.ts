export declare enum PokerRoom {
    ACR = "ACR",
    GGPoker = "GGPoker",
    WPT = "WPT",
    PokerStars = "PokerStars",
    PartyPoker = "PartyPoker"
}
export declare enum CollectionMode {
    HttpFeed = "HttpFeed",
    McpDesktop = "McpDesktop"
}
export interface RoomMonitorOptions {
    enabled: boolean;
    pollingIntervalSeconds: number;
    feedUrl: string | null;
    minGuaranteedUsd: number;
    collectionMode: CollectionMode;
    mcpWindowTitlePattern: string | null;
}
export interface FreerollTournament {
    id: string;
    room: PokerRoom;
    name: string;
    startUtc: Date;
    guaranteedUsd: number;
    passwordProtected: boolean;
    passwordHint: string | null;
    lobbyUrl: string | null;
    sourceMode: CollectionMode;
    lateRegMinutes: number;
}
export interface ITournamentProvider {
    room: PokerRoom;
    fetchUpcomingFreerolls(options: RoomMonitorOptions, signal: AbortSignal): Promise<FreerollTournament[]>;
}
//# sourceMappingURL=types.d.ts.map