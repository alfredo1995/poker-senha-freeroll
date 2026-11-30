import { PokerRoom } from "../types.js";
import { BaseHttpProvider } from "./base-http-provider.js";
export type { RoomMonitorOptions } from "../types.js";
export { PokerRoom, CollectionMode } from "../types.js";
export declare class AcrProvider extends BaseHttpProvider {
    readonly room = PokerRoom.ACR;
    constructor();
}
export declare class GGPokerProvider extends BaseHttpProvider {
    readonly room = PokerRoom.GGPoker;
    constructor();
}
export declare class WptGlobalProvider extends BaseHttpProvider {
    readonly room = PokerRoom.WPT;
    constructor();
}
export declare class PokerStarsProvider extends BaseHttpProvider {
    readonly room = PokerRoom.PokerStars;
    constructor();
}
export declare class PartyPokerProvider extends BaseHttpProvider {
    readonly room = PokerRoom.PartyPoker;
    constructor();
}
export declare function createProvider(room: PokerRoom): BaseHttpProvider;
export declare function createAllProviders(): BaseHttpProvider[];
//# sourceMappingURL=index.d.ts.map