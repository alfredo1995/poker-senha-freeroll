import { PokerRoom, CollectionMode, type RoomMonitorOptions, type FreerollTournament } from "../types.js";
import { BaseHttpProvider } from "./base-http-provider.js";

export type { RoomMonitorOptions } from "../types.js";
export { PokerRoom, CollectionMode } from "../types.js";

export class AcrProvider extends BaseHttpProvider {
  public readonly room = PokerRoom.ACR;

  constructor() {
    super();
  }

  // Override with ACR-specific parsing if needed
}

export class GGPokerProvider extends BaseHttpProvider {
  public readonly room = PokerRoom.GGPoker;

  constructor() {
    super();
  }
}

export class WptGlobalProvider extends BaseHttpProvider {
  public readonly room = PokerRoom.WPT;

  constructor() {
    super();
  }
}

export class PokerStarsProvider extends BaseHttpProvider {
  public readonly room = PokerRoom.PokerStars;

  constructor() {
    super();
  }
}

export class PartyPokerProvider extends BaseHttpProvider {
  public readonly room = PokerRoom.PartyPoker;

  constructor() {
    super();
  }
}

export function createProvider(room: PokerRoom): BaseHttpProvider {
  switch (room) {
    case PokerRoom.ACR:
      return new AcrProvider();
    case PokerRoom.GGPoker:
      return new GGPokerProvider();
    case PokerRoom.WPT:
      return new WptGlobalProvider();
    case PokerRoom.PokerStars:
      return new PokerStarsProvider();
    case PokerRoom.PartyPoker:
      return new PartyPokerProvider();
    default:
      throw new Error(`Unknown poker room: ${room}`);
  }
}

export function createAllProviders(): BaseHttpProvider[] {
  return [
    new AcrProvider(),
    new GGPokerProvider(),
    new WptGlobalProvider(),
    new PokerStarsProvider(),
    new PartyPokerProvider(),
  ];
}