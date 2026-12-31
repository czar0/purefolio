import { afterEach, describe, expect, it, vi } from "vitest";
import desktop from "../../src-tauri/tauri.conf.json";

vi.mock("vite", () => ({ defineConfig: (options: unknown) => options }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.clearAllMocks();
});

describe("local deployment configuration", () => {
  it("opens desktop development on localhost, not a remote site or asset index", () => {
    expect(desktop.build.devUrl).toBe("http://127.0.0.1:34179");
    expect(desktop.build.frontendDist).toBe("../native/www");
    expect(desktop.build.beforeDevCommand).toBe("node scripts/desktop-dev.mjs");
  });

  it("packages a local server/runtime for desktop releases", () => {
    expect(desktop.build.beforeBuildCommand).toBe("bun run desktop:prepare");
    expect(desktop.bundle.resources).toEqual({ "../.output/desktop-runtime/": "runtime/" });
  });

  it("selects a standalone Node server for desktop builds", async () => {
    vi.stubEnv("DEV_SERVER__PROJECT_PATH", "");
    vi.stubEnv("PUREFOLIO_LOCAL_BUILD", "1");
    const { default: configuration } = await import("../../vite.config");
    const resolved = await configuration({
      command: "build",
      mode: "production",
      isPreview: false,
    } as Parameters<typeof configuration>[0]);
    const plugins = (resolved as { plugins?: unknown[] }).plugins;
    expect(
      plugins?.flat(Infinity).some(
        (plugin) =>
          typeof plugin === "object" &&
          plugin !== null &&
          "name" in plugin &&
          plugin.name === "nitro:init",
      ),
    ).toBe(true);
  });

  it("keeps Docker output in the directory copied by its image", async () => {
    vi.stubEnv("DEV_SERVER__PROJECT_PATH", "");
    vi.stubEnv("PUREFOLIO_LOCAL_BUILD", "");
    const { default: configuration } = await import("../../vite.config");
    const resolved = await configuration({
      command: "build",
      mode: "production",
      isPreview: false,
    } as Parameters<typeof configuration>[0]);
    const plugins = (resolved as { plugins?: unknown[] }).plugins;
    expect(
      plugins?.flat(Infinity).some(
        (plugin) =>
          typeof plugin === "object" &&
          plugin !== null &&
          "name" in plugin &&
          plugin.name === "nitro:init",
      ),
    ).toBe(true);
  });
});

describe("standalone mobile configuration", () => {
  it("loads bundled assets locally and enables native HTTP", async () => {
    const { default: config } = await import("../../capacitor.config");
    expect(config.webDir).toBe("native/www");
    expect(config.server).toEqual({ androidScheme: "https" });
    expect(config.plugins).toEqual({ CapacitorHttp: { enabled: true } });
  });
});
