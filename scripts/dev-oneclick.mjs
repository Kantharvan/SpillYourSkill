import { spawn } from 'node:child_process';
import open from 'open';

const PORT = process.env.PORT || 5173;

function waitForReady(proc) {
  return new Promise((resolve) => {
    proc.stdout.on('data', (buf) => {
      const s = buf.toString();
      process.stdout.write(s);
      const m = s.match(/Local:\s*(http:\/\/localhost:\d+)\//i);
      if (m) resolve(m[1]);
    });
    proc.stderr.on('data', (buf) => process.stderr.write(buf.toString()));
    proc.on('exit', () => resolve(null));
  });
}

async function main() {
  console.log('Starting Vite dev server...');
  const dev = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev', '--', '--port', PORT, '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const url = await waitForReady(dev);
  if (!url) {
    console.error('Dev server failed to start.');
    process.exit(1);
  }
  const controlUrl = `${url}/?view=control`;
  const stageUrl = `${url}/?view=stage&clean=1`;
  console.log('Opening Control:', controlUrl);
  await open(controlUrl);
  console.log('Opening Stage:', stageUrl);
  await open(stageUrl);
  console.log('✅ One-click dev launched. Use the Control window to operate.');
}

main().catch((e) => { console.error(e); process.exit(1); });
