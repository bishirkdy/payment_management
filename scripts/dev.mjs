import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
config({ path: join(root, '.env') });
const local = join(root, '.local');
const binary = join(local, 'mongodb-win32-x86_64-windows-7.0.28', 'bin', 'mongod.exe');
const children = [];
let stopping = false;
const mongoUri = process.env.MONGODB_URI || '';
const localMongo = /(^mongodb:\/\/)(127\.0\.0\.1|localhost)([:/]|$)/i.test(mongoUri);
const apiPort = Number(process.env.PORT || 4000);
const clientPort = Number(process.env.VITE_DEV_PORT || 5173);

function command(name, args, options = {}) {
  const windows = process.platform === 'win32';
  return spawn(windows ? (process.env.ComSpec || 'cmd.exe') : name,
    windows ? ['/d', '/s', '/c', name, ...args] : args,
    { cwd: root, stdio: 'inherit', ...options });
}

function reachable(port, host = '127.0.0.1') {
  return new Promise(done => {
    const socket = connect({ host, port });
    socket.once('connect', () => { socket.destroy(); done(true); });
    socket.once('error', () => { socket.destroy(); done(false); });
  });
}

async function waitForMongo() {
  for (let i = 0; i < 80; i++) {
    if (await reachable(27017)) return;
    await new Promise(done => setTimeout(done, 250));
  }
  throw new Error('MongoDB did not start on 127.0.0.1:27017. Check .local/mongod.log.');
}

async function runSetup(name) {
  const child = command('npm', ['run', name]);
  const code = await new Promise((done, reject) => {
    child.once('error', reject);
    child.once('exit', code => done(code));
  });
  if (code !== 0) throw new Error(`${name} failed; see the error above.`);
}

function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

try {
  if (localMongo && !await reachable(27017)) {
    mkdirSync(join(local, 'data'), { recursive: true });
    const mongod = existsSync(binary) ? binary : 'mongod';
    const db = spawn(mongod, ['--dbpath', join(local, 'data'), '--replSet', 'rs0', '--bind_ip', '127.0.0.1', '--port', '27017', '--logpath', join(local, 'mongod.log'), '--logappend'], { cwd: root, stdio: 'ignore' });
    children.push(db);
    db.on('error', () => console.error('MongoDB executable missing. Install MongoDB Community Server or place the Windows ZIP in .local; see README.md.'));
    await waitForMongo();
  }
  if (localMongo) await runSetup('db:init');
  await runSetup('seed');
  const [apiRunning, clientV4, clientV6] = await Promise.all([reachable(apiPort), reachable(clientPort), reachable(clientPort, '::1')]);
  const clientRunning = clientV4 || clientV6;
  if (apiRunning && clientRunning) {
    console.log(`API and client are already running. Open http://localhost:${clientPort}.`);
    process.exit(0);
  }
  if (apiRunning || clientRunning) throw new Error(`Only one application port is available. Close the existing API/client process or free ports ${apiPort} and ${clientPort}, then retry.`);
  for (const workspace of ['server', 'client']) {
    const child = command('npm', ['run', 'dev', '-w', workspace]);
    children.push(child);
    child.on('exit', code => {
      if (!stopping) { console.error(`${workspace} stopped (code ${code}); stopping development environment.`); stop(); }
    });
  }
  console.log(`Development environment starting: http://localhost:${clientPort} (API port ${apiPort}).`);
} catch (error) {
  console.error(`Startup failed: ${error.message}`);
  stop();
  process.exitCode = 1;
}
