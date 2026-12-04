import { readFile } from "node:fs/promises";

const [, , releaseType, customVersion = ""] = process.argv;
const { version: currentVersion } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const match = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(currentVersion);

if (!match) throw new Error(`Invalid current app version: ${currentVersion}`);

const [major, minor, patch] = match.slice(1).map(Number);
const versions = {
  major: `${major + 1}.0.0`,
  minor: `${major}.${minor + 1}.0`,
  patch: `${major}.${minor}.${patch + 1}`,
};
const version = releaseType === "custom" ? customVersion.trim() : versions[releaseType];

if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(
    `Choose major, minor, patch, or provide a valid custom version; got ${releaseType}`,
  );
}
if (version === currentVersion)
  throw new Error("The requested release version is already current.");

process.stdout.write(`${version}\n`);
