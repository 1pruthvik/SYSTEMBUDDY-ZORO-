#!/usr/bin/env node
// Generic hook: send any state to the Zoro Companion.
// Usage:  node pet-event.js <state> [message] [source]
//   state: working | waiting | done | error | idle | message
// Example (Claude Code hooks, VS Code tasks, build scripts, etc.):
//   node pet-event.js working "Building project..." claude
//   node pet-event.js done "Build passed!"
const http = require('http');
const PORT = Number(process.env.ZORO_PORT || 4545);
const [state = 'message', message = '', source = ''] = process.argv.slice(2);

// Claude Code passes JSON on stdin – drain it so the hook exits cleanly.
if (!process.stdin.isTTY) { process.stdin.on('data', () => {}); process.stdin.on('error', () => {}); }

const data = JSON.stringify({ state, message, source });
const req = http.request({
  host: '127.0.0.1', port: PORT, path: '/event', method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
  timeout: 2000,
}, (res) => { res.resume(); res.on('end', () => process.exit(0)); });
req.on('error', () => process.exit(0));
req.on('timeout', () => { req.destroy(); process.exit(0); });
req.end(data);
setTimeout(() => process.exit(0), 2500);
