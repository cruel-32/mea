import { spawn } from 'node:child_process';

const DEV_URL = 'http://localhost:5180';

async function isServerReady(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerReady(url)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

let viteProc = null;
const alreadyRunning = await isServerReady(DEV_URL);

if (!alreadyRunning) {
  console.log('Starting Vite dev server on', DEV_URL);
  viteProc = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev'], {
    stdio: 'inherit',
  });
  const ok = await waitForServer(DEV_URL);
  if (!ok) {
    console.error('Timed out waiting for Vite dev server.');
    viteProc.kill();
    process.exit(1);
  }
}

console.log('Launching MEA Studio Electron desktop window...');
const electronBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const electronProc = spawn(electronBin, ['electron', '.'], {
  stdio: 'inherit',
  env: { ...process.env, MEA_DEV_URL: DEV_URL },
});

electronProc.on('exit', (code) => {
  if (viteProc) viteProc.kill();
  process.exit(code ?? 0);
});
