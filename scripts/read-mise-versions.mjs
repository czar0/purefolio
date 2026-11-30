import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const misePath = resolve(import.meta.dirname, "../mise.toml");
const contents = await readFile(misePath, "utf8");
const toolsSection = contents.match(/^\[tools\]\s*([\s\S]*?)(?=^\[|$(?![\s\S]))/m)?.[1];

if (!toolsSection) throw new Error(`Missing [tools] section in ${misePath}`);

const versions = Object.fromEntries(
  [...toolsSection.matchAll(/^([\w-]+)\s*=\s*["']([^"']+)["']\s*$/gm)].map(([, name, version]) => [
    name,
    version,
  ]),
);

for (const required of ["node", "bun", "rust", "java"]) {
  if (!versions[required]) throw new Error(`Missing ${required} version in ${misePath}`);
}

if (process.argv[2] === "github-output") {
  const output = process.env.GITHUB_OUTPUT;
  if (!output) throw new Error("GITHUB_OUTPUT is not set");
  const lines = Object.entries(versions).map(([name, version]) => `${name}=${version}`);
  await import("node:fs/promises").then(({ appendFile }) =>
    appendFile(output, `${lines.join("\n")}\n`),
  );
} else {
  process.stdout.write(`${JSON.stringify(versions, null, 2)}\n`);
}
