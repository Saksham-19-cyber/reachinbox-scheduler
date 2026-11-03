type Level = "info" | "warn" | "error";

const log = (level: Level, scope: string, msg: string, meta?: unknown) => {
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} [${scope}] ${msg}`;
  const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  meta === undefined ? out(line) : out(line, meta);
};

export const logger = (scope: string) => ({
  info: (msg: string, meta?: unknown) => log("info", scope, msg, meta),
  warn: (msg: string, meta?: unknown) => log("warn", scope, msg, meta),
  error: (msg: string, meta?: unknown) => log("error", scope, msg, meta),
});
