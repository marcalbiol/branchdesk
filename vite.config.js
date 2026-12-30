import { defineConfig } from "vite";

export const ignoredNativeFiles = /(^|[\\/])src-tauri([\\/]|$)/;

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    watch: {
      // Ignore the directory itself before chokidar descends into Rust build outputs.
      ignored: [ignoredNativeFiles, /(^|[\\/])(?:dist|\.branchdesk|test-results|\.git)([\\/]|$)/]
    }
  },
  clearScreen: false
});
