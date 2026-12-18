// Ollama provider (local, private). Docs: https://github.com/ollama/ollama/blob/main/docs/api.md
const { readLines, withTimeout, errorText } = require('./util');

function createOllama(cfg, common) {
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const modelFor = (kind) => (kind === 'chat' && cfg.chatModel) ? cfg.chatModel : cfg.visionModel;

  async function chat({ system, messages, json = false, onToken, signal, maxTokens = 400, kind = 'chat', timeoutMs = 120000 }) {
    const msgs = [];
    if (system) msgs.push({ role: 'system', content: system });
    for (const m of messages) {
      const o = { role: m.role, content: m.content };
      if (m.images?.length) o.images = m.images;
      msgs.push(o);
    }
    const body = {
      model: modelFor(kind),
      messages: msgs,
      stream: !!onToken,
      options: { temperature: common.temperature, num_predict: maxTokens },
      keep_alive: '30m',
    };
    if (json) body.format = 'json';
    if (cfg.disableThinking) body.think = false;

    const run = async (b) => {
      const t = withTimeout(signal, timeoutMs);
      try {
        const res = await fetch(`${base}/api/chat`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b), signal: t.signal,
        });
        if (!res.ok) throw new Error(await errorText(res));
        if (!b.stream) {
          const j = await res.json();
          return j.message?.content || '';
        }
        let full = '';
        for await (const line of readLines(res)) {
          if (!line.trim()) continue;
          const j = JSON.parse(line);
          if (j.error) throw new Error(j.error);
          const tok = j.message?.content || '';
          if (tok) { full += tok; onToken(tok); }
          if (j.done) break;
        }
        return full;
      } finally { t.done(); }
    };

    try {
      return await run(body);
    } catch (e) {
      // some models reject the "think" flag. Retry once without it.
      if (body.think !== undefined && /think/i.test(String(e.message))) {
        delete body.think;
        return run(body);
      }
      throw e;
    }
  }

  async function listModels() {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(await errorText(res));
    const j = await res.json();
    return (j.models || []).map((m) => m.name);
  }

  async function status() {
    try {
      const models = await listModels();
      return { running: true, models };
    } catch (e) {
      return { running: false, error: String(e.message || e) };
    }
  }

  // Streams pull progress: onProgress({status, completed, total})
  async function pull(model, onProgress, signal) {
    const res = await fetch(`${base}/api/pull`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, stream: true }), signal,
    });
    if (!res.ok) throw new Error(await errorText(res));
    for await (const line of readLines(res)) {
      if (!line.trim()) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      onProgress?.(j);
    }
    return true;
  }

  return { name: 'ollama', chat, listModels, status, pull, modelFor };
}

module.exports = { createOllama };
