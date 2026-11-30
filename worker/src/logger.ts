import pino from "pino";
import { config } from "./config.js";

const transport = {
  target: "pino-pretty",
  options: {
    colorize: true,
    translateTime: "HH:MM:ss Z",
    ignore: "pid,hostname",
  },
};

export const logger = pino({
  level: config.logLevel,
  transport: process.env.NODE_ENV !== "production" ? transport : undefined,
});

export function createChildLogger(context: Record<string, unknown>) {
  return logger.child(context);
}