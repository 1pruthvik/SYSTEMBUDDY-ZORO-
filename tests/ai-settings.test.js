const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { Settings } = require('../src/main/settings');
const { createProvider, testProvider } = require('../src/main/ai');

test('saved Gemini key is restored and sent in the request header', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zoro-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = new Settings(dir);
  settings.update({ ai: { provider: 'gemini' }, secrets: { gemini: '  test-key  ' } });
  const restored = new Settings(dir);
  restored.load();
  assert.equal(restored.publicView().hasKey.gemini, true);
  assert.equal(restored.publicView().secrets, undefined);
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  global.fetch = async (url, options) => {
    assert.match(url, /generativelanguage\.googleapis\.com/);
    assert.ok(!url.includes('test-key'));
    assert.equal(options.headers['x-goog-api-key'], 'test-key');
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Ready, captain.' }] } }] }) };
  };
  const result = await testProvider(createProvider(restored.get(), restored.secrets));
  assert.equal(result.ok, true);
  assert.equal(result.text, 'Ready, captain.');
});

test('connection test preserves API errors and rejects empty responses', async (t) => {
  const originalFetch = global.fetch;
  t.after(() => { global.fetch = originalFetch; });
  const settings = new Settings(os.tmpdir());
  settings.data.ai.provider = 'gemini';
  const provider = createProvider(settings.get(), { gemini: 'test-key' });
  global.fetch = async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'API key not valid' } }) });
  const failure = await testProvider(provider);
  assert.equal(failure.ok, false);
  assert.match(failure.error, /API key/);
  global.fetch = async () => ({ ok: true, json: async () => ({ candidates: [] }) });
  const empty = await testProvider(provider);
  assert.equal(empty.ok, false);
  assert.match(empty.error, /empty response/);
});

test('failed settings writes do not report a saved key or retain it in memory', () => {
  const settings = new Settings(os.tmpdir());
  settings.save = () => { throw new Error('disk unavailable'); };
  assert.throws(() => settings.update({ secrets: { gemini: 'test-key' } }), /Could not save settings/);
  assert.equal(settings.publicView().hasKey.gemini, false);
});

test('setup connection test returns the error instead of undefined', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/renderer/settings/settings.js'), 'utf8');
  const start = source.indexOf('  async function runTest(vision) {');
  const end = source.indexOf("  $('#testChat').onclick", start);
  assert.ok(start >= 0 && end > start);
  const out = {};
  const runTest = vm.runInNewContext(`(${source.slice(start, end).trim()})`, {
    $: () => out,
    call: async () => { throw new Error('API key rejected'); },
  });
  const result = await runTest(false);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'API key rejected');
  assert.match(out.textContent, /API key rejected/);
});
