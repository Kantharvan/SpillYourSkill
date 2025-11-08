import { spawn } from 'node:child_process';
import open from 'open';

const PORT = process.env.PORT || 5173;

function waitForReady(proc) {
  return new Promise((resolve) => {
    proc.stdout.on('data', (buf) => {
      const s = buf.toString();
      process.stdout.write(s);
      const m = s.match(/http:\/\/localhost:\d+/i);
      if (m) resolve(m[0]);
    });
    proc.stderr.on('data', (buf) => process.stderr.write(buf.toString()));
    proc.on('exit', () => resolve(null));
  });
}

async function main() {
  console.log('Building...');
  const build = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { stdio: 'inherit' });
  await new Promise((r) => build.on('exit', r));

  console.log('Starting preview server...');
  const prev = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'preview'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const url = await waitForReady(prev);
  if (!url) {
    console.error('Preview failed to start.');
    process.exit(1);
  }
  const controlUrl = `${url}/?view=control`;
  const stageUrl = `${url}/?view=stage&clean=1`;
  console.log('Opening Control:', controlUrl);
  await open(controlUrl);
  console.log('Opening Stage:', stageUrl);
  await open(stageUrl);
  console.log('✅ One-click preview launched. Use the Control window to operate.');
}

main().catch((e) => { console.error(e); process.exit(1); });
