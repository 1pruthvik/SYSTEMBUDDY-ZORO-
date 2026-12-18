// Local HTTP hook server so Codex / Claude Code / Gemini CLI / any script can make Zoro react.
//   POST http://127.0.0.1:4545/event   {"state":"working|waiting|done|error|idle","message":"...","source":"codex"}
//   GET  http://127.0.0.1:4545/event?state=done&message=Hi
//   GET  http://127.0.0.1:4545/say?text=Hello
const http = require('http');

function createHookServer({ onEvent, getPort }) {
  let server = null;
  let status = { running: false, port: null, error: null };

  const clean = (d) => ({
    state: String(d.state || 'message').toLowerCase().slice(0, 20),
    message: d.message ? String(d.message).replace(/\s+/g, ' ').slice(0, 400) : '',
    source: d.source ? String(d.source).slice(0, 30) : '',
  });

  function reply(res, code, obj) {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  }

  function start() {
    stop();
    const port = getPort();
    server = http.createServer((req, res) => {
      // Browser pages must not be able to trigger local events, including via
      // simple cross-origin GETs or DNS rebinding. CLI hooks send neither header.
      const host = (req.headers.host || '').toLowerCase();
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
          req.headers.origin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'none')) {
        return reply(res, 403, { error: 'browser requests are not allowed' });
      }
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/health') return reply(res, 200, { ok: true, app: 'zoro-companion' });
      if (req.method === 'GET' && u.pathname === '/say') {
        onEvent(clean({ state: 'message', message: u.searchParams.get('text') || '' }));
        return reply(res, 200, { ok: true });
      }
      if (req.method === 'GET' && u.pathname === '/event') {
        onEvent(clean(Object.fromEntries(u.searchParams)));
        return reply(res, 200, { ok: true });
      }
      if (req.method === 'POST' && u.pathname === '/event') {
        let body = '';
        req.on('data', (c) => { body += c; if (body.length > 100000) req.destroy(); });
        req.on('end', () => {
          try { onEvent(clean(JSON.parse(body || '{}'))); reply(res, 200, { ok: true }); } catch { reply(res, 400, { error: 'bad json' }); }
        });
        return undefined;
      }
      return reply(res, 404, { error: 'not found' });
    });
    server.on('error', (e) => { status = { running: false, port, error: e.message }; console.warn('[hooks]', e.message); });
    const listeningServer = server;
    server.listen(port, '127.0.0.1', () => {
      if (server === listeningServer) status = { running: true, port: listeningServer.address().port, error: null };
    });
  }

  function stop() {
    if (server) { try { server.close(); } catch { /* ignore */ } server = null; }
    status = { running: false, port: null, error: null };
  }

  return { start, stop, status: () => status };
}

module.exports = { createHookServer };
