import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2];

if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("Usage: bun run version:set -- <major.minor.patch>");
  process.exit(1);
}

async function update(file, transform) {
  const fullPath = path.join(root, file);
  const original = await readFile(fullPath, "utf8");
  const updated = transform(original);
  if (updated === original) return;
  await writeFile(fullPath, updated);
  console.log(`Updated ${file}`);
}

const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const previousVersion = packageJson.version;
packageJson.version = version;
await writeFile(path.join(root, "package.json"), `${JSON.stringify(packageJson, null, 2)}\n`);
console.log(`Updated package.json (${previousVersion} → ${version})`);

await update("src-tauri/tauri.conf.json", (text) => {
  const next = text.replace(/^(\s*"version"\s*:\s*)"[^"]+"/m, `$1"${version}"`);
  if (next === text && !text.includes(`"version": "${version}"`)) {
    throw new Error("Could not find version in src-tauri/tauri.conf.json");
  }
  return next;
});

await update("src-tauri/Cargo.toml", (text) => {
  const next = text.replace(/^(version\s*=\s*)"[^"]+"/m, `$1"${version}"`);
  if (next === text && !text.includes(`version = "${version}"`)) {
    throw new Error("Could not find the package version in src-tauri/Cargo.toml");
  }
  return next;
});

await update("src-tauri/Cargo.lock", (text) => {
  const packageBlock =
    /(\[\[package\]\]\r?\nname = "purefolio"\r?\nversion = ")[^"]+("[\s\S]*?)(?=\r?\n\[\[package\]\]|$)/;
  if (!packageBlock.test(text)) throw new Error("Could not find purefolio in src-tauri/Cargo.lock");
  return text.replace(packageBlock, `$1${version}$2`);
});

await update("android/app/build.gradle", (text) => {
  const next = text.replace(/^(\s*versionName\s+)"[^"]*"/m, `$1"${version}"`);
  if (next === text && !text.includes(`versionName "${version}"`)) {
    throw new Error("Could not find versionName in android/app/build.gradle");
  }
  return next;
});

await update("ios/App/App.xcodeproj/project.pbxproj", (text) => {
  const next = text.replace(/^(\s*MARKETING_VERSION\s*=\s*)[^;]+;/gm, `$1${version};`);
  if (next === text && !text.includes(`MARKETING_VERSION = ${version};`)) {
    throw new Error("Could not find MARKETING_VERSION in the iOS project");
  }
  return next;
});
