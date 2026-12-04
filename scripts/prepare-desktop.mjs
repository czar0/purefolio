import { cp, mkdir, rm, chmod, access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

// Package Node too, so installations need neither Node nor Bun.
if (process.versions.bun) throw new Error("Run desktop:prepare with Node.js 22 or later, not Bun.");
if (Number(process.versions.node.split(".")[0]) < 22)
  throw new Error("Desktop packaging requires Node.js 22 or later.");
const root = resolve(import.meta.dirname, "..");
const env = { ...process.env, PUREFOLIO_LOCAL_BUILD: "1" };
delete env["_SANDBOX"];
delete env["DEV_SERVER__PROJECT_PATH"];
const build = spawnSync(
  process.execPath,
  [resolve(root, "node_modules/vite/bin/vite.js"), "build"],
  { cwd: root, env, stdio: "inherit" },
);
if (build.status !== 0) process.exit(build.status ?? 1);
await access(resolve(root, ".output/server/index.mjs"));
const webAssets = resolve(root, "native/www");
await rm(webAssets, { recursive: true, force: true });
await mkdir(webAssets, { recursive: true });
await cp(resolve(root, ".output/public"), webAssets, { recursive: true });
const destination = resolve(root, ".output/desktop-runtime");
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await mkdir(resolve(destination, "app"), { recursive: true });
await cp(resolve(root, ".output/server"), resolve(destination, "app/server"), { recursive: true });
await cp(resolve(root, ".output/public"), resolve(destination, "app/public"), { recursive: true });
const executable = resolve(destination, process.platform === "win32" ? "node.exe" : "node");
await cp(process.execPath, executable);
if (process.platform !== "win32") await chmod(executable, 0o755);
console.log(
  "Prepared local Purefolio server and Node runtime. Build installers on the target OS and architecture.",
);
