import { cp, mkdir, readdir, rm } from "node:fs/promises";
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
const iconOutput = resolve(root, ".output/mobile-icons");
await rm(iconOutput, { recursive: true, force: true });
const icons = spawnSync(
  process.execPath,
  [
    resolve(root, "node_modules/@tauri-apps/cli/tauri.js"),
    "icon",
    resolve(root, "src-tauri/icons/icon.png"),
    "--output",
    iconOutput,
  ],
  { cwd: root, stdio: "inherit" },
);
if (icons.status !== 0) process.exit(icons.status ?? 1);
const generatedAndroidIcons = resolve(iconOutput, "android");
const androidResources = resolve(root, "android/app/src/main/res");
for (const directory of await readdir(generatedAndroidIcons)) {
  if (!directory.startsWith("mipmap-")) continue;
  await cp(resolve(generatedAndroidIcons, directory), resolve(androidResources, directory), {
    recursive: true,
    force: true,
  });
}
console.log(
  "Prepared standalone mobile assets, synchronized Capacitor, and generated Android launcher icons.",
);
