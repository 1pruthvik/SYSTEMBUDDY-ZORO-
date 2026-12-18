// Any OpenAI-compatible API: OpenAI, Groq, OpenRouter, LM Studio, vLLM, etc.
const { readSSE, withTimeout, errorText } = require('./util');

function createOpenAI(cfg, common, apiKey) {
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const modelFor = (kind) => (kind === 'chat' && cfg.chatModel) ? cfg.chatModel : cfg.visionModel;
  const headers = () => ({
    'Content-Type': 'application/json',
    ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  });

  async function chat({ system, messages, json = false, onToken, signal, maxTokens = 400, kind = 'chat', timeoutMs = 90000 }) {
    const msgs = [];
    if (system) msgs.push({ role: 'system', content: system });
    for (const m of messages) {
      if (m.images?.length) {
        msgs.push({
          role: m.role,
          content: [
            { type: 'text', text: m.content },
            ...m.images.map((b64) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } })),
          ],
        });
      } else msgs.push({ role: m.role, content: m.content });
    }
    const body = { model: modelFor(kind), messages: msgs, temperature: common.temperature, max_tokens: maxTokens, stream: !!onToken };
    if (json) body.response_format = { type: 'json_object' };
    const t = withTimeout(signal, timeoutMs);
    try {
      const res = await fetch(`${base}/chat/completions`, { method: 'POST', headers: headers(), body: JSON.stringify(body), signal: t.signal });
      if (!res.ok) throw new Error(await errorText(res));
      if (!body.stream) {
        const j = await res.json();
        return j.choices?.[0]?.message?.content || '';
      }
      let full = '';
      for await (const j of readSSE(res)) {
        const tok = j.choices?.[0]?.delta?.content || '';
        if (tok) { full += tok; onToken(tok); }
      }
      return full;
    } finally { t.done(); }
  }

  async function listModels() {
    const res = await fetch(`${base}/models`, { headers: headers(), signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(await errorText(res));
    const j = await res.json();
    return (j.data || []).map((m) => m.id).sort();
  }

  return { name: 'openai', chat, listModels, modelFor };
}

module.exports = { createOpenAI };
