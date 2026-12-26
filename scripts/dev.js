// npm run dev: starts the API (port 4000, restarts on changes) and the Vite
// client (port 5173, which forwards /api and /socket.io to the API) together.
// Plain Node, no extra library. Ctrl-C, or either one stopping, stops both.
const { spawn } = require('child_process');
const path = require('path');

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const root = path.join(__dirname, '..');

const apps = [
  { name: 'server', dir: 'server' },
  { name: 'client', dir: 'client' },
].map(({ name, dir }) => {
  const child = spawn(npm, ['run', 'dev'], {
    cwd: path.join(root, dir),
    shell: process.platform === 'win32', // npm.cmd needs a shell on Windows
  });
  // Prefix each line so you can tell the two apart.
  const prefix = (stream, out) =>
    stream.on('data', (chunk) => {
      for (const line of chunk.toString().split('\n')) if (line) out.write(`[${name}] ${line}\n`);
    });
  prefix(child.stdout, process.stdout);
  prefix(child.stderr, process.stderr);
  child.on('exit', (code) => stopAll(code ?? 0));
  return child;
});

let stopping = false;
function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const child of apps) if (child.exitCode === null) child.kill('SIGTERM');
  process.exitCode = code;
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
