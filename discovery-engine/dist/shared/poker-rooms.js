"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POKER_ROOM_ALIASES = exports.PokerRoom = void 0;
exports.normalizeRoomName = normalizeRoomName;
exports.getRoomAliases = getRoomAliases;
var PokerRoom;
(function (PokerRoom) {
    PokerRoom["GGPoker"] = "GGPoker";
    PokerRoom["ACR"] = "ACR";
    PokerRoom["WPT"] = "WPT";
    PokerRoom["PokerStars"] = "PokerStars";
    PokerRoom["PartyPoker"] = "PartyPoker";
    PokerRoom["CoinPoker"] = "CoinPoker";
    PokerRoom["Eight88poker"] = "888poker";
    PokerRoom["RedStar"] = "RedStar";
    PokerRoom["PPPoker"] = "PPPoker";
    PokerRoom["Suprema"] = "Suprema";
    PokerRoom["SevenKPoker"] = "7K Poker";
    PokerRoom["ChampionPoker"] = "ChampionPoker";
    PokerRoom["KKPoker"] = "KKPoker";
    PokerRoom["PokerKing"] = "PokerKing";
    PokerRoom["Ignition"] = "Ignition";
    PokerRoom["YaPoker"] = "YaPoker";
    PokerRoom["BetOnline"] = "BetOnline";
    PokerRoom["TigerGaming"] = "TigerGaming";
})(PokerRoom || (exports.PokerRoom = PokerRoom = {}));
exports.POKER_ROOM_ALIASES = {
    "gg poker": PokerRoom.GGPoker,
    "ggpoker": PokerRoom.GGPoker,
    "gg": PokerRoom.GGPoker,
    "acr poker": PokerRoom.ACR,
    "acrpoker": PokerRoom.ACR,
    "acr": PokerRoom.ACR,
    "wpt global": PokerRoom.WPT,
    "wptglobal": PokerRoom.WPT,
    "wpt": PokerRoom.WPT,
    "poker stars": PokerRoom.PokerStars,
    "pokerstars": PokerRoom.PokerStars,
    "ps": PokerRoom.PokerStars,
    "party poker": PokerRoom.PartyPoker,
    "partypoker": PokerRoom.PartyPoker,
    "pp": PokerRoom.PartyPoker,
    "coin poker": PokerRoom.CoinPoker,
    "coinpoker": PokerRoom.CoinPoker,
    "888 poker": PokerRoom.Eight88poker,
    "888poker": PokerRoom.Eight88poker,
    "888": PokerRoom.Eight88poker,
    "red star": PokerRoom.RedStar,
    "redstar": PokerRoom.RedStar,
    "pppoker": PokerRoom.PPPoker,
    "pp poker": PokerRoom.PPPoker,
    "suprema poker": PokerRoom.Suprema,
    "suprema": PokerRoom.Suprema,
    "7k poker": PokerRoom.SevenKPoker,
    "7kpoker": PokerRoom.SevenKPoker,
    "champion poker": PokerRoom.ChampionPoker,
    "championpoker": PokerRoom.ChampionPoker,
    "kk poker": PokerRoom.KKPoker,
    "kkpoker": PokerRoom.KKPoker,
    "poker king": PokerRoom.PokerKing,
    "pokerking": PokerRoom.PokerKing,
    "ignition poker": PokerRoom.Ignition,
    "ignition": PokerRoom.Ignition,
    "ya poker": PokerRoom.YaPoker,
    "yapoker": PokerRoom.YaPoker,
    "bet online": PokerRoom.BetOnline,
    "betonline": PokerRoom.BetOnline,
    "tiger gaming": PokerRoom.TigerGaming,
    "tigergaming": PokerRoom.TigerGaming,
};
function normalizeRoomName(name) {
    const normalized = name.toLowerCase().trim();
    return exports.POKER_ROOM_ALIASES[normalized] ?? null;
}
function getRoomAliases(room) {
    return Object.entries(exports.POKER_ROOM_ALIASES)
        .filter(([, v]) => v === room)
        .map(([k]) => k);
}
//# sourceMappingURL=poker-rooms.js.map