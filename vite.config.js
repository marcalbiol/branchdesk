import { defineConfig, searchForWorkspaceRoot } from "vite";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ignoredNativeFiles = /(^|[\\/])src-tauri([\\/]|$)/;

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    fs: {
      allow: [searchForWorkspaceRoot(process.cwd()), realpathSync(fileURLToPath(new URL("./node_modules", import.meta.url)))]
    },
    watch: {
      // Ignore the directory itself before chokidar descends into Rust build outputs.
      ignored: [ignoredNativeFiles, /(^|[\\/])(?:dist|\.branchdesk|test-results|\.git)([\\/]|$)/]
    }
  },
  clearScreen: false
});
