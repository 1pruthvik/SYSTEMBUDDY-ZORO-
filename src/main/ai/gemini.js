// Google Gemini provider (REST, no SDK needed). Docs: https://ai.google.dev/api
const { readSSE, withTimeout, errorText } = require('./util');

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

function createGemini(cfg, common, apiKey) {
  const modelFor = (kind) => (kind === 'chat' && cfg.chatModel) ? cfg.chatModel : cfg.visionModel;
  const cleanModel = (m) => String(m).replace(/^models\//, '');

  async function chat({ system, messages, json = false, onToken, signal, maxTokens = 400, kind = 'chat', timeoutMs = 90000 }) {
    if (!apiKey) throw new Error('No Gemini API key. Add it in Settings > AI (401).');
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        ...(m.images || []).map((b64) => ({ inline_data: { mime_type: 'image/jpeg', data: b64 } })),
        { text: m.content || ' ' },
      ],
    }));
    const body = {
      contents,
      generationConfig: { temperature: common.temperature, maxOutputTokens: Math.max(maxTokens, 256) },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (json) body.generationConfig.responseMimeType = 'application/json';

    const model = cleanModel(modelFor(kind));
    const stream = !!onToken;
    const url = `${BASE}/models/${encodeURIComponent(model)}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
    const t = withTimeout(signal, timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: t.signal,
      });
      if (!res.ok) throw new Error(await errorText(res));
      const textOf = (j) => (j.candidates?.[0]?.content?.parts || []).map((p) => (p.thought ? '' : p.text || '')).join('');
      if (!stream) return textOf(await res.json());
      let full = '';
      for await (const j of readSSE(res)) {
        const tok = textOf(j);
        if (tok) { full += tok; onToken(tok); }
      }
      return full;
    } finally { t.done(); }
  }

  async function listModels() {
    if (!apiKey) throw new Error('No Gemini API key');
    const res = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(await errorText(res));
    const j = await res.json();
    return (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => cleanModel(m.name))
      .filter((n) => /gemini|gemma/i.test(n));
  }

  return { name: 'gemini', chat, listModels, modelFor };
}

module.exports = { createGemini };
