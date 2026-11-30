import { PokerRoom, CollectionMode, type RoomMonitorOptions, type FreerollTournament, type ITournamentProvider } from "../types.js";
export declare abstract class BaseHttpProvider implements ITournamentProvider {
    abstract readonly room: PokerRoom;
    protected readonly userAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    fetchUpcomingFreerolls(options: RoomMonitorOptions, signal: AbortSignal): Promise<FreerollTournament[]>;
    protected fetchViaHttp(options: RoomMonitorOptions, signal: AbortSignal): Promise<FreerollTournament[]>;
    protected fetchViaMcp(options: RoomMonitorOptions, _signal: AbortSignal): Promise<FreerollTournament[]>;
    protected tryParseFreerollLine(rawLine: string, lobbyUrl: string | null, sourceMode: CollectionMode): FreerollTournament | null;
    private computeStableId;
    private captureLobbyLines;
}
//# sourceMappingURL=base-http-provider.d.ts.map