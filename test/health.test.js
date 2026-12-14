// Health endpoint used by Render's health check. Runs against the local server in a temporary data folder.
const { test } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('GET /api/health returns 200 without a session', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pxs-health-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DATA_DIR: dir, APP_URL: 'http://app.test' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let res = null;
    for (let i = 0; i < 50 && !res; i++) {
      try { res = await fetch(base + '/api/health'); } catch { await sleep(100); }
    }
    assert.ok(res, 'server started');
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.ok, true);
  } finally {
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
