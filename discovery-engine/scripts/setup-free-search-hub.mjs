#!/usr/bin/env node
/**
 * Ensures the FREE SEARCH HUB dependency (file:./vendor/free-search-hub) is
 * present, installed and built.
 *
 * The Hub is consumed from a vendored clone of the git tag (default v1.0.1)
 * because it is not published to npm yet and its `dist/` output is not
 * committed. This script is idempotent and safe to run in CI and locally.
 *
 * Env overrides:
 *   FREE_SEARCH_HUB_REPO  git URL (default: https://github.com/alfredo1995/free-seach-hub)
 *   FREE_SEARCH_HUB_REF   git ref/tag (default: v1.0.1)
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const engineDir = join(__dirname, "..");
const vendorDir = join(engineDir, "vendor");
const hubDir = join(vendorDir, "free-search-hub");

const repo = process.env.FREE_SEARCH_HUB_REPO ?? "https://github.com/alfredo1995/free-seach-hub";
const ref = process.env.FREE_SEARCH_HUB_REF ?? "v1.0.1";

function run(cmd, args, cwd) {
  console.log(`\n> ${cmd} ${args.join(" ")}  (cwd: ${cwd})`);
  // A fresh clone has no vendor/ directory (it is gitignored); execFileSync
  // fails with ENOENT when the cwd does not exist.
  mkdirSync(cwd, { recursive: true });
  try {
    execFileSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  } catch (error) {
    console.error(
      `\nFailed to run "${cmd} ${args.join(" ")}" in ${cwd}. ` +
        `Check network access, git availability and the FREE_SEARCH_HUB_REPO/FREE_SEARCH_HUB_REF env vars.`
    );
    process.exit(1);
  }
}

if (!existsSync(join(hubDir, "package.json"))) {
  if (existsSync(hubDir) && readdirSync(hubDir).length > 0) {
    console.error(
      `\n${hubDir} exists but has no package.json (incomplete clone?). ` +
        `Remove that directory and re-run this script.`
    );
    process.exit(1);
  }
  console.log(`FREE SEARCH HUB not found at ${hubDir}`);
  console.log(`Cloning ${repo} @ ${ref} ...`);
  run("git", ["clone", "--depth", "1", "--branch", ref, repo, hubDir], vendorDir);
} else {
  console.log(`FREE SEARCH HUB already vendored at ${hubDir}`);
}

if (!existsSync(join(hubDir, "node_modules"))) {
  run("npm", ["ci"], hubDir);
} else {
  console.log("Hub dependencies already installed");
}

if (!existsSync(join(hubDir, "dist", "index.js"))) {
  run("npm", ["run", "build"], hubDir);
} else {
  console.log("Hub already built (dist/index.js present)");
}

console.log("\nFREE SEARCH HUB ready at", hubDir);
