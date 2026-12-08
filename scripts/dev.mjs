import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');

// Accept --port/-p from preview runners while ignoring Vite-style flags such as --host.
const args = process.argv.slice(2);
let port = '3000';
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg.startsWith('--port=')) {
    port = arg.slice('--port='.length);
  } else if ((arg === '--port' || arg === '-p') && args[i + 1]) {
    port = args[i + 1];
    i += 1;
  }
}

// Clear production `.next` artifacts from `next build` so `next dev` starts cleanly without mixed manifests or socket resets.
const nextDir = path.join(process.cwd(), '.next');
if (fs.existsSync(path.join(nextDir, 'BUILD_ID'))) {
  fs.rmSync(nextDir, { recursive: true, force: true });
}

const child = spawn(
  process.execPath,
  [nextBin, 'dev', '--port', port, '--hostname', '0.0.0.0'],
  { stdio: 'inherit' }
);

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
