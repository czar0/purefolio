import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { spaPreviewShim } from "./src/lib/spa-preview-shim";

export default defineConfig(({ command }) => {
  const localBuild = process.env["PUREFOLIO_LOCAL_BUILD"] === "1";
  const mobileBuild = process.env["PUREFOLIO_MOBILE_BUILD"] === "1";
  return {
    plugins: [
      tailwindcss(),
      tanstackStart({
        importProtection: {
          behavior: "error",
          client: { files: ["**/server/**"], specifiers: ["server-only"] },
        },
        server: { entry: "server" },
        ...(mobileBuild
          ? {
              spa: {
                enabled: true,
                maskPath: "/",
                prerender: { outputPath: "/index", crawlLinks: false, retryCount: 0 },
              },
            }
          : {}),
      }),
      ...(command === "build"
        ? [
            nitro({
              preset: localBuild ? "node-server" : "cloudflare-module",
              output: { dir: ".output" },
            }),
          ]
        : []),
      ...(command === "build" && mobileBuild ? [spaPreviewShim()] : []),
      react(),
    ],
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      tsconfigPaths: true,
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    css: { transformer: "lightningcss" },
    server: { host: "::", port: 8080 },
  };
});
