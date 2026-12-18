// Shared helpers for AI providers: streaming readers, timeouts, error messages.

async function* readLines(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      yield line;
    }
  }
  if (buf.trim()) yield buf;
}

// Server-Sent Events: yields the JSON payload of each "data:" line
async function* readSSE(res) {
  for await (const line of readLines(res)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    try { yield JSON.parse(data); } catch { /* ignore keep-alive */ }
  }
}

function withTimeout(signal, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new Error(`timeout after ${Math.round(ms / 1000)}s`)), ms);
  if (signal) signal.addEventListener('abort', () => ctrl.abort(signal.reason), { once: true });
  return { signal: ctrl.signal, done: () => clearTimeout(t) };
}

async function errorText(res) {
  let body = '';
  try { body = await res.text(); } catch { /* ignore */ }
  let msg = body;
  try { const j = JSON.parse(body); msg = j.error?.message || j.error || j.message || body; } catch { /* not json */ }
  return `HTTP ${res.status}: ${String(msg).slice(0, 300)}`;
}

function friendly(err) {
  const m = String(err?.message || err);
  if (/ECONNREFUSED|fetch failed/i.test(m)) return 'Cannot connect. Is the AI server running?';
  if (/401|403|API key|permission/i.test(m)) return 'The API key was rejected. Check it in Settings > AI.';
  if (/429|quota|rate/i.test(m)) return 'Rate limit or quota reached. Wait a bit or use another model.';
  if (/404|not found/i.test(m)) return `Model not found. ${m}`;
  if (/timeout|abort/i.test(m)) return 'The AI took too long to answer.';
  return m.slice(0, 300);
}

module.exports = { readLines, readSSE, withTimeout, errorText, friendly };
