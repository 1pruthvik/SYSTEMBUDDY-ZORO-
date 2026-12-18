// Provider factory: one interface for every AI backend.
//   provider.chat({system, messages:[{role, content, images?}], json, onToken, kind:'vision'|'chat'})
const { createOllama } = require('./ollama');
const { createGemini } = require('./gemini');
const { createOpenAI } = require('./openai');
const { friendly } = require('./util');

function createProvider(settings, secrets) {
  const ai = settings.ai;
  const common = { temperature: ai.temperature };
  switch (ai.provider) {
    case 'offline': return { chat: async () => { throw new Error('Offline mode: AI chat and screen analysis require a model. Local commands still work.'); } };
    case 'gemini': return createGemini(ai.gemini, common, secrets.gemini);
    case 'openai': return createOpenAI(ai.openai, common, secrets.openai);
    case 'ollama':
    default: return createOllama(ai.ollama, common);
  }
}

// Used by Settings > AI "Test" buttons
async function testProvider(provider, { image } = {}) {
  const started = Date.now();
  try {
    const text = await provider.chat({
      system: 'You are a connection test. Reply with a short sentence.',
      messages: [{ role: 'user', content: image ? 'Describe this image in 8 words.' : 'Say: "Ready, captain."', images: image ? [image] : undefined }],
      maxTokens: 60,
      kind: image ? 'vision' : 'chat',
      timeoutMs: 180000,
    });
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('The model returned an empty response. Check the selected model and try again.');
    }
    return { ok: true, text: text.trim().slice(0, 200), ms: Date.now() - started };
  } catch (e) {
    return { ok: false, error: friendly(e), ms: Date.now() - started };
  }
}

module.exports = { createProvider, testProvider, friendly };
