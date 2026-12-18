#!/usr/bin/env node
// Codex "notify" hook → tells your Zoro Companion when Codex finishes a turn.
// Codex runs:  node codex-notify.js '<json payload>'
// Add to  %USERPROFILE%\.codex\config.toml :
//   notify = ["node", "C:\\path\\to\\zoro-companion\\hooks\\codex-notify.js"]
const http = require('http');
const PORT = Number(process.env.ZORO_PORT || 4545);

let payload = {};
try { payload = JSON.parse(process.argv[process.argv.length - 1]); } catch { /* not JSON */ }

let msg = payload['last-assistant-message'] || 'Codex finished the task.';
msg = String(msg).replace(/\s+/g, ' ').trim();
if (msg.length > 180) msg = msg.slice(0, 177) + '…';

const state = payload.type && payload.type !== 'agent-turn-complete' ? 'message' : 'done';
post({ state, source: 'codex', message: msg });

function post(obj) {
  const data = JSON.stringify(obj);
  const req = http.request({
    host: '127.0.0.1', port: PORT, path: '/event', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    timeout: 2000,
  }, (res) => res.resume());
  req.on('error', () => {}); // pet not running → ignore silently
  req.on('timeout', () => req.destroy());
  req.end(data);
}
