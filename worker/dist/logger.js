"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
exports.createChildLogger = createChildLogger;
const pino_1 = __importDefault(require("pino"));
const config_js_1 = require("./config.js");
const transport = {
    target: "pino-pretty",
    options: {
        colorize: true,
        translateTime: "HH:MM:ss Z",
        ignore: "pid,hostname",
    },
};
exports.logger = (0, pino_1.default)({
    level: config_js_1.config.logLevel,
    transport: process.env.NODE_ENV !== "production" ? transport : undefined,
});
function createChildLogger(context) {
    return exports.logger.child(context);
}
//# sourceMappingURL=logger.js.map