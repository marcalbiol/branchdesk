import {defineConfig} from "@playwright/test";
const port=process.env.BRANCHDESK_TEST_PORT || "1420";
export default defineConfig({
  testDir:"./tests/e2e",
  timeout:30000,
  use:{baseURL:"http://127.0.0.1:"+port,channel:process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace:"retain-on-failure"},
  webServer:{
    command:"node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "+port,
    env:{VITE_BRANCHDESK_TEST_EXAMPLE:"1"},
    url:"http://127.0.0.1:"+port,
    reuseExistingServer:process.env.BRANCHDESK_REUSE_TEST_SERVER==="1" && !process.env.CI,
    timeout:30000
  },
  reporter:"list"
});
