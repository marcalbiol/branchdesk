import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cli = require.resolve('@tauri-apps/cli/tauri.js');
const child = spawn(process.execPath, [cli, 'dev', '--no-watch', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, BRANCHDESK_SELF_CHECKOUT_NO_WATCH: '1' },
});
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
