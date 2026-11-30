import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.purefolio",
  appName: "Purefolio",
  webDir: "native/www",
  plugins: { CapacitorHttp: { enabled: true } },
  server: { androidScheme: "https" },
  backgroundColor: "#000000",
};
export default config;
