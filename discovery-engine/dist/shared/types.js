"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FreerollStatus = exports.DiscoveryQueryCategory = exports.SourceStatus = exports.SourceType = void 0;
var SourceType;
(function (SourceType) {
    SourceType["Web"] = "web";
    SourceType["RSS"] = "rss";
    SourceType["Video"] = "video";
    SourceType["Social"] = "social";
    SourceType["Search"] = "search";
    SourceType["Sitemap"] = "sitemap";
})(SourceType || (exports.SourceType = SourceType = {}));
var SourceStatus;
(function (SourceStatus) {
    SourceStatus["Active"] = "active";
    SourceStatus["Paused"] = "paused";
    SourceStatus["Blocked"] = "blocked";
    SourceStatus["Failed"] = "failed";
    SourceStatus["Ignored"] = "ignored";
})(SourceStatus || (exports.SourceStatus = SourceStatus = {}));
var DiscoveryQueryCategory;
(function (DiscoveryQueryCategory) {
    DiscoveryQueryCategory["Password"] = "password";
    DiscoveryQueryCategory["Schedule"] = "schedule";
    DiscoveryQueryCategory["Promotion"] = "promotion";
    DiscoveryQueryCategory["RoomSpecific"] = "room_specific";
    DiscoveryQueryCategory["Language"] = "language";
    DiscoveryQueryCategory["Video"] = "video";
})(DiscoveryQueryCategory || (exports.DiscoveryQueryCategory = DiscoveryQueryCategory = {}));
var FreerollStatus;
(function (FreerollStatus) {
    FreerollStatus["Upcoming"] = "upcoming";
    FreerollStatus["Live"] = "live";
    FreerollStatus["Completed"] = "completed";
    FreerollStatus["Expired"] = "expired";
    FreerollStatus["Cancelled"] = "cancelled";
})(FreerollStatus || (exports.FreerollStatus = FreerollStatus = {}));
//# sourceMappingURL=types.js.map