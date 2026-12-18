// All prompt building + robust parsing of model output.

const MOODS = ['neutral', 'happy', 'impressed', 'concerned', 'annoyed', 'sleepy', 'proud'];

function personaSystem(settings) {
  const lang = settings.brain.language;
  const langLine = /^english$/i.test(lang)
    ? 'Speak English.'
    : `Speak in ${lang} (if Hinglish: casual Hindi words written in English letters, mixed with English).`;
  return `${settings.brain.persona}\n${langLine}`;
}

const fmtMin = (sec) => `${Math.round(sec / 60)} min`;

function contextBlock(ctx) {
  const lines = [];
  const now = new Date();
  lines.push(`Local time: ${now.toLocaleString('en-IN', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}`);
  if (ctx.current) {
    lines.push(`Active app: ${ctx.current.procName || 'unknown'} | window title: "${ctx.current.title || ''}" | category: ${ctx.current.category}`);
    if (ctx.current.sinceSec) lines.push(`Time in this activity: ${fmtMin(ctx.current.sinceSec)}`);
  }
  if (ctx.recent?.length) {
    lines.push('Recent activity (oldest first):');
    for (const m of ctx.recent) {
      const t = new Date(m.t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      lines.push(`- ${t}: ${m.activity}${m.error ? ` (error: ${m.error})` : ''}`);
    }
  }
  if (ctx.today) {
    const cats = Object.entries(ctx.today.categories || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (cats.length) lines.push(`Today so far: ${cats.map(([c, s]) => `${c} ${fmtMin(s)}`).join(', ')}`);
  }
  return lines.join('\n');
}

function screenAnalysisPrompt(ctx, categories, talkativeness) {
  const speakRule = {
    quiet: 'Set should_speak=true ONLY for clear errors/problems or something truly remarkable.',
    normal: 'Set should_speak=true for errors, real problems, notable progress, or a genuinely useful tip. Otherwise false.',
    chatty: 'Set should_speak=true fairly often, whenever you have something fun, encouraging or useful to say.',
  }[talkativeness] || '';
  return `Look at this screenshot of the user's ACTIVE window and analyse what they are doing.
${contextBlock(ctx)}

Return ONLY a JSON object with exactly these keys:
{
  "activity": "what the user is doing, 4-12 words, specific (e.g. 'debugging a Python KeyError in VS Code')",
  "category": one of ${JSON.stringify(categories)},
  "details": "one sentence of useful detail about what is on screen",
  "error_detected": true/false (visible error, failing test, exception, red squiggles, crash dialog, failed build...),
  "error_summary": "short plain explanation of the error and the likely fix, or empty string",
  "mood": one of ${JSON.stringify(MOODS)} (how Zoro feels about it),
  "should_speak": true/false,
  "zoro_line": "what Zoro says out loud, in character, max 30 words, empty if should_speak is false"
}
${speakRule}
If there is an error, zoro_line must explain the concrete fix briefly. Do not repeat things already said in recent activity.
Do not read out passwords, private messages or personal data. Describe them generically.`;
}

function linePrompt(event, ctx) {
  return `${contextBlock(ctx)}

Situation: ${event}
Write the ONE line Zoro says right now (max 25 words, in character, no quotes, plain text).`;
}

function classifyPrompt(procName, title, categories) {
  return `Classify this computer activity into exactly one category from ${JSON.stringify(categories)}.
App process: "${procName}"
Window title: "${title}"
Reply with ONLY JSON: {"category": "<one of the list>"}`;
}

function recapPrompt(ctx, statsText) {
  return `${contextBlock(ctx)}

Full stats for today:
${statsText}

Give the user a daily recap as Zoro: 3-4 short sentences covering what they did, honest praise or teasing, and one concrete suggestion for tomorrow. Plain text.`;
}

// ── parsing ──
function parseJsonLoose(text) {
  if (!text) return null;
  let t = String(text).trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '').trim(); // reasoning models
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch { /* try extracting */ }
  // scan every balanced {...} block and return the first one that parses
  for (let s = t.indexOf('{'); s >= 0; s = t.indexOf('{', s + 1)) {
    let depth = 0; let inStr = false; let escp = false;
    for (let i = s; i < t.length; i++) {
      const ch = t[i];
      if (inStr) { if (escp) escp = false; else if (ch === '\\') escp = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try { return JSON.parse(t.slice(s, i + 1)); } catch { break; }
      }
    }
  }
  return null;
}

const asStr = (v, max = 300) => (v == null ? '' : String(v)).replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const asBool = (v) => v === true || (typeof v === 'string' && /^(true|yes|1)$/i.test(v.trim())) || v === 1;

function normalizeAnalysis(obj, categories) {
  if (!obj || typeof obj !== 'object') return null;
  const rawCat = String(obj.category || '').toLowerCase().trim();
  const category = categories.includes(rawCat) ? rawCat : 'other';
  const rawMood = String(obj.mood || '').toLowerCase().trim();
  const mood = MOODS.includes(rawMood) ? rawMood : 'neutral';
  const out = {
    activity: asStr(obj.activity, 160) || 'using the computer',
    category,
    details: asStr(obj.details, 300),
    error_detected: asBool(obj.error_detected),
    error_summary: asStr(obj.error_summary, 400),
    mood,
    should_speak: asBool(obj.should_speak),
    zoro_line: asStr(obj.zoro_line, 300).replace(/^["“]|["”]$/g, ''),
  };
  if (out.should_speak && !out.zoro_line) out.should_speak = false;
  return out;
}

function cleanLine(text, max = 400) {
  return String(text || '').replace(/```[\s\S]*?```/g, '').replace(/[*_#`>]/g, '').replace(/^["“]|["”]$/g, '').trim().slice(0, max);
}

module.exports = {
  MOODS, personaSystem, contextBlock, screenAnalysisPrompt, linePrompt, classifyPrompt, recapPrompt,
  parseJsonLoose, normalizeAnalysis, cleanLine,
};
