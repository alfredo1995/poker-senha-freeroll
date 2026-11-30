"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PartyPokerProvider = exports.PokerStarsProvider = exports.WptGlobalProvider = exports.GGPokerProvider = exports.AcrProvider = exports.CollectionMode = exports.PokerRoom = void 0;
exports.createProvider = createProvider;
exports.createAllProviders = createAllProviders;
const types_js_1 = require("../types.js");
const base_http_provider_js_1 = require("./base-http-provider.js");
var types_js_2 = require("../types.js");
Object.defineProperty(exports, "PokerRoom", { enumerable: true, get: function () { return types_js_2.PokerRoom; } });
Object.defineProperty(exports, "CollectionMode", { enumerable: true, get: function () { return types_js_2.CollectionMode; } });
class AcrProvider extends base_http_provider_js_1.BaseHttpProvider {
    room = types_js_1.PokerRoom.ACR;
    constructor() {
        super();
    }
}
exports.AcrProvider = AcrProvider;
class GGPokerProvider extends base_http_provider_js_1.BaseHttpProvider {
    room = types_js_1.PokerRoom.GGPoker;
    constructor() {
        super();
    }
}
exports.GGPokerProvider = GGPokerProvider;
class WptGlobalProvider extends base_http_provider_js_1.BaseHttpProvider {
    room = types_js_1.PokerRoom.WPT;
    constructor() {
        super();
    }
}
exports.WptGlobalProvider = WptGlobalProvider;
class PokerStarsProvider extends base_http_provider_js_1.BaseHttpProvider {
    room = types_js_1.PokerRoom.PokerStars;
    constructor() {
        super();
    }
}
exports.PokerStarsProvider = PokerStarsProvider;
class PartyPokerProvider extends base_http_provider_js_1.BaseHttpProvider {
    room = types_js_1.PokerRoom.PartyPoker;
    constructor() {
        super();
    }
}
exports.PartyPokerProvider = PartyPokerProvider;
function createProvider(room) {
    switch (room) {
        case types_js_1.PokerRoom.ACR:
            return new AcrProvider();
        case types_js_1.PokerRoom.GGPoker:
            return new GGPokerProvider();
        case types_js_1.PokerRoom.WPT:
            return new WptGlobalProvider();
        case types_js_1.PokerRoom.PokerStars:
            return new PokerStarsProvider();
        case types_js_1.PokerRoom.PartyPoker:
            return new PartyPokerProvider();
        default:
            throw new Error(`Unknown poker room: ${room}`);
    }
}
function createAllProviders() {
    return [
        new AcrProvider(),
        new GGPokerProvider(),
        new WptGlobalProvider(),
        new PokerStarsProvider(),
        new PartyPokerProvider(),
    ];
}
//# sourceMappingURL=index.js.map