import { cp, mkdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const build = spawnSync("bun", ["run", "build"], {
  cwd: root,
  env: { ...process.env, PUREFOLIO_MOBILE_BUILD: "1" },
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status ?? 1);
const source = resolve(root, ".output/public");
const destination = resolve(root, "native/www");
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });
const sync = spawnSync("bun", ["x", "cap", "sync"], { cwd: root, stdio: "inherit" });
if (sync.status !== 0) process.exit(sync.status ?? 1);
console.log("Prepared standalone mobile assets in native/www and synchronized Capacitor projects.");
