const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Module = require('node:module');
const { createHookServer } = require('../src/main/hookServer');

function request(port, pathname, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: pathname, headers, agent: false }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
}

test('hook server allows local scripts but blocks browser and rebinding requests', async (t) => {
  const events = [];
  const hooks = createHookServer({ getPort: () => 0, onEvent: (event) => events.push(event) });
  t.after(() => hooks.stop());
  hooks.start();
  for (let i = 0; i < 100 && !hooks.status().running; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(hooks.status().running, true);
  const { port } = hooks.status();
  assert.equal(await request(port, '/event?state=done&message=hello'), 200);
  assert.equal(await request(port, '/say?text=bad', { origin: 'https://example.com' }), 403);
  assert.equal(await request(port, '/say?text=bad', { 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await request(port, '/say?text=bad', { host: 'attacker.example' }), 403);
  assert.equal(events.length, 1);
  assert.equal(events[0].message, 'hello');
});

test('capture refuses to substitute another display', async () => {
  const originalLoad = Module._load;
  const capturePath = require.resolve('../src/main/capture');
  try {
    Module._load = function (id, ...args) {
      if (id === 'electron') return {
        screen: { getDisplayMatching: () => ({ id: 2, bounds: { x: 0, y: 0, width: 100, height: 100 }, scaleFactor: 1 }) },
        desktopCapturer: { getSources: async () => [{ display_id: '1', thumbnail: { isEmpty: () => false } }] },
      };
      return originalLoad.call(this, id, ...args);
    };
    delete require.cache[capturePath];
    const { captureRegion } = require(capturePath);
    assert.equal(await captureRegion({ x: 0, y: 0, width: 100, height: 100 }), null);
  } finally {
    Module._load = originalLoad;
    delete require.cache[capturePath];
  }
});
