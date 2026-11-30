import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { Plugin } from "vite";

const marker = "// Purefolio generated static preview shim.";

/** Points TanStack's static prerender server at the Nitro server bundle. */
export function spaPreviewShim(): Plugin {
  let root = process.cwd();
  let shimPath: string | undefined;
  const plugin = {
    name: "purefolio-spa-preview-shim",
    apply: "build",
    configResolved(config: { root: string }) {
      root = config.root;
    },
    buildApp: {
      order: "post",
      async handler() {
        const serverDir = resolve(root, ".output/server");
        const nitroEntry = join(serverDir, "index.mjs");
        try {
          await access(nitroEntry);
        } catch {
          return;
        }
        const target = resolve(root, "dist/server/server.js");
        const existing = await readFile(target, "utf8").catch(() => undefined);
        if (existing !== undefined && !existing.startsWith(marker)) return;
        const specifier = relative(dirname(target), nitroEntry).split(sep).join("/");
        const wranglerConfig = await readFile(join(serverDir, "wrangler.json"), "utf8").catch(
          () => "{}",
        );
        let vars: Record<string, string> = {};
        try {
          const candidate = JSON.parse(wranglerConfig).vars;
          if (candidate && typeof candidate === "object" && !Array.isArray(candidate))
            vars = candidate;
        } catch {
          // The preview shim can run without optional environment bindings.
        }
        await mkdir(dirname(target), { recursive: true });
        await writeFile(
          target,
          `${marker}\nimport server from ${JSON.stringify(specifier.startsWith(".") ? specifier : `./${specifier}`)};\nconst env = ${JSON.stringify(vars)};\nconst ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };\nexport default { fetch(request) { Object.defineProperty(request, "ip", { value: undefined, writable: true, configurable: true }); return server.fetch(request, env, ctx); } };\n`,
        );
        shimPath = target;
      },
    },
    closeBundle: {
      order: "post",
      async handler() {
        if (shimPath) await rm(shimPath, { force: true });
        shimPath = undefined;
      },
    },
  };
  return plugin as Plugin;
}
