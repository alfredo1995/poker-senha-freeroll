import { createHash } from "node:crypto";
import { load } from "cheerio";
import {
  isTournamentActiveOrUpcoming,
  LATE_REG_WINDOW_MS,
} from "./tournament-status";
import type { PasswordStatus, PokerRoom } from "./types";

type ScraperSource = {
  name: string;
  url: string;
  rooms: readonly PokerRoom[];
  format:
    | "freerolls-brasil"
    | "labeled-posts"
    | "acr-official-schedule"
    | "cardmates-daily"
    | "cardmates-weekly"
    | "password-cards"
    | "freerollpass"
    | "suprema-public-schedule"
    | "freerollsdb"
    | "freeroll-today"
    | "freeroll-tracker"
    | "pokernews"
    | "rakeback"
    | "universal-poker"
    | "natural8-official"
    | "unibet-freerollsdb"
    | "raketherake"
    | "freerollpass-room"
    | "ipoker-network"
    | "partypoker-hourly"
    | "betmgm-borgata"
    | "wsop-com"
    | "gipsyteam"
    | "freerollpasswords-com"
    | "pokerfreerollpasswords"
    | "worldpokerdeals"
    | "anygamesir"
    | "pokerdicas"
    | "mundopoker"
    | "coinpoker-promotions"
    | "playfreerolls-coinpoker"
    | "findpokertournaments-coinpoker";
  allowNoPassword?: boolean;
};

export type ScrapedTournament = {
  id: string;
  room: PokerRoom;
  name: string;
  start_at: string;
  guaranteed_usd: number | null;
  password: string | null;
  password_status: PasswordStatus;
  password_available_at: string | null;
  source_name: string;
  source_url: string;
  updated_at: string;
};

export type SourceOutcome = {
  source: string;
  records: number;
  error?: string;
};

const freerollsBrasilRooms: readonly PokerRoom[] = [
  "GGPoker",
  "ACR",
  "WPT",
  "888poker",
  "PartyPoker",
];

const freerollPassRooms: readonly PokerRoom[] = [
  "GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming",
];

const sources: ScraperSource[] = [
  {
    name: "ACR Poker (oficial)",
    url: "https://www.acrpoker.eu/promotions/freerolls/",
    rooms: ["ACR"],
    format: "acr-official-schedule",
  },
  ...freerollsBrasilRooms.map((room) => ({
    name: "Freerolls Brasil",
    url: `https://freerollsbrasil.com.br/salas/${roomPath(room)}`,
    rooms: [room],
    format: "freerolls-brasil" as const,
  })),
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/ggpoker/",
    rooms: ["GGPoker"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/acr-poker/",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/wpt-global/",
    rooms: ["WPT"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/pokerstars/",
    rooms: ["PokerStars"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords",
    url: "https://freeroll-password.com/888poker/",
    rooms: ["888poker"],
    format: "labeled-posts",
  },
  {
    name: "ACR Freeroll Passwords USA",
    url: "https://freerollpasswordsusa.com/poker/americascardroom/",
    rooms: ["ACR"],
    format: "labeled-posts",
  },
  {
    name: "Freeroll Passwords (verificação)",
    url: "https://freeroll-passwords.com/pt-br/freerolls/today/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "password-cards",
  },
  {
    name: "Freeroll Passwords (verificação)",
    url: "https://freeroll-passwords.com/pt-br/freerolls/tomorrow/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "password-cards",
  },
  {
    name: "Poker Freeroll Passwords",
    url: "https://freerollpasswords.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker"],
    format: "labeled-posts",
  },
  {
    name: "GipsyTeam Freerolls",
    url: "https://gipsyteam.com.br/freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "gipsyteam",
    allowNoPassword: true,
  },
  {
    name: "FreerollPasswords.com",
    url: "https://freerollpasswords.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "freerollpasswords-com",
    allowNoPassword: true,
  },
  {
    name: "Poker Freeroll Passwords BR",
    url: "https://pokerfreerollpasswords.com/pt-br/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "pokerfreerollpasswords",
    allowNoPassword: true,
  },
  {
    name: "World Poker Deals Freerolls",
    url: "https://br.worldpokerdeals.com/promotions/freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "Natural8", "Unibet", "JackPoker"],
    format: "worldpokerdeals",
    allowNoPassword: true,
  },
  {
    name: "GipsyTeam Salas Freerolls",
    url: "https://www.gipsyteam.com.br/salas-de-poker/freerolls",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "PokerKing", "YaPoker", "BetOnline", "TigerGaming"],
    format: "gipsyteam",
    allowNoPassword: true,
  },
  {
    name: "AnyGamesir Freerolls",
    url: "https://anygamesir.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "anygamesir",
    allowNoPassword: true,
  },
  {
    name: "PokerDicas Freerolls",
    url: "https://pokerdicas.com/freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "pokerdicas",
    allowNoPassword: true,
  },
  {
    name: "Mundo Poker Freerolls",
    url: "https://mundopoker.com.br/tag/freeroll/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar"],
    format: "mundopoker",
    allowNoPassword: true,
  },
  {
    name: "CoinPoker Promotions",
    url: "https://coinpoker.com/promotions/",
    rooms: ["CoinPoker"],
    format: "coinpoker-promotions",
    allowNoPassword: true,
  },
  {
    name: "PlayFreerolls CoinPoker",
    url: "https://playfreerolls.com/rooms/coinpoker",
    rooms: ["CoinPoker"],
    format: "playfreerolls-coinpoker",
    allowNoPassword: true,
  },
  {
    name: "FindPokerTournaments CoinPoker",
    url: "https://findpokertournaments.com/freerolls/coinpoker-level-up/",
    rooms: ["CoinPoker"],
    format: "findpokertournaments-coinpoker",
    allowNoPassword: true,
  },
  {
    name: "Cardmates",
    url: "https://cardmates.com.br/freerolls/888poker",
    rooms: ["888poker"],
    format: "cardmates-daily",
  },
  {
    name: "Cardmates",
    url: "https://cardmates.com.br/freerolls/cardmates",
    rooms: ["GGPoker", "888poker", "7K Poker"],
    format: "cardmates-weekly",
  },
  {
    name: "Cardmates PokerStars",
    url: "https://cardmates.com.br/freerolls/pokerstars",
    rooms: ["PokerStars"],
    format: "cardmates-daily",
  },
  {
    name: "PokerNews BR Freerolls",
    url: "https://br.pokernews.com/freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming", "Natural8", "Unibet", "JackPoker"],
    format: "pokernews",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass",
    url: "https://freerollpass.com/pt",
    rooms: freerollPassRooms,
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass CoinPoker",
    url: "https://freerollpass.com/pt/coinpoker",
    rooms: ["CoinPoker"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass RedStar Poker",
    url: "https://freerollpass.com/pt/redstarpoker",
    rooms: ["RedStar"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass PokerKing",
    url: "https://freerollpass.com/pt/pokerking",
    rooms: ["PokerKing"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass YaPoker",
    url: "https://freerollpass.com/yapoker",
    rooms: ["YaPoker"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass BetOnline",
    url: "https://freerollpass.com/betonlinepoker",
    rooms: ["BetOnline"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass TigerGaming",
    url: "https://freerollpass.com/tigergaming",
    rooms: ["TigerGaming"],
    format: "freerollpass",
    allowNoPassword: true,
  },
  ...([
    ["GGPoker", "ggpoker"],
    ["ACR", "acrpoker"],
    ["WPT", "wptglobal"],
    ["PokerStars", "pokerstars"],
    ["888poker", "888poker"],
    ["PartyPoker", "partypoker"],
  ] as const).map(([room, slug]) => ({
    name: `FreerollPass ${room}`,
    url: `https://freerollpass.com/pt/${slug}`,
    rooms: [room],
    format: "freerollpass" as const,
    allowNoPassword: true,
  })),
  {
    name: "Torneos.Poker Suprema",
    url: "https://torneos.poker/sala/suprema-poker/",
    rooms: ["Suprema"],
    format: "suprema-public-schedule",
    allowNoPassword: true,
  },
  {
    name: "FreerollsDB",
    url: "https://freerollsdb.com/poker-freeroll-passwords",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming"],
    format: "freerollsdb",
    allowNoPassword: true,
  },
  {
    name: "Freeroll.today RedStar",
    url: "https://freeroll.today/redstar-poker-freeroll-passwords/",
    rooms: ["RedStar"],
    format: "freeroll-today",
    allowNoPassword: true,
  },
  {
    name: "Freeroll.today PokerKing",
    url: "https://freeroll.today/pokerking-freeroll-passwords/",
    rooms: ["PokerKing"],
    format: "freeroll-today",
    allowNoPassword: true,
  },
  {
    name: "FreerollTracker",
    url: "https://www.freerolltracker.com/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming"],
    format: "freeroll-tracker",
    allowNoPassword: true,
  },
  {
    name: "PokerNews Freerolls",
    url: "https://www.pokernews.com/freerolls/",
    rooms: ["GGPoker", "ACR", "WPT", "PokerStars", "888poker", "PartyPoker", "CoinPoker", "RedStar", "ChampionPoker", "KKPoker", "PokerKing", "Ignition", "YaPoker", "BetOnline", "TigerGaming", "Natural8", "Unibet", "JackPoker"],
    format: "pokernews",
    allowNoPassword: true,
  },
  {
    name: "Rakeback.com ACR Freerolls",
    url: "https://www.rakeback.com/americas-cardroom/freeroll-passwords/",
    rooms: ["ACR", "YaPoker", "PokerKing", "BetOnline", "TigerGaming"],
    format: "rakeback",
    allowNoPassword: true,
  },
  {
    name: "Universal Poker Freerolls",
    url: "https://universalpoker.com/freerolls",
    rooms: ["ACR", "888poker", "PartyPoker", "PokerStars", "GGPoker", "WPT"],
    format: "universal-poker",
    allowNoPassword: true,
  },
  {
    name: "Natural8 Hourly Freerolls",
    url: "https://www.natural8.com/en/promotions/hourly-freerolls",
    rooms: ["Natural8"],
    format: "natural8-official",
    allowNoPassword: true,
  },
  {
    name: "Unibet FreerollsDB",
    url: "https://freerollsdb.com/unibet",
    rooms: ["Unibet"],
    format: "unibet-freerollsdb",
    allowNoPassword: true,
  },
  {
    name: "RakeTheRake Freerolls",
    url: "https://www.raketherake.com/poker/freerolls/",
    rooms: ["Natural8", "GGPoker", "ACR", "PokerStars", "888poker", "PartyPoker", "Unibet", "JackPoker"],
    format: "raketherake",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass JackPoker",
    url: "https://freerollpass.com/jackpoker",
    rooms: ["JackPoker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Natural8",
    url: "https://freerollpass.com/natural8",
    rooms: ["Natural8"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass 7K Poker",
    url: "https://freerollpass.com/7kpoker",
    rooms: ["7K Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Unibet",
    url: "https://freerollpass.com/unibet",
    rooms: ["Unibet"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass HighStakes",
    url: "https://freerollpass.com/highstakes",
    rooms: ["HighStakes"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Stake Poker",
    url: "https://freerollpass.com/stake",
    rooms: ["Stake Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass BCPoker",
    url: "https://freerollpass.com/bcpoker",
    rooms: ["BC Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass QQPK",
    url: "https://freerollpass.com/qqpk",
    rooms: ["QQPK"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass 1WIN Poker",
    url: "https://freerollpass.com/1win",
    rooms: ["1WIN Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Ozoon Poker",
    url: "https://freerollpass.com/ozoon",
    rooms: ["Ozoon Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass MPL Poker",
    url: "https://freerollpass.com/mpl",
    rooms: ["MPL Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "iPoker Network Freerolls (Bet365, William Hill, Betfair, Paddy Power, Sky)",
    url: "https://www.pokerglobal.info/poker-rooms/bet365/freerolls/schedule/",
    rooms: ["Bet365", "William Hill", "Betfair", "Paddy Power", "Sky Poker"],
    format: "ipoker-network",
    allowNoPassword: true,
  },
  {
    name: "PartyPoker Round the Clock Freerolls",
    url: "https://www.partypoker.com/en/poker/offers/round-the-clock-freerolls",
    rooms: ["PartyPoker"],
    format: "partypoker-hourly",
    allowNoPassword: true,
  },
  {
    name: "BetMGM / Borgata Daily C-Note Freerolls",
    url: "https://www.pokernews.com/us-poker/nj/best-new-jersey-poker-freerolls.htm",
    rooms: ["BetMGM", "Borgata"],
    format: "betmgm-borgata",
    allowNoPassword: true,
  },
  {
    name: "WSOP.com Freerolls & Satellites",
    url: "https://www.pokernews.com/freerolls/",
    rooms: ["WSOP.com", "GGPoker"],
    format: "wsop-com",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Bet365",
    url: "https://freerollpass.com/bet365",
    rooms: ["Bet365"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass William Hill",
    url: "https://freerollpass.com/williamhillpoker",
    rooms: ["William Hill"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Betfair",
    url: "https://freerollpass.com/betfair",
    rooms: ["Betfair"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Paddy Power",
    url: "https://freerollpass.com/paddypower",
    rooms: ["Paddy Power"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Sky Poker",
    url: "https://freerollpass.com/sky",
    rooms: ["Sky Poker"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass BetMGM",
    url: "https://freerollpass.com/betmgm",
    rooms: ["BetMGM"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
  {
    name: "FreerollPass Borgata",
    url: "https://freerollpass.com/borgata",
    rooms: ["Borgata"],
    format: "freerollpass-room",
    allowNoPassword: true,
  },
];

const roomAliases: Record<string, PokerRoom> = {
  acr: "ACR",
  "acr poker": "ACR",
  americascardroom: "ACR",
  "americas cardroom": "ACR",
  ggpoker: "GGPoker",
  wpt: "WPT",
  "wpt global": "WPT",
  pokerstars: "PokerStars",
  "888poker": "888poker",
  "888 poker": "888poker",
  partypoker: "PartyPoker",
  "party poker": "PartyPoker",
  coinpoker: "CoinPoker",
  "coin poker": "CoinPoker",
  "redstar poker": "RedStar",
  redstar: "RedStar",
  pppoker: "PPPoker",
  suprema: "Suprema",
  "suprema poker": "Suprema",
  "7k poker": "7K Poker",
  "7k": "7K Poker",
  championpoker: "ChampionPoker",
  "champion poker": "ChampionPoker",
  kkpoker: "KKPoker",
  "kk poker": "KKPoker",
  pokerking: "PokerKing",
  "poker king": "PokerKing",
  ignition: "Ignition",
  "ignition poker": "Ignition",
  "ignition usa&australia": "Ignition",
  yapoker: "YaPoker",
  "ya poker": "YaPoker",
  betonline: "BetOnline",
  "betonline poker": "BetOnline",
  tigergaming: "TigerGaming",
  "tiger gaming": "TigerGaming",
  "tiger poker": "TigerGaming",
  natural8: "Natural8",
  "natural 8": "Natural8",
  unibet: "Unibet",
  jackpoker: "JackPoker",
  "jack poker": "JackPoker",
  "1win poker": "1WIN Poker",
  "1win": "1WIN Poker",
  bcpoker: "BC Poker",
  "bc poker": "BC Poker",
  qqpk: "QQPK",
  stake: "Stake Poker",
  "stake poker": "Stake Poker",
  highstakes: "HighStakes",
  "high stakes": "HighStakes",
  ozoon: "Ozoon Poker",
  "ozoon poker": "Ozoon Poker",
  mpl: "MPL Poker",
  "mpl poker": "MPL Poker",
  bet365: "Bet365",
  "bet365 poker": "Bet365",
  "william hill": "William Hill",
  williamhill: "William Hill",
  "william hill poker": "William Hill",
  betfair: "Betfair",
  "betfair poker": "Betfair",
  "paddy power": "Paddy Power",
  paddypower: "Paddy Power",
  "paddy power poker": "Paddy Power",
  sky: "Sky Poker",
  "sky poker": "Sky Poker",
  "betmgm": "BetMGM",
  "bet mgm": "BetMGM",
  "betmgm poker": "BetMGM",
  borgata: "Borgata",
  "borgata poker": "Borgata",
  "wsop": "WSOP.com",
  "wsop.com": "WSOP.com",
  "wsop poker": "WSOP.com",
};

const passwordStatusRank: Record<PasswordStatus, number> = {
  unknown: 0,
  none: 1,
  pending: 2,
  available: 3,
};

function roomPath(room: PokerRoom): string {
  switch (room) {
    case "GGPoker":
      return "ggpoker.html";
    case "ACR":
      return "acrpoker.html";
    case "WPT":
      return "wptglobal.html";
    case "PokerStars":
      return "pokerstars.html";
    case "888poker":
      return "888poker.html";
    case "PartyPoker":
      return "partypoker.html";
    default:
      return `${room.toLowerCase().replace(/[^a-z0-9]/g, "")}.html`;
  }
}

function getRoom(value: string, allowedRooms: readonly PokerRoom[]) {
  const room = roomAliases[value.trim().toLowerCase()];
  return room && allowedRooms.includes(room) ? room : undefined;
}

function extractText(html: string): string {
  const $ = load(html);
  $("script, style, noscript, svg").remove();
  const bodyHtml = $("body").html() ?? html;
  const withBreaks = bodyHtml
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|article|section|tr)>/gi, "\n");
  return load(withBreaks)
    .text()
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+(Poker Room|Date|Time|Prize Pool|Name|ID|Buy-in|Password|Sala|Senha):/gi, "\n$1:")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function parsePassword(value: string | undefined): {
  password: string | null;
  status: PasswordStatus;
} {
  if (!value) return { password: null, status: "unknown" };
  const normalized = value.trim();
  if (
    /^(em breve|a definir|aguardando(?:\s+.*)?|coming soon|password soon(?:\b.*)?)$/i.test(normalized) ||
    /\b(?:will be posted|password soon)\b/i.test(normalized) ||
    /\b(?:telegram|grupo|canal|ser[aá] divulgad[oa]|ser[aá] publicad[oa]|sai\s+[àa]s)\b/i.test(
      normalized,
    )
  ) {
    return { password: null, status: "pending" };
  }
  if (/^(?:no|none|open|sem senha|aberto|not required)(?:\b|[,.])|^[-–—]$/i.test(normalized)) {
    return { password: null, status: "none" };
  }
  return { password: normalized, status: "available" };
}

function parseClock(value: string) {
  const match = value.match(
    /(\d{1,2})[:.-](\d{2})(?:\s*(?:GMT|UTC)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?)?/i,
  );
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return undefined;

  const offset = match[3]
    ? (match[3] === "+" ? 1 : -1) *
      (Number(match[4]) * 60 + Number(match[5] ?? 0))
    : undefined;
  return { hour, minute, offsetMinutes: offset };
}

function brazilParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function zonedLocalToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
) {
  const wallTime = Date.UTC(year, month - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(wallTime));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const representedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
  );
  return new Date(wallTime - (representedAsUtc - wallTime));
}

function brazilLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
) {
  return zonedLocalToUtc("America/Sao_Paulo", year, month, day, hour, minute);
}

function parseEnglishDate(value: string) {
  const match = value.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s*(\d{4})?\b/i,
  );
  if (!match) return undefined;
  const month = new Date(`${match[1]} 1, 2000`).getMonth() + 1;
  return { month, day: Number(match[2]), year: Number(match[3]) || undefined };
}

function parseStartAt(dateText: string, timeText: string, now: Date) {
  const clock = parseClock(timeText);
  if (!clock) return undefined;

  const englishDate = parseEnglishDate(dateText);
  if (englishDate) {
    const currentYear = brazilParts(now).year;
    const year = englishDate.year ?? Number(currentYear);
    if (clock.offsetMinutes !== undefined) {
      return new Date(
        Date.UTC(year, englishDate.month - 1, englishDate.day, clock.hour, clock.minute) -
          clock.offsetMinutes * 60_000,
      );
    }
    return brazilLocalToUtc(year, englishDate.month, englishDate.day, clock.hour, clock.minute);
  }

  const brazilDate = dateText.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\b/);
  if (!brazilDate) return undefined;
  let year = Number(brazilDate[3] ?? brazilParts(now).year);
  let date = brazilLocalToUtc(
    year,
    Number(brazilDate[2]),
    Number(brazilDate[1]),
    clock.hour,
    clock.minute,
  );
  if (!brazilDate[3] && date.getTime() < now.getTime() - 7 * 86_400_000) {
    year += 1;
    date = brazilLocalToUtc(
      year,
      Number(brazilDate[2]),
      Number(brazilDate[1]),
      clock.hour,
      clock.minute,
    );
  }
  return date;
}

function parseMoney(value: string | undefined) {
  if (!value) return null;
  const tickets = value.match(/(\d+)\s*x\s*\$\s*(\d+(?:\.\d{1,2})?)\s*tickets?/i);
  if (tickets) return Number(tickets[1]) * Number(tickets[2]);
  const match = value.replace(/,/g, "").match(/\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const amount = Number(match[0]);
  if (!Number.isFinite(amount)) return null;
  return /\bR\s*\$/i.test(value) ? amount * 0.2 : amount;
}

function makeTournament(
  source: ScraperSource,
  room: PokerRoom,
  name: string,
  dateText: string,
  timeText: string,
  prizeText: string | undefined,
  passwordText: string | undefined,
  now: Date,
  startAtOverride?: Date,
): ScrapedTournament | undefined {
  const startAt = startAtOverride ?? parseStartAt(dateText, timeText, now);
  const rawName = name.trim().replace(/\s+/g, " ");
  const cleanName =
    /\bcardmates\b/i.test(rawName) && /\bfreeroll\b/i.test(rawName)
      ? room === "888poker"
        ? "Cardmates 888poker Freeroll"
        : room === "GGPoker"
          ? "Cardmates GGPoker Freeroll"
          : rawName
      : rawName;
  if (!startAt || !cleanName) return undefined;
  if (!isTournamentActiveOrUpcoming(startAt, now)) return undefined;
  if (startAt.getTime() > now.getTime() + 14 * 86_400_000) return undefined;

  const parsedPassword = parsePassword(passwordText);
  const passwordProvidedLater =
    /available|dispon[ií]vel|will be available/i.test(passwordText ?? "") &&
    ["freerollpass", "freerollsdb", "freeroll-today"].includes(source.format);
  const passwordNotRequired =
    source.allowNoPassword &&
    /n[aã]o requerida|not required|no password(?: needed)?|sem senha/i.test(passwordText ?? "");
const { password, status } =
    passwordProvidedLater
      ? { password: null, status: "pending" as const }
      : passwordNotRequired
        ? { password: null, status: "none" as const }
        : parsedPassword;
  const prize = parseMoney(prizeText);
  // Allow any prize amount (including null/unknown).
  // Allow "none" password status (open freerolls) for all sources.
  let passwordAvailableAt: string | null = null;
  if (status === "pending") {
    const releaseClock = passwordText?.match(/\b(?:Ã s|as|at)\s*(\d{1,2})[:h](\d{2})\b/i);
    if (releaseClock) {
      const hour = Number(releaseClock[1]);
      const minute = Number(releaseClock[2]);
      if (hour <= 23 && minute <= 59) {
        const startParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
        }).formatToParts(startAt);
        const values = Object.fromEntries(startParts.map(({ type, value }) => [type, value]));
        passwordAvailableAt = brazilLocalToUtc(Number(values.year), Number(values.month), Number(values.day), hour, minute).toISOString();
      }
    } else if (/\b(?:30|trinta)\s*(?:min(?:utos?)?)\s*antes\b/i.test(passwordText ?? "")) {
      passwordAvailableAt = new Date(startAt.getTime() - 30 * 60_000).toISOString();
    }
  }
  const id = createHash("sha256")
    .update(`${room}:${cleanName.toLocaleLowerCase("en-US")}:${startAt.toISOString()}`)
    .digest("hex")
    .slice(0, 32);

  return {
    id,
    room,
    name: cleanName,
    start_at: startAt.toISOString(),
    guaranteed_usd: prize,
    password,
    password_status: status,
    password_available_at: passwordAvailableAt,
    source_name: source.name,
    source_url: source.url,
    updated_at: now.toISOString(),
  };
}

function parseBrazilCards(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.tc-card").each((_, element) => {
    const card = $(element);
    const title = card.find(".tc-title").first().text().trim();
    const time = card.find(".tc-start-time").first().text().trim();
    const date = card.find(".tc-start-date").first().text().trim();
    const values = new Map<string, string>();

    card.find(".tc-meta-item").each((__, item) => {
      const meta = $(item);
      const label = meta.find(".tc-meta-k").first().text().trim().toLowerCase();
      const value = meta
        .clone()
        .children(".tc-meta-k")
        .remove()
        .end()
        .text()
        .trim()
        .replace(/\s+/g, " ");
      if (label) values.set(label, value);
    });

    const room = getRoom(values.get("sala") ?? "", source.rooms);
    if (!room) return;
    const tournament = makeTournament(
      source,
      room,
      title,
      date,
      time,
      values.get("prizepool") ?? values.get("premiação"),
      values.get("senha"),
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseCardmatesDaily(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const heading = $("h1, h2, h3, h4")
    .filter((_, element) => /senhas de freeroll hoje/i.test($(element).text()))
    .first();
  const dateText = heading
    .text()
    .match(/\b\d{1,2}\/\d{1,2}(?:\/\d{4})?\b/)?.[0];
  if (!dateText) return [];

  let table = heading.nextAll().find("table").first();
  if (!table.length) {
    table = heading.parent().nextAll().find("table").first();
  }
  if (!table.length) return [];

  const headers = table
    .find("tr")
    .first()
    .find("th, td")
    .toArray()
    .map((cell) => $(cell).text());
  const indexes = cardmatesColumnIndexes(headers);
  if (indexes.room < 0 || indexes.name < 0 || indexes.time < 0) return [];

  const results: ScrapedTournament[] = [];
  const rows = table.find("tr").toArray().slice(1);
  for (const row of rows) {
    const cells = $(row).find("th, td").toArray();
    const value = (index: number) =>
      index < 0 || !cells[index] ? "" : $(cells[index]).text().trim();
    const room = getRoom(value(indexes.room), source.rooms);
    const name = value(indexes.name);
    const rowDate = value(indexes.date) || dateText;
    const timeText = value(indexes.time);
    if (!room || !name) continue;

    const times = timeText.match(/\b\d{1,2}[:.]\d{2}\b/g) ?? [];
    for (const time of times) {
      const tournament = makeTournament(
        source,
        room,
        name,
        rowDate,
        time,
        value(indexes.prize),
        value(indexes.password),
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function cardmatesColumnIndexes(headers: string[]) {
  const indexes = {
    room: -1,
    name: -1,
    date: -1,
    time: -1,
    prize: -1,
    password: -1,
  };
  headers.forEach((header, index) => {
    const label = header
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
    if (label.includes("sala") || label.includes("room")) indexes.room = index;
    else if (label.includes("torneio") || label.includes("tournament")) indexes.name = index;
    else if (label.includes("data") || label.includes("date")) indexes.date = index;
    else if (label.includes("horario") || label.includes("time")) indexes.time = index;
    else if (label.includes("premi") || label.includes("prize")) indexes.prize = index;
    else if (label.includes("senha") || label.includes("password")) indexes.password = index;
  });
  return indexes;
}

function parseCardmatesWeekly(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const heading = $("h1, h2, h3, h4")
    .filter((_, element) => /agenda semanal do cardmates freeroll/i.test($(element).text()))
    .first();
  if (!heading.length) return [];

  const table = heading.nextAll().find("table").first();
  if (!table.length) return [];

  const headers = table
    .find("tr")
    .first()
    .find("th, td")
    .toArray()
    .map((cell) => $(cell).text());
  const indexes = cardmatesColumnIndexes(headers);
  if (indexes.room < 0 || indexes.name < 0 || indexes.time < 0) return [];

  const brazilDate = brazilParts(now);
  const currentDate = new Date(
    Date.UTC(
      Number(brazilDate.year),
      Number(brazilDate.month) - 1,
      Number(brazilDate.day),
    ),
  );
  const currentWeekday = currentDate.getUTCDay();
  const weekdayIndexes = [
    "domingo",
    "segunda",
    "terca",
    "quarta",
    "quinta",
    "sexta",
    "sabado",
  ];
  const results: ScrapedTournament[] = [];

  for (const row of table.find("tr").toArray().slice(1)) {
    const cells = $(row).find("th, td").toArray();
    const value = (index: number) =>
      index < 0 || !cells[index] ? "" : $(cells[index]).text().trim();
    const room = getRoom(value(indexes.room), source.rooms);
    const name = value(indexes.name);
    const schedule = value(indexes.time)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const weekday = schedule.match(
      /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?\b/,
    )?.[1];
    const weekdayIndex = weekday ? weekdayIndexes.indexOf(weekday) : -1;
    const clock = parseClock(value(indexes.time));
    if (!room || !name || weekdayIndex < 0 || !clock) continue;

    let daysUntil = (weekdayIndex - currentWeekday + 7) % 7;
    let startAt = brazilLocalToUtc(
      Number(brazilDate.year),
      Number(brazilDate.month),
      Number(brazilDate.day) + daysUntil,
      clock.hour,
      clock.minute,
    );
    if (startAt.getTime() < now.getTime() - LATE_REG_WINDOW_MS) {
      daysUntil += 7;
      startAt = brazilLocalToUtc(
        Number(brazilDate.year),
        Number(brazilDate.month),
        Number(brazilDate.day) + daysUntil,
        clock.hour,
        clock.minute,
      );
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      value(indexes.prize),
      value(indexes.password),
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  }

  return results;
}

function parseLabeledPosts(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const lines = extractText(html).split("\n");
  const results: ScrapedTournament[] = [];
  let current: Record<string, string> | undefined;

  const finishRecord = () => {
    if (!current) return;
    const room = getRoom(current.room ?? "", source.rooms);
    if (!room) return;
    const tournament = makeTournament(
      source,
      room,
      current.name ?? "",
      current.date ?? "",
      current.time ?? "",
      current.prize ?? "",
      current.password,
      now,
    );
    if (tournament) results.push(tournament);
  };

  for (const line of lines) {
    const roomLine = line.match(/^(?:Poker Room|Sala):\s*(.+)$/i);
    if (roomLine) {
      finishRecord();
      current = { room: roomLine[1] };
      continue;
    }
    if (!current) continue;

    const field = line.match(/^(Date|Time|Prize Pool|Name|Password):\s*(.*)$/i);
    if (!field) continue;
    switch (field[1].toLowerCase()) {
      case "date":
        current.date = field[2];
        break;
      case "time":
        current.time = field[2];
        break;
      case "prize pool":
        current.prize = field[2];
        break;
      case "name":
        current.name = field[2];
        break;
      case "password":
        current.password = field[2];
        finishRecord();
        current = undefined;
        break;
    }
  }
  finishRecord();
  return results;
}

function parsePasswordCards(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.market-item").each((_, element) => {
    const card = $(element);
    const room = getRoom(card.attr("data-room") ?? "", source.rooms);
    const name = card.find("h3").first().text().trim();
    const startAtText = card.attr("data-start") ?? "";
    const startAt = new Date(startAtText);
    const currency = card.attr("data-currency");
    if (
      !room ||
      !name ||
      !Number.isFinite(startAt.getTime()) ||
      (currency && currency !== "USD")
    ) {
      return;
    }

    const passwordState = card.attr("data-password-state");
    const hasVerifiedPassword = card.attr("data-password-live") === "1";
    const hasNoPassword =
      card.attr("data-without-password") === "true" || passwordState === "none";
    const password = hasVerifiedPassword
      ? card.find(".password strong").first().text().trim()
      : hasNoPassword
        ? "sem senha"
        : "aguardando confirmação da senha";
    const prize = card.attr("data-prize-known") === "true"
      ? card.attr("data-prize")
      : undefined;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollPass(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("li.row.bg-list").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".title-room").first().clone().children().remove().end().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.find(".fl-text-name").first().text().trim();

    const col4Elements = card.find(".col-4");
    if (col4Elements.length < 2) return;

    const firstCol = $(col4Elements[0]).children("div").map((__, child) => $(child).text().trim()).get();
    const time = firstCol.find((value) => /^\d{1,2}:\d{2}$/.test(value));
    const date = firstCol.find((value) => /^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(value));

    const secondCol = $(col4Elements[1]).children("div").map((__, child) => $(child).text().trim()).get();
    const displayedPrize = secondCol.find((value) => /\$|€|₮|R\s*\$/i.test(value)) ?? "";

    const details = card.find(".d-table").text().trim();
    const prizeText = `${displayedPrize} ${details}`.trim();

    if (
      !room ||
      !name ||
      !time ||
      !date ||
      /not a freeroll|não é freeroll|buy[ -]?in\s*\$?\s*0?\.\d/i.test(`${name} ${details}`)
    ) {
      return;
    }

    const passwordInfo = card
      .find("div[id]")
      .filter((__, child) => $(child).find("strong").length > 0)
      .first();
    const password = passwordInfo.length
      ? passwordInfo.text().replace(/^\s*Senha\s*:\s*/i, "").trim()
      : undefined;
    const tournament = makeTournament(
      source,
      room,
      name,
      date,
      time,
      prizeText,
      password,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseSupremaSchedule(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.kkr-tournament.kkr-freeroll").each((_, element) => {
    const card = $(element);
    const startAtValue = card.attr("data-start");
    const startAt = startAtValue ? new Date(startAtValue) : undefined;
    const name = card.find(".kkr-identity h3").first().text().trim();
    const prize = card.find(".kkr-gtd strong").first().text().trim();
    if (!startAt || !Number.isFinite(startAt.getTime()) || !name) return;

    const tournament = makeTournament(
      source,
      "Suprema",
      name,
      "",
      "",
      prize,
      "sem senha",
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollsDb(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr").each((_, element) => {
    const cells = $(element).find("td");
    if (cells.length < 5) return;
    const room = getRoom($(cells[0]).text(), source.rooms);
    const startText = $(cells[1]).find("[data-iso]").attr("data-iso");
    const startAt = startText ? new Date(startText) : undefined;
    const name = $(cells[2]).text().trim();
    const password = $(cells[3]).text().trim();
    const prize = $(cells[4]).text().trim();
    if (!room || !startAt || !Number.isFinite(startAt.getTime()) || !name) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollToday(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("article.ftc").each((_, element) => {
    const card = $(element);
    const timestamp = Number(card.attr("data-ts"));
    const startAt = new Date(timestamp * 1000);
    const name = card.find(".ftc-name").first().text().trim();
    const room = getRoom(card.find(".ftc-room").first().text(), source.rooms);
    const prize = card.find(".ftc-prize b").first().text().trim();
    const password = card.find(".ftc-pwtxt").first().text().trim();
    if (!Number.isFinite(timestamp) || !name || !room) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prize,
      password,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollTracker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 4) return;

    const roomLink = $(cells[0]).find('a[href^="/play/"]').first();
    const roomLabel = roomLink.find("img[alt]").first().attr("alt") ??
      roomLink.find("p").eq(1).text().trim();
    const room = getRoom(roomLabel, source.rooms);
    const name = roomLink.find("p").first().text().trim();
    const timing = $(cells[1]).text().match(
      /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{1,2}:\d{2})\s+UTC\b/i,
    );
    if (!room || !name || !timing) return;

    const currentYear = brazilParts(now).year;
    let startAt = parseStartAt(
      `${timing[1]} ${timing[2]}, ${currentYear}`,
      `${timing[3]} GMT+0`,
      now,
    );
    if (!startAt) return;
    if (startAt.getTime() < now.getTime() - 7 * 86_400_000) {
      const parts = brazilParts(startAt);
      startAt = parseStartAt(
        `${timing[1]} ${timing[2]}, ${Number(parts.year) + 1}`,
        `${timing[3]} GMT+0`,
        now,
      );
      if (!startAt) return;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      $(cells[2]).text().trim(),
      $(cells[3]).text().trim(),
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseAcrOfficialSchedule(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const schedule = new Map<string, { hour: number; minute: number; name: string }[]>();
  let currentDay: string | undefined;

  $("table tr").each((_, row) => {
    const cells = $(row)
      .find("th, td")
      .toArray()
      .map((cell) => $(cell).text().replace(/\s+/g, " ").trim());
    if (cells.length < 2) return;

    const day = cells[0].toUpperCase().match(
      /^(SUNDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY)\b/,
    )?.[1];
    if (day) {
      currentDay = day;
      return;
    }

    const time = cells[0].match(/^(\d{1,2}):(\d{2})$/);
    if (!currentDay || !time || !cells[1]) return;

    const events = schedule.get(currentDay) ?? [];
    events.push({ hour: Number(time[1]), minute: Number(time[2]), name: cells[1] });
    schedule.set(currentDay, events);
  });

  const localDateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const localDate = Object.fromEntries(
    localDateParts.map(({ type, value }) => [type, value]),
  );
  const results: ScrapedTournament[] = [];
  const earliest = now.getTime() - LATE_REG_WINDOW_MS;
  const latest = now.getTime() + 24 * 60 * 60_000;

  for (let offset = 0; offset <= 1; offset += 1) {
    const date = new Date(
      Date.UTC(
        Number(localDate.year),
        Number(localDate.month) - 1,
        Number(localDate.day) + offset,
      ),
    );
    const weekday = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "long",
    })
      .format(date)
      .toUpperCase();

    for (const event of schedule.get(weekday) ?? []) {
      const startAt = zonedLocalToUtc(
        "America/New_York",
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        date.getUTCDate(),
        event.hour,
        event.minute,
      );
      if (startAt.getTime() < earliest || startAt.getTime() > latest) continue;

      const tournament = makeTournament(
        source,
        "ACR",
        event.name,
        "",
        "",
        "$50",
        undefined,
        now,
        startAt,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parsePokerNews(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, article.freeroll").each((_, element) => {
    const card = $(element);
    const roomName = card.find("[data-room], .room, .poker-room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.find("[data-name], .name, .title, h3, h4").first().text().trim();
    const timeText = card.find("[data-time], .time, .start-time").first().text().trim();
    const dateText = card.find("[data-date], .date, .start-date").first().text().trim();
    const prizeText = card.find("[data-prize], .prize, .prize-pool, .guaranteed").first().text().trim();
    const passwordText = card.find("[data-password], .password, .code").first().text().trim();

    if (!room || !name || (!timeText && !dateText)) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  const text = extractText(html);
  const lines = text.split("\n");
  let current: Record<string, string> = {};

  for (const line of lines) {
    const roomMatch = line.match(/^(?:Poker Room|Room|Sala):\s*(.+)$/i);
    if (roomMatch) {
      if (current.name && current.room) {
        const room = getRoom(current.room, source.rooms);
        if (room) {
          const tournament = makeTournament(
            source,
            room,
            current.name,
            current.date || "",
            current.time || "",
            current.prize || "",
            current.password,
            now,
          );
          if (tournament) results.push(tournament);
        }
      }
      current = { room: roomMatch[1] };
      continue;
    }
    if (!current.room) continue;

    const field = line.match(/^(Date|Time|Prize Pool|Name|Password|Guaranteed):\s*(.*)$/i);
    if (field) {
      current[field[1].toLowerCase().replace(" ", "")] = field[2];
      if (field[1].toLowerCase() === "password") {
        const room = getRoom(current.room, source.rooms);
        if (room) {
          const tournament = makeTournament(
            source,
            room,
            current.name || "",
            current.date || "",
            current.time || "",
            current.prize || current.guaranteed || "",
            current.password,
            now,
          );
          if (tournament) results.push(tournament);
        }
        current = {};
      }
    }
  }

  return results;
}

function parseRakeback(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .freeroll-row, .freeroll-item").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());

    let roomName = "";
    let name = "";
    let timeText = "";
    let dateText = "";
    let prizeText = "";
    let passwordText = "";

    for (const cell of cells) {
      if (/americas\s*cardroom|acr|black\s*chip|ya\s*poker|poker\s*king|wpn/i.test(cell)) {
        roomName = cell;
      } else if (/\$\d+/.test(cell) && !timeText) {
        prizeText = cell;
      } else if (/^\d{1,2}:\d{2}/.test(cell)) {
        timeText = cell;
      } else if (/^\d{1,2}[./]\d{1,2}/.test(cell)) {
        dateText = cell;
      } else if (cell.length > 3 && cell.length < 50 && !/free|roll|daily|weekly/i.test(cell)) {
        name = cell;
      }
    }

    if (row.find("[data-password], .password").length) {
      passwordText = row.find("[data-password], .password").first().text().trim();
    }

    const room = getRoom(roomName, source.rooms);
    if (!room || !name) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseUniversalPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-card, .freeroll-item, article").each((_, element) => {
    const card = $(element);
    const roomName = card.attr("data-room") || card.find("[data-room], .room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.attr("data-name") || card.find("[data-name], .name, h3, h4").first().text().trim();
    const startAtText = card.attr("data-start") || card.find("[data-start], .start-time").first().text().trim();
    const prizeText = card.attr("data-prize") || card.find("[data-prize], .prize").first().text().trim();
    const passwordText = card.attr("data-password") || card.find("[data-password], .password").first().text().trim();

    if (!room || !name) return;

    let startAt: Date | undefined;
    if (startAtText) {
      const parsed = new Date(startAtText);
      if (Number.isFinite(parsed.getTime())) startAt = parsed;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prizeText,
      passwordText || undefined,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseNatural8Official(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  const text = extractText(html);
  const lines = text.split("\n");

  let current: Record<string, string> = {};
  for (const line of lines) {
    if (/hourly freeroll|freeroll/i.test(line) && /\$\d+/.test(line)) {
      if (current.name) {
        const room = getRoom("Natural8", source.rooms);
        if (room) {
          const tournament = makeTournament(
            source,
            room,
            current.name,
            current.date || "",
            current.time || "",
            current.prize || "",
            "sem senha",
            now,
          );
          if (tournament) results.push(tournament);
        }
      }
      current = { name: line };
    } else if (/time|hor[áa]rio/i.test(line) && !current.time) {
      current.time = line.replace(/.*?(\d{1,2}:\d{2}).*/, "$1");
    } else if (/prize|premio|gtd|\$/.test(line) && !current.prize) {
      current.prize = line;
    } else if (/date|data/i.test(line) && !current.date) {
      current.date = line;
    }
  }

  if (current.name) {
    const room = getRoom("Natural8", source.rooms);
    if (room) {
      const tournament = makeTournament(
        source,
        room,
        current.name,
        current.date || "",
        current.time || "",
        current.prize || "",
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parseUnibetFreerollsDB(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .freeroll-row").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());

    if (cells.length < 4) return;

    const roomName = cells[0];
    const timeText = cells[1];
    const name = cells[2];
    const passwordText = cells[3];
    const prizeText = cells[4] || "";

    const room = getRoom(roomName, source.rooms);
    if (!room || !name) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      timeText,
      prizeText,
      passwordText === "Open" || passwordText === "No password" ? "sem senha" : passwordText,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseRakeTheRake(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, table tbody tr").each((_, element) => {
    const row = $(element);
    const roomName = row.attr("data-room") || row.find("[data-room], .room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = row.attr("data-name") || row.find("[data-name], .name, .title").first().text().trim();
    const startAtText = row.attr("data-start") || row.find("[data-start], .time").first().text().trim();
    const prizeText = row.attr("data-prize") || row.find("[data-prize], .prize").first().text().trim();
    const passwordText = row.attr("data-password") || row.find("[data-password], .password").first().text().trim();

    if (!room || !name) return;

    let startAt: Date | undefined;
    if (startAtText) {
      const parsed = new Date(startAtText);
      if (Number.isFinite(parsed.getTime())) startAt = parsed;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      "",
      prizeText,
      passwordText || undefined,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseIpokerNetwork(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, table tbody tr, .freeroll-card").each((_, element) => {
    const row = $(element);
    const roomName = row.attr("data-room") || row.find("[data-room], .room, .poker-room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = row.attr("data-name") || row.find("[data-name], .name, .title, h3, h4").first().text().trim();
    const timeText = row.attr("data-time") || row.find("[data-time], .time, .start-time").first().text().trim();
    const dateText = row.attr("data-date") || row.find("[data-date], .date, .start-date").first().text().trim();
    const prizeText = row.attr("data-prize") || row.find("[data-prize], .prize, .prize-pool, .guaranteed").first().text().trim();
    const passwordText = row.attr("data-password") || row.find("[data-password], .password, .code").first().text().trim();

    if (!room || !name) return;

    let startAt: Date | undefined;
    if (dateText || timeText) {
      const combined = `${dateText} ${timeText}`.trim();
      const parsed = new Date(combined);
      if (Number.isFinite(parsed.getTime())) startAt = parsed;
    }

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
      startAt,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePartyPokerHourly(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  const text = extractText(html);
  const lines = text.split("\n");

  for (const line of lines) {
    if (/round the clock|hourly|cada hora/i.test(line) && (/\$\d+|prize|premio/i.test(line))) {
      const room = getRoom("PartyPoker", source.rooms);
      if (!room) continue;

      const prizeMatch = line.match(/(\$\d+|€\d+|£\d+)/);
      const prize = prizeMatch ? prizeMatch[1] : "$20-$50";

      const tournament = makeTournament(
        source,
        room,
        "Round the Clock Freeroll",
        "",
        "Hourly (on the hour)",
        prize,
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
      break;
    }
  }

  return results;
}

function parseBetMgmBorgata(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  const text = extractText(html);
  const lines = text.split("\n");

  let current: Record<string, string> = {};
  for (const line of lines) {
    if (/daily c.note|c.note freeroll|daily freeroll/i.test(line)) {
      if (current.name) {
        for (const roomName of ["BetMGM", "Borgata"]) {
          const room = getRoom(roomName, source.rooms);
          if (!room) continue;

          const tournament = makeTournament(
            source,
            room,
            current.name,
            current.date || "",
            current.time || "Daily",
            current.prize || "$100",
            "sem senha",
            now,
          );
          if (tournament) results.push(tournament);
        }
      }
      current = { name: line };
    } else if (/time|hor[áa]rio/i.test(line) && !current.time) {
      current.time = line.replace(/.*?(\d{1,2}:\d{2}).*/, "$1");
    } else if (/prize|premio|gtd|\$/.test(line) && !current.prize) {
      current.prize = line;
    } else if (/date|data/i.test(line) && !current.date) {
      current.date = line;
    }
  }

  if (current.name) {
    for (const roomName of ["BetMGM", "Borgata"]) {
      const room = getRoom(roomName, source.rooms);
      if (!room) continue;

      const tournament = makeTournament(
        source,
        room,
        current.name,
        current.date || "",
        current.time || "Daily",
        current.prize || "$100",
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parseWsopCom(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("[data-freeroll], .freeroll-item, .freeroll-row, article.freeroll").each((_, element) => {
    const card = $(element);
    const roomName = card.find("[data-room], .room, .poker-room").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    const name = card.find("[data-name], .name, .title, h3, h4").first().text().trim();
    const timeText = card.find("[data-time], .time, .start-time").first().text().trim();
    const dateText = card.find("[data-date], .date, .start-date").first().text().trim();
    const prizeText = card.find("[data-prize], .prize, .prize-pool, .guaranteed").first().text().trim();
    const passwordText = card.find("[data-password], .password, .code").first().text().trim();

    if (!room || !name) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  const text = extractText(html);
  const lines = text.split("\n");

  let current: Record<string, string> = {};
  for (const line of lines) {
    if (/wsop|world series|satellite|main event/i.test(line) && (/\$\d+|ticket|entrada/i.test(line))) {
      if (current.name) {
        for (const roomName of ["WSOP.com", "GGPoker"]) {
          const room = getRoom(roomName, source.rooms);
          if (!room) continue;

          const tournament = makeTournament(
            source,
            room,
            current.name,
            current.date || "",
            current.time || "",
            current.prize || "",
            "sem senha",
            now,
          );
          if (tournament) results.push(tournament);
        }
      }
      current = { name: line };
    } else if (/time|hor[áa]rio/i.test(line) && !current.time) {
      current.time = line.replace(/.*?(\d{1,2}:\d{2}).*/, "$1");
    } else if (/prize|premio|gtd|\$|ticket/.test(line) && !current.prize) {
      current.prize = line;
    } else if (/date|data/i.test(line) && !current.date) {
      current.date = line;
    }
  }

  if (current.name) {
    for (const roomName of ["WSOP.com", "GGPoker"]) {
      const room = getRoom(roomName, source.rooms);
      if (!room) continue;

      const tournament = makeTournament(
        source,
        room,
        current.name,
        current.date || "",
        current.time || "",
        current.prize || "",
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parseGipsyTeam(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table.freerolls-table tbody tr").each((_, element) => {
    const row = $(element);
    const cells = row.find("td");
    if (cells.length < 5) return;

    const roomName = $(cells[0]).text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = $(cells[1]).text().trim();
    if (!name) return;

    const dateText = $(cells[2]).text().trim();
    const timeText = $(cells[3]).text().trim();
    const prizeText = $(cells[4]).text().trim();
    const passwordText = $(cells[5]) ? $(cells[5]).text().trim() : "";

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollPasswordsCom(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".preview.post").each((_, element) => {
    const card = $(element);
    
    const roomName = card.find(".room-name, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".tournament-name, .freeroll-name, h3, h4, .title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date]").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time]").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize]").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password]").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePokerFreerollPasswords(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll-item, .freeroll-card, article, .post").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date]").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time]").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize]").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password]").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseWorldPokerDeals(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .promotion-item, article, .post, table tbody tr").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("td").eq(0).text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .title, h3, h4, td").eq(1).text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], td").eq(2).text().trim();
    const timeText = card.find(".time, .start-time, [data-time], td").eq(3).text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], td").eq(4).text().trim();
    const passwordText = card.find(".password, .code, [data-password], td").eq(5).text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseAnyGamesir(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .tournament, article, .post, .item").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date]").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time]").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize]").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password]").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePokerDicas(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .post, article, .entry").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room], .sala").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4, .entry-title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], .data").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time], .horario").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], .premio").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password], .senha").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseMundoPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".freeroll, .post, article, .entry, .tag-freeroll").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room], .sala").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .freeroll-name, .title, h3, h4, .entry-title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], .data").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time], .horario").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], .premio").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password], .senha").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || undefined,
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseCoinPokerPromotions(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $(".promotion-item, .promo-card, article, .freeroll, .promotion, [data-freeroll]").each((_, element) => {
    const card = $(element);
    const roomName = card.find(".room, .poker-room, [data-room]").first().text().trim() ||
      card.find("h3, h4, .title").first().text().trim();
    const room = getRoom(roomName, source.rooms);
    if (!room) return;

    const name = card.find(".name, .title, h3, h4, .promo-title").first().text().trim();
    if (!name) return;

    const dateText = card.find(".date, .start-date, [data-date], .time").first().text().trim();
    const timeText = card.find(".time, .start-time, [data-time], .hour").first().text().trim();
    const prizeText = card.find(".prize, .prize-pool, .guaranteed, [data-prize], .value, .amount").first().text().trim();
    const passwordText = card.find(".password, .code, [data-password], .senha").first().text().trim();

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || "sem senha",
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parsePlayFreerollsCoinPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .freeroll-row, .schedule-row, .freeroll-item").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());
    if (cells.length < 3) return;

    const timeText = cells[0] || "";
    const dateText = cells[1] || "";
    const name = cells[2] || row.find(".name, .title").first().text().trim();
    const prizeText = cells[3] || row.find(".prize, .value").first().text().trim();
    const passwordText = cells[4] || row.find(".password, .code").first().text().trim();

    if (!name) return;

    const room = getRoom("CoinPoker", source.rooms);
    if (!room) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      dateText,
      timeText,
      prizeText,
      passwordText || "sem senha",
      now,
    );
    if (tournament) results.push(tournament);
  });

  const text = extractText(html);
  const lines = text.split("\n");
  for (const line of lines) {
    if (/level up freeroll/i.test(line) && (/\$\d+/i.test(line) || /\d+\s*usdt/i.test(line))) {
      const room = getRoom("CoinPoker", source.rooms);
      if (!room) continue;

      const timeMatch = line.match(/(\d{1,2}:\d{2})/);
      const dateMatch = line.match(/(\d{1,2}\/\d{1,2}\/\d{4})/);
      const prizeMatch = line.match(/(\$?\d+)/);

      const tournament = makeTournament(
        source,
        room,
        "Level Up Freeroll",
        dateMatch ? dateMatch[1] : "",
        timeMatch ? timeMatch[1] : "",
        prizeMatch ? prizeMatch[1] : "$50",
        "sem senha",
        now,
      );
      if (tournament) results.push(tournament);
    }
  }

  return results;
}

function parseFindPokerTournamentsCoinPoker(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  const $ = load(html);
  const results: ScrapedTournament[] = [];

  $("table tbody tr, .schedule-row, .freeroll-row").each((_, element) => {
    const row = $(element);
    const cells = row.find("td, th").toArray().map((c) => $(c).text().trim());
    if (cells.length < 2) return;

    const timeText = cells[0] || "";
    const prizeText = cells[1] || "";
    const name = "Level Up Freeroll";

    const room = getRoom("CoinPoker", source.rooms);
    if (!room) return;

    const tournament = makeTournament(
      source,
      room,
      name,
      "",
      timeText,
      prizeText,
      "sem senha",
      now,
    );
    if (tournament) results.push(tournament);
  });

  return results;
}

function parseFreerollPassRoom(
  html: string,
  source: ScraperSource,
  now: Date,
): ScrapedTournament[] {
  return parseFreerollPass(html, source, now);
}

export function parseSourceHtml(
  html: string,
  source: ScraperSource,
  now = new Date(),
): ScrapedTournament[] {
  switch (source.format) {
    case "freerolls-brasil":
      return parseBrazilCards(html, source, now);
    case "labeled-posts":
      return parseLabeledPosts(html, source, now);
    case "acr-official-schedule":
      return parseAcrOfficialSchedule(html, source, now);
    case "cardmates-daily":
      return parseCardmatesDaily(html, source, now);
    case "cardmates-weekly":
      return parseCardmatesWeekly(html, source, now);
    case "password-cards":
      return parsePasswordCards(html, source, now);
    case "freerollpass":
      return parseFreerollPass(html, source, now);
    case "suprema-public-schedule":
      return parseSupremaSchedule(html, source, now);
    case "freerollsdb":
      return parseFreerollsDb(html, source, now);
    case "freeroll-today":
      return parseFreerollToday(html, source, now);
    case "freeroll-tracker":
      return parseFreerollTracker(html, source, now);
    case "pokernews":
      return parsePokerNews(html, source, now);
    case "rakeback":
      return parseRakeback(html, source, now);
    case "universal-poker":
      return parseUniversalPoker(html, source, now);
    case "natural8-official":
      return parseNatural8Official(html, source, now);
    case "unibet-freerollsdb":
      return parseUnibetFreerollsDB(html, source, now);
    case "raketherake":
      return parseRakeTheRake(html, source, now);
    case "freerollpass-room":
      return parseFreerollPassRoom(html, source, now);
    case "ipoker-network":
      return parseIpokerNetwork(html, source, now);
    case "partypoker-hourly":
      return parsePartyPokerHourly(html, source, now);
    case "betmgm-borgata":
      return parseBetMgmBorgata(html, source, now);
    case "wsop-com":
      return parseWsopCom(html, source, now);
    case "gipsyteam":
      return parseGipsyTeam(html, source, now);
    case "freerollpasswords-com":
      return parseFreerollPasswordsCom(html, source, now);
    case "pokerfreerollpasswords":
      return parsePokerFreerollPasswords(html, source, now);
    case "worldpokerdeals":
      return parseWorldPokerDeals(html, source, now);
    case "anygamesir":
      return parseAnyGamesir(html, source, now);
    case "pokerdicas":
      return parsePokerDicas(html, source, now);
    case "mundopoker":
      return parseMundoPoker(html, source, now);
    case "coinpoker-promotions":
      return parseCoinPokerPromotions(html, source, now);
    case "playfreerolls-coinpoker":
      return parsePlayFreerollsCoinPoker(html, source, now);
    case "findpokertournaments-coinpoker":
      return parseFindPokerTournamentsCoinPoker(html, source, now);
  }
}

function mergeTournament(
  current: ScrapedTournament,
  incoming: ScrapedTournament,
): ScrapedTournament {
  const useIncomingPassword =
    passwordStatusRank[incoming.password_status] >=
    passwordStatusRank[current.password_status];

  return {
    ...current,
    guaranteed_usd: incoming.guaranteed_usd ?? current.guaranteed_usd,
    password: useIncomingPassword ? incoming.password : current.password,
    password_status: useIncomingPassword
      ? incoming.password_status
      : current.password_status,
    source_name: useIncomingPassword ? incoming.source_name : current.source_name,
    source_url: useIncomingPassword ? incoming.source_url : current.source_url,
    updated_at: incoming.updated_at,
  };
}

export function parsePublicTournamentPages(
  pages: { url: string; html: string }[],
  now = new Date(),
) {
  const sourceByUrl = new Map(
    sources
      .filter((source) => ["freerollpass", "freerollsdb", "freeroll-today", "freeroll-tracker", "cardmates-weekly", "gipsyteam", "freerollpasswords-com", "pokerfreerollpasswords", "worldpokerdeals", "anygamesir", "pokerdicas", "mundopoker", "cardmates-daily", "coinpoker-promotions", "playfreerolls-coinpoker", "findpokertournaments-coinpoker"].includes(source.format))
      .map((source) => [source.url, source]),
  );
  const collected = new Map<string, ScrapedTournament>();
  const outcomes: SourceOutcome[] = [];

  for (const page of pages) {
    const source = sourceByUrl.get(page.url);
    if (!source) continue;
    const tournaments = parseSourceHtml(page.html, source, now);
    for (const tournament of tournaments) {
      const current = collected.get(tournament.id);
      collected.set(tournament.id, current ? mergeTournament(current, tournament) : tournament);
    }
    outcomes.push({ source: source.url, records: tournaments.length });
  }

  return {
    tournaments: [...collected.values()].sort(
      (a, b) => Date.parse(a.start_at) - Date.parse(b.start_at),
    ),
    outcomes,
  };
}

export async function collectTournaments(now = new Date()) {
  const outcomes: SourceOutcome[] = [];
  const collected = new Map<string, ScrapedTournament>();

  await Promise.all(
    sources.map(async (source) => {
      try {
        const response = await fetch(source.url, {
          cache: "no-store",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
          },
          signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const tournaments = parseSourceHtml(await response.text(), source, now);
        for (const tournament of tournaments) {
          const current = collected.get(tournament.id);
          collected.set(
            tournament.id,
            current ? mergeTournament(current, tournament) : tournament,
          );
        }
        outcomes.push({ source: source.url, records: tournaments.length });
      } catch (error) {
        outcomes.push({
          source: source.url,
          records: 0,
          error: error instanceof Error ? error.message : "Erro desconhecido",
        });
      }
    }),
  );

  return {
    tournaments: [...collected.values()].sort(
      (a, b) => Date.parse(a.start_at) - Date.parse(b.start_at),
    ),
    outcomes: outcomes.sort((a, b) => a.source.localeCompare(b.source)),
  };
}
