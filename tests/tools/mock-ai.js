// Mock OpenAI-compatible server for offline end-to-end testing.
//   node tests/tools/mock-ai.js 5599   then set AI provider = OpenAI-compatible, base URL http://127.0.0.1:5599/v1
const http = require('http');
const port = Number(process.argv[2] || 5599);
let n = 0;
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    if (req.url.endsWith('/models')) { res.end(JSON.stringify({ data: [{ id: 'mock-vision' }] })); return; }
    const j = JSON.parse(body || '{}');
    const last = j.messages?.[j.messages.length - 1];
    const hasImage = Array.isArray(last?.content) && last.content.some((p) => p.type === 'image_url');
    const imgBytes = hasImage ? last.content.find((p) => p.type === 'image_url').image_url.url.length : 0;
    n++;
    console.log(`[mock] #${n} stream=${!!j.stream} json=${!!j.response_format} image=${hasImage} (${imgBytes} chars) model=${j.model}`);
    let text;
    if (hasImage && j.response_format) {
      text = JSON.stringify({
        activity: 'Editing index.js in VS Code', category: 'coding', details: 'A terminal shows a TypeError',
        error_detected: true, error_summary: "TypeError: Cannot read properties of undefined (reading 'map') at line 42",
        mood: 'concerned', should_speak: true,
        zoro_line: "Oi, line 42. Your array is undefined before you call map. Give it a default value, like data ?? [].",
      });
    } else if (j.response_format) text = '{"category":"work"}';
    else text = 'Hmph. You are coding, and that bug on line 42 is still there. Fix it before you take a nap.';
    if (j.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      for (const w of text.split(/(?<= )/)) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: text } }] }));
    }
  });
}).listen(port, '127.0.0.1', () => console.log(`[mock] listening on ${port}`));
