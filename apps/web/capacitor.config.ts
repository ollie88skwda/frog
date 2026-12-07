import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.olivernguyen.frog",
  appName: "Frog",
  // Bundled Vite build (not server.url). Origin is capacitor://localhost.
  webDir: "dist",
  loggingBehavior: "production",
  ios: { contentInset: "never", backgroundColor: "#191513" },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 600,
      backgroundColor: "#191513",
    },
  },
};
export default config;
