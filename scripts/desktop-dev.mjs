import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
// Tauri validates resources during development; no release server is needed yet.
await mkdir(resolve(root, ".output/desktop-runtime"), { recursive: true });
await writeFile(resolve(root, ".output/desktop-runtime/.keep"), "");
const server = spawn(
  process.execPath,
  [
    resolve(root, "node_modules/vite/bin/vite.js"),
    "dev",
    "--host",
    "127.0.0.1",
    "--port",
    "34179",
    "--strictPort",
  ],
  { cwd: root, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.kill(signal));
}
server.on("exit", (code) => process.exit(code ?? 1));
