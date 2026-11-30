import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "docs/logo.png");

async function writeImage(path, width, height = width) {
  const destination = resolve(root, path);
  await mkdir(dirname(destination), { recursive: true });
  const result = spawnSync(
    "sips",
    [
      "-s",
      "format",
      "png",
      "-z",
      String(height),
      String(width),
      source,
      "--out",
      destination,
    ],
    { stdio: "ignore" },
  );
  if (result.status !== 0) {
    throw new Error(`Could not generate ${path} using sips.`);
  }
}

for (const [density, size] of Object.entries({
  mdpi: 48,
  hdpi: 72,
  xhdpi: 96,
  xxhdpi: 144,
  xxxhdpi: 192,
})) {
  for (const suffix of ["", "_round", "_foreground"]) {
    await writeImage(
      `android/app/src/main/res/mipmap-${density}/ic_launcher${suffix}.png`,
      size,
    );
  }
}

const androidSplash = {
  "drawable/splash.png": [480, 320],
  "drawable-land-hdpi/splash.png": [800, 480],
  "drawable-land-mdpi/splash.png": [480, 320],
  "drawable-land-xhdpi/splash.png": [1280, 720],
  "drawable-land-xxhdpi/splash.png": [1600, 960],
  "drawable-land-xxxhdpi/splash.png": [1920, 1280],
  "drawable-port-hdpi/splash.png": [480, 800],
  "drawable-port-mdpi/splash.png": [320, 480],
  "drawable-port-xhdpi/splash.png": [720, 1280],
  "drawable-port-xxhdpi/splash.png": [960, 1600],
  "drawable-port-xxxhdpi/splash.png": [1280, 1920],
};
for (const [path, [width, height]] of Object.entries(androidSplash)) {
  await writeImage(`android/app/src/main/res/${path}`, width, height);
}

await writeImage(
  "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png",
  1024,
);
for (const [size, name] of [
  [2732, "splash-2732x2732.png"],
  [1366, "splash-2732x2732-1.png"],
  [911, "splash-2732x2732-2.png"],
]) {
  await writeImage(
    `ios/App/App/Assets.xcassets/Splash.imageset/${name}`,
    size,
  );
}

console.log("Generated Android and iOS app icons and splash assets.");
