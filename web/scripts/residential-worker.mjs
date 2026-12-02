// Residential-IP scan worker.
//
// Cloudflare blocks datacenter IPs (GitHub Actions) with HTTP 403 on
// freerollpass.com / cardmates. Running this worker on a normal machine
// (residential IP) lets the curl_cffi fetcher retrieve those pages and POST
// them to the live Vercel scan endpoint.
//
// Usage (local machine):
//   node web/scripts/residential-worker.mjs
//
// Required env (from web/.env.local or the shell):
//   CRON_SECRET       - bearer token for POST /api/cron/scan
//   VERCEL_ENDPOINT   - full URL, e.g. https://<app>.vercel.app/api/cron/scan
//
// Schedule it with Windows Task Scheduler (see residential-task.ps1) or cron:
//   */15 * * * * cd /path/to/poker-senha-freeroll && node web/scripts/residential-worker.mjs

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, "..", "..");

function loadEnvLocal() {
  const envPath = join(repoRoot, "web", ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function runPython() {
  return new Promise((resolve) => {
    const script = join(repoRoot, "web", "scripts", "fetch-freerollpass.py");
    const python = process.env.PYTHON || "python";
    const child = spawn(python, [script], {
      cwd: repoRoot,
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", (error) => {
      console.error(`[residential-worker] failed to start ${python}: ${error.message}`);
      resolve(1);
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function main() {
  loadEnvLocal();

  const missing = [];
  if (!process.env.CRON_SECRET) missing.push("CRON_SECRET");
  if (!process.env.VERCEL_ENDPOINT) missing.push("VERCEL_ENDPOINT");
  if (missing.length) {
    console.error(`[residential-worker] missing env: ${missing.join(", ")}`);
    console.error("[residential-worker] set them in web/.env.local or the shell.");
    process.exit(1);
  }

  console.log(`[residential-worker] ${new Date().toISOString()} starting residential scan`);
  const code = await runPython();
  if (code === 0) {
    console.log("[residential-worker] scan finished");
  } else {
    console.error(`[residential-worker] fetcher exited with code ${code}`);
  }
  process.exit(code);
}

main();