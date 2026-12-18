const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { once } = require('events');
const { start, shutdown } = require('../tools/server');

let server, base;

before(async () => {
  const siteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));

  fs.writeFileSync(
    path.join(siteDir, 'hello.html'),
    '<h1>Hello</h1>'
  );

  // Port 0 lets the operating system select a free port.
  server = start({
    port: 0,
    siteDir,
    appEnv: 'test'
  });

  await once(server, 'listening');
  base = `http://localhost:${server.address().port}`;
});

after(async () => {
  shutdown(server, 'test');
  await once(server, 'close');
});

test('/health reports ok and the environment', async () => {
  const res = await fetch(`${base}/health`);

  assert.strictEqual(res.status, 200);

  const body = await res.json();

  assert.strictEqual(body.status, 'ok');
  assert.strictEqual(body.env, 'test');
});

test('a built page is served as HTML', async () => {
  const res = await fetch(`${base}/hello.html`);

  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /<h1>Hello<\/h1>/);
});

test('the home page links to every page', async () => {
  const res = await fetch(`${base}/`);

  assert.match(await res.text(), /hello\.html/);
});

test('a missing page is a 404', async () => {
  const res = await fetch(`${base}/nope.html`);

  assert.strictEqual(res.status, 404);
});

test('only .html files are served', async () => {
  const res = await fetch(`${base}/package.json`);

  assert.strictEqual(res.status, 404);
});

test('/visits without a database is a 503', async () => {
  const res = await fetch(`${base}/visits`);
  assert.strictEqual(res.status, 503);
});

test('/visits returns the count from the counter', async () => {
  const counter = { hit: async () => 5 };
  const s = start({ port: 0, siteDir: os.tmpdir(), appEnv: 'test' }, counter);
  await once(s, 'listening');
  const res = await fetch(`http://localhost:${s.address().port}/visits`);
  const body = await res.json();
  assert.strictEqual(body.visits, 5);
  assert.strictEqual(body.served_by, os.hostname());
  shutdown(s, 'test');
  await once(s, 'close');
});

test('a database error is a 500, not a crash', async () => {
  const counter = { hit: async () => { throw new Error('gone'); } };
  const s = start({ port: 0, siteDir: os.tmpdir(), appEnv: 'test' }, counter);
  await once(s, 'listening');
  const res = await fetch(`http://localhost:${s.address().port}/visits`);
  assert.strictEqual(res.status, 500);
  shutdown(s, 'test');
  await once(s, 'close');
});

test('shutdown closes the database connections', async () => {
  let ended = false;
  const counter = { end: () => { ended = true; } };
  const s = start({ port: 0, siteDir: os.tmpdir(), appEnv: 'test' });
  await once(s, 'listening');
  shutdown(s, 'test', counter);
  await once(s, 'close');
  assert.strictEqual(ended, true);
});

test('an unreachable database makes the app exit 1', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const r = spawnSync(process.execPath,
    [path.join(__dirname, '..', 'tools', 'server.js')],
    { env: { ...process.env, DB_URL: 'postgres://x:y@127.0.0.1:1/z' },
      encoding: 'utf8', timeout: 10000 });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /cannot reach the database/);
});
