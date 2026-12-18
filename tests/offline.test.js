const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { validate } = require('../src/main/settings');
const { createProvider } = require('../src/main/ai');

test('offline mode is the default and never creates an AI network provider', async () => {
  const settings = validate({});
  assert.equal(settings.ai.provider, 'offline');
  assert.equal(validate({ ai: { provider: 'ollama' } }).ai.provider, 'ollama');
  await assert.rejects(createProvider(settings, {}).chat({}), /Offline mode/);
});

test('offline mode skips screen capture and uses preset lines', async () => {
  const originalLoad = Module._load;
  const brainPath = require.resolve('../src/main/brain');
  let captures = 0;
  try {
    Module._load = function (id, ...args) {
      if (id === 'electron') return { powerMonitor: { getSystemIdleTime: () => 0 } };
      if (id === './capture' && args[0]?.filename === brainPath) return { captureRegion: async () => { captures++; } };
      return originalLoad.call(this, id, ...args);
    };
    delete require.cache[brainPath];
    const { Brain } = require(brainPath);
    const settings = validate({ watching: { enabled: true } });
    const brain = new Brain({ settings: { get: () => settings }, fallback: { break: ['Take a break.'] }, getProvider: () => { throw new Error('must not call provider'); } });
    brain.pickFallback = () => 'Take a break.';
    brain.current = { bounds: { x: 0, y: 0, width: 100, height: 100 }, blocked: false };
    await brain.watchTick();
    assert.equal(captures, 0);
    assert.equal(await brain.generateLine('break', 'break'), 'Take a break.');
  } finally {
    Module._load = originalLoad;
    delete require.cache[brainPath];
  }
});

test('OBS overlay uses the bundled idle frames and loops without a server', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const root = path.join(__dirname, '..');
  const draws = [];
  let timer;
  let image;
  class FakeImage {
    constructor() { image = this; }
    set src(value) { this.path = value; }
  }
  const context = {
    document: { getElementById: () => ({ width: 192, height: 208, getContext: () => ({ clearRect() {}, drawImage: (...args) => draws.push(args) }) }) },
    Image: FakeImage,
    setInterval: (fn) => { timer = fn; },
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'obs/overlay.js'), 'utf8'), context);
  assert.ok(fs.existsSync(path.resolve(root, 'obs', image.path)));
  image.onload();
  for (let i = 0; i < 6; i++) timer();
  assert.deepEqual(draws.map((args) => args[1]), [0, 192, 384, 576, 768, 960, 0]);
});
