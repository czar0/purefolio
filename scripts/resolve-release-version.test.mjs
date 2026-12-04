import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./resolve-release-version.mjs", import.meta.url));

function resolveVersion(...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

test("increments patch, minor, and major versions", () => {
  assert.equal(resolveVersion("patch").stdout.trim(), "0.1.1");
  assert.equal(resolveVersion("minor").stdout.trim(), "0.2.0");
  assert.equal(resolveVersion("major").stdout.trim(), "1.0.0");
});

test("accepts a trimmed custom semantic version", () => {
  const result = resolveVersion("custom", " 1.2.3-rc.1+build.5 ");
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "1.2.3-rc.1+build.5");
});

test("rejects malformed and missing versions", () => {
  for (const [type, custom] of [
    ["custom", ""],
    ["custom", "v1.2.3"],
    ["custom", "0.1"],
  ]) {
    const result = resolveVersion(type, custom);
    assert.notEqual(result.status, 0, `${type} ${custom} should be rejected`);
  }
  assert.equal(resolveVersion("custom", "0.1.0").stdout.trim(), "0.1.0");
  assert.notEqual(resolveVersion("unknown").status, 0);
});
