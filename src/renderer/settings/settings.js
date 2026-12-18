/* global zoro, ZoroSprite */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  let S = null;          // current public settings
  let info = {};
  let DEFAULT_PERSONA = '';

  // ── helpers ──
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const patchFor = (p, v) => p.split('.').reduceRight((acc, k) => ({ [k]: acc }), v);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtMin = (sec) => (sec >= 3600 ? `${(sec / 3600).toFixed(1)} h` : `${Math.round(sec / 60)} min`);

  const toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl);
  let toastT;
  function toast(msg, err) {
    toastEl.textContent = msg; toastEl.className = `toast show${err ? ' err' : ''}`;
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.className = 'toast'; }, 2400);
  }

  async function call(ch, arg) {
    const r = await zoro.invoke(ch, arg);
    if (r && r.error) throw new Error(r.error);
    return r;
  }

  async function save(patch, quiet) {
    try {
      S = await call('settings:save', patch);
      fill();
      if (!quiet) toast('Saved');
      return true;
    } catch (e) { toast(e.message, true); return false; }
  }

  // ── tabs ──
  function showTab(name) {
    if (!$(`#tab-${name}`)) name = 'general';
    $$('nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
    $$('main section').forEach((s) => s.classList.toggle('active', s.id === `tab-${name}`));
    location.hash = name;
    onTab[name]?.();
  }
  $$('nav a').forEach((a) => a.addEventListener('click', () => showTab(a.dataset.tab)));
  zoro.on('settings:tab', (t) => showTab(t));

  // ── automatic field binding (data-key="a.b.c") ──
  function fill() {
    for (const el of $$('[data-key]')) {
      const v = getPath(S, el.dataset.key);
      if (el.type === 'checkbox') el.checked = !!v;
      else if (document.activeElement !== el) el.value = v ?? '';
    }
    for (const o of $$('[data-out]')) o.textContent = getPath(S, o.dataset.out);
    $$('.prov').forEach((p) => { p.style.display = p.dataset.prov === S.ai.provider ? '' : 'none'; });
    $('#hasGemini').textContent = S.hasKey?.gemini ? '✓ key saved' : '';
    $('#hasOpenai').textContent = S.hasKey?.openai ? '✓ key saved' : '';
    if (document.activeElement !== $('#persona')) $('#persona').value = S.brain.persona;
    if (document.activeElement !== $('#blocklist')) $('#blocklist').value = S.blocklist.join('\n');
    $('#obHotkey').textContent = S.hotkeys.toggleWatching.replace('Control', 'Ctrl');
  }

  for (const el of $$('[data-key]')) {
    const evt = el.type === 'range' ? 'input' : 'change';
    el.addEventListener(evt, () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if ('num' in el.dataset) v = Number(v);
      const out = $(`[data-out="${el.dataset.key}"]`);
      if (out) out.textContent = v;
      clearTimeout(el._t);
      el._t = setTimeout(() => save(patchFor(el.dataset.key, v), el.type === 'range'), el.type === 'range' ? 250 : 0);
    });
  }
  $$('[data-link]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); zoro.invoke('shell:open', a.dataset.link); }));

  // ── status card ──
  function renderStatus(st) {
    st = st || info.status || {};
    const w = !st.watching ? '<span style="color:#e05a4f">OFF</span>' : st.paused ? '<span style="color:#f0c35a">PAUSED</span>' : '<b>ON</b>';
    $('#statusCard').innerHTML = `👁 Screen watching: ${w}<br>🤖 AI: ${st.aiDown ? '<span style="color:#e05a4f">offline</span>' : '<b>ok</b>'} (${esc(S?.ai.provider)})${st.away ? '<br>💤 you are away' : ''}`;
  }
  zoro.on('status', (st) => { info.status = st; renderStatus(st); });

  // ── pets ──
  const thumbCache = new Map();
  async function petThumb(url, json) {
    const c = document.createElement('canvas'); c.width = 192; c.height = 208;
    try {
      let img = thumbCache.get(url);
      if (!img) { img = await ZoroSprite.loadImage(url); thumbCache.set(url, img); }
      const ch = Number(json?.cellHeight) || 208; const cw = Math.round(img.naturalWidth / 8);
      c.getContext('2d').drawImage(img, 0, 0, cw, ch, 0, 0, 192, 208);
      // gentle idle animation in the preview
      let f = 0;
      const frames = Number(json?.animations?.idle?.frameCount) || 6;
      c._iv = setInterval(() => {
        if (!c.isConnected) { clearInterval(c._iv); return; }
        f = (f + 1) % frames;
        const g = c.getContext('2d'); g.clearRect(0, 0, 192, 208);
        g.drawImage(img, f * cw, 0, cw, ch, 0, 0, 192, 208);
      }, 160);
    } catch { /* broken image */ }
    return c;
  }

  async function renderPets(target, compact) {
    const r = await call('pets:list');
    target.innerHTML = '';
    for (const p of r.pets) {
      const d = document.createElement('div');
      d.className = `pet${p.id === r.current ? ' current' : ''}`;
      d.appendChild(await petThumb(p.sheetUrl, p.json));
      d.insertAdjacentHTML('beforeend', `<div class="nm">${esc(p.name)}</div><div class="src">${esc(p.source)}</div>`);
      const btns = document.createElement('div'); btns.className = 'btns';
      const use = document.createElement('button');
      use.textContent = p.id === r.current ? '✓ Using' : 'Use';
      use.disabled = p.id === r.current;
      use.onclick = async () => { await call('pets:use', p.id); S = await call('settings:get'); renderPets(target, compact); };
      btns.appendChild(use);
      if (p.removable && !compact) {
        const del = document.createElement('button'); del.textContent = '🗑';
        del.title = 'Delete';
        del.onclick = async () => { if (confirm(`Delete ${p.name}?`)) { await call('pets:delete', p.id); renderPets(target, compact); } };
        btns.appendChild(del);
      }
      d.appendChild(btns);
      target.appendChild(d);
    }
  }

  $('#petImport').onclick = async () => {
    try { const r = await call('pets:import'); if (r.ok) { toast('Pet imported'); renderPets($('#petList')); } } catch (e) { toast(e.message, true); }
  };
  $('#petFolder').onclick = () => call('pets:open-folder');

  $('#pdForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = $('#pdResults');
    box.innerHTML = '<span class="muted">Searching Petdex…</span>';
    try {
      const r = await call('petdex:search', $('#pdQ').value);
      box.innerHTML = r.results.length ? '' : '<span class="muted">No pets found.</span>';
      for (const p of r.results) {
        const d = document.createElement('div'); d.className = 'pet';
        d.innerHTML = `<div class="thumb-wrap"></div><div class="nm">${esc(p.name)}</div><div class="src">by ${esc(p.by || '?')} · ${esc(p.kind || '')}</div>`;
        const c = document.createElement('canvas'); c.width = 192; c.height = 208;
        const img = new Image(); img.crossOrigin = 'anonymous';
        img.onload = () => c.getContext('2d').drawImage(img, 0, 0, img.naturalWidth / 8, 208, 0, 0, 192, 208);
        img.src = p.spritesheetUrl;
        d.querySelector('.thumb-wrap').appendChild(c);
        const b = document.createElement('button'); b.textContent = '⬇ Install';
        b.onclick = async () => {
          b.disabled = true; b.textContent = 'Installing…';
          try {
            const res = await call('petdex:install', p.slug);
            b.textContent = 'Use now';
            b.disabled = false;
            b.onclick = async () => { await call('pets:use', res.id); toast(`Switched to ${p.name}`); renderPets($('#petList')); };
            renderPets($('#petList'));
          } catch (err) { b.textContent = '⬇ Install'; b.disabled = false; toast(err.message, true); }
        };
        d.appendChild(b);
        box.appendChild(d);
      }
      if (r.total > r.results.length) box.insertAdjacentHTML('beforeend', `<span class="muted">${r.total - r.results.length} more, refine your search.</span>`);
    } catch (err) { box.innerHTML = `<span class="muted">⚠ ${esc(err.message)}</span>`; }
  });

  // ── watching ──
  async function refreshLive() {
    info = await call('app:info');
    renderStatus();
    const a = info.active;
    const st = info.status || {};
    let html = `<b>Now:</b> ${a ? `${esc(a.procName)} | <i>${esc(a.title).slice(0, 120)}</i> → <b>${esc(a.category)}</b>` : (info.trackerSupported ? 'desktop' : 'active-window tracking needs Windows')}`;
    html += `<br><b>Screen watching:</b> ${!st.watching ? 'off' : st.paused ? 'paused' : st.blocked ? 'on, but this window is private (skipped)' : 'on'}`;
    if (info.lastAIError && st.aiDown) html += `<br><span style="color:#f0c35a">AI problem: ${esc(info.lastAIError)}</span>`;
    $('#liveBox').innerHTML = html;
  }
  $('#saveBlocklist').onclick = () => save({ blocklist: $('#blocklist').value.split('\n').map((s) => s.trim()).filter(Boolean) });
  $('#saveCats').onclick = async () => {
    try { const r = await call('categories:save', $('#catText').value); $('#catMsg').textContent = `✓ saved: ${r.names.join(', ')}`; toast('Categories saved'); } catch (e) { $('#catMsg').textContent = `⚠ ${e.message}`; toast('Invalid JSON', true); }
  };

  // ── brain ──
  $('#savePersona').onclick = () => save({ brain: { persona: $('#persona').value } });
  $('#resetPersona').onclick = () => { if (confirm('Reset persona to the default Zoro?')) save({ brain: { persona: DEFAULT_PERSONA } }); };
  $('#testSay').onclick = async () => { $('#testSay').disabled = true; try { await call('chat:test-say'); } finally { $('#testSay').disabled = false; } };

  // ── AI ──
  const RECOMMENDED = [
    { name: 'qwen3-vl:4b', size: '3.3 GB', note: 'Best balance, recommended (8 GB+ RAM)' },
    { name: 'qwen3-vl:8b', size: '6.1 GB', note: 'Smartest, needs a GPU or 16 GB RAM' },
    { name: 'qwen3-vl:2b', size: '1.9 GB', note: 'Low-end PCs' },
    { name: 'gemma3:4b', size: '3.3 GB', note: 'Google Gemma 3 vision' },
    { name: 'moondream', size: '1.7 GB', note: 'Tiny and fast, basic' },
  ];
  async function refreshOllama() {
    const box = $('#ollamaBox');
    box.className = 'box'; box.textContent = 'Checking Ollama…';
    try {
      const r = await zoro.invoke('ai:ollama-status'); // returns {running:false,error} when Ollama is off
      if (!r.running) {
        box.className = 'box bad';
        box.innerHTML = `Ollama is not running at ${esc(S.ai.ollama.baseUrl)}.<br>1) Install it from <a href="#" data-l="https://ollama.com/download/windows">ollama.com/download</a> 2) open it 3) click <b>Re-check</b>. <button id="ollRe">Re-check</button>`;
      } else {
        const has = r.models.includes(S.ai.ollama.visionModel) || r.models.includes(`${S.ai.ollama.visionModel}:latest`);
        box.className = `box ${has ? 'ok' : 'warn'}`;
        box.innerHTML = `✓ Ollama running. Installed models: ${r.models.length ? r.models.map(esc).join(', ') : 'none'}<br>${has ? `✓ Vision model <b>${esc(S.ai.ollama.visionModel)}</b> is ready.` : `⚠ <b>${esc(S.ai.ollama.visionModel)}</b> is not downloaded yet. Download it below.`} <button id="ollRe">Re-check</button>`;
        $('#ollamaModels').innerHTML = r.models.map((m) => `<option value="${esc(m)}">`).join('');
      }
      $('#ollRe').onclick = refreshOllama;
      $$('[data-l]', box).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); zoro.invoke('shell:open', a.dataset.l); }));
      return r;
    } catch (e) { box.className = 'box bad'; box.textContent = e.message; return { running: false }; }
  }
  function renderPullList() {
    $('#pullList').innerHTML = '';
    for (const m of RECOMMENDED) {
      const d = document.createElement('div'); d.className = 'pet';
      d.innerHTML = `<div class="nm">${m.name}</div><div class="src">${m.size} · ${m.note}</div>`;
      const b = document.createElement('button'); b.textContent = '⬇ Download & use';
      b.onclick = () => pull(m.name, true);
      d.appendChild(b);
      $('#pullList').appendChild(d);
    }
  }
  async function pull(name, use) {
    if (!name) return;
    $('#pullProg').textContent = `Starting download of ${name}…`;
    try {
      await call('ai:ollama-pull', name);
      $('#pullProg').textContent = `✓ ${name} downloaded.`;
      if (use) await save({ ai: { ollama: { visionModel: name } } });
      refreshOllama();
    } catch (e) { $('#pullProg').textContent = `⚠ ${e.message}`; }
  }
  zoro.on('ai:pull-progress', (p) => {
    const pct = p.total ? ` ${Math.round((p.completed || 0) / p.total * 100)}%` : '';
    $('#pullProg').textContent = `${p.model}: ${p.status}${pct}`;
    const ob = $('#obPullProg'); if (ob) ob.textContent = $('#pullProg').textContent;
  });
  $('#pullBtn').onclick = () => pull($('#pullName').value.trim(), false);

  async function saveKey(which, val) {
    await save({ secrets: { [which]: val } });
  }
  $('#saveGemini').onclick = () => { saveKey('gemini', $('#keyGemini').value); $('#keyGemini').value = ''; };
  $('#delGemini').onclick = () => saveKey('gemini', '__DELETE__');
  $('#saveOpenai').onclick = () => { saveKey('openai', $('#keyOpenai').value); $('#keyOpenai').value = ''; };
  $('#delOpenai').onclick = () => saveKey('openai', '__DELETE__');

  async function runTest(vision) {
    const out = $('#testOut');
    out.textContent = vision ? 'Taking a screenshot and asking the model… (first run of a local model can take a minute)' : 'Asking the model…';
    try {
      const r = await call('ai:test', { vision });
      out.textContent = r.ok ? `✓ ${r.ms} ms\n${r.text}` : `✗ ${r.error}`;
      return r;
    } catch (e) {
      const error = e.message || 'The connection test failed.';
      out.textContent = `✗ ${error}`;
      return { ok: false, error };
    }
  }
  $('#testChat').onclick = () => runTest(false);
  $('#testVision').onclick = () => runTest(true);
  $('#listModels').onclick = async () => {
    try { const r = await call('ai:models'); $('#testOut').textContent = r.models.join('\n') || '(none)'; } catch (e) { $('#testOut').textContent = `✗ ${e.message}`; }
  };

  // ── voice ──
  function loadSysVoices() {
    const vs = speechSynthesis.getVoices();
    const sel = $('#sysVoices');
    sel.innerHTML = '<option value="">Automatic</option>' + vs.map((v) => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    sel.value = S?.voice.systemVoice || '';
  }
  speechSynthesis.onvoiceschanged = loadSysVoices;
  $('#loadKokoro').onclick = async () => {
    $('#ttsProg').textContent = 'Loading Kokoro (downloads ~90 MB from Hugging Face the first time)…';
    try {
      const r = await call('tts:voices');
      $('#kokoroVoices').innerHTML = r.voices.map((v) => `<option value="${esc(v.id)}">${esc(v.id)} · ${esc(v.name)} (${esc(v.gender)}, ${esc(v.language)}, grade ${esc(v.overallGrade)})</option>`).join('');
      $('#kokoroVoices').value = S.voice.kokoroVoice;
      $('#ttsProg').textContent = '✓ Kokoro ready.';
    } catch (e) { $('#ttsProg').textContent = `⚠ ${e.message}. Install optional dependency: npm i kokoro-js`; }
  };
  zoro.on('tts:progress', (p) => {
    if (p.status === 'progress' && p.file) $('#ttsProg').textContent = `Downloading ${p.file}: ${Math.round(p.progress || 0)}%`;
  });
  $('#testVoice').onclick = async () => {
    try { const r = await call('tts:test'); if (r && r.ok === false) $('#ttsProg').textContent = `Kokoro failed, used Windows voice: ${r.error}`; } catch (e) { toast(e.message, true); }
  };

  // ── stats ──
  async function refreshStats() {
    const r = await call('stats:get');
    const cats = Object.entries(r.today.categories || {}).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...cats.map((c) => c[1]));
    $('#todayBars').innerHTML = cats.length ? cats.map(([c, s]) => `<div class="bar"><span class="lbl">${esc(c)}</span><span class="track"><span class="fill" style="width:${(s / max) * 100}%;display:block"></span></span><span class="val">${fmtMin(s)}</span></div>`).join('') : '<span class="muted">Nothing tracked yet today.</span>';
    const allCats = [...new Set(r.week.flatMap((d) => Object.keys(d.categories || {})))];
    $('#week').innerHTML = r.week.length ? `<table><tr><th>Day</th>${allCats.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${r.week.map((d) => `<tr><td>${esc(d.day)}</td>${allCats.map((c) => `<td>${d.categories?.[c] ? fmtMin(d.categories[c]) : ''}</td>`).join('')}</tr>`).join('')}</table>` : '<span class="muted">No data yet.</span>';
    $('#memory').innerHTML = r.memory.length ? r.memory.slice().reverse().map((m) => `<div><span class="t">${new Date(m.t).toLocaleTimeString()}</span>${esc(m.app || '')} · <b>${esc(m.category || '')}</b>: ${esc(m.activity || '')}${m.error ? ` <span style="color:#e05a4f">⚠ ${esc(m.error)}</span>` : ''}</div>`).join('') : '<span class="muted">Nothing yet. Turn on screen watching.</span>';
    $('#dataDir').textContent = `Data folder: ${info.userData || ''}`;
  }
  $('#refreshStats').onclick = refreshStats;
  $('#recap').onclick = async () => { $('#recap').disabled = true; try { await call('stats:recap'); } finally { $('#recap').disabled = false; } };
  $('#deleteData').onclick = async () => { if (confirm('Delete all tracked time, memory and learned categories?')) { await call('data:delete'); refreshStats(); toast('Deleted'); } };

  // ── hooks ──
  async function refreshHooks() {
    info = await call('app:info');
    for (const el of $$('[data-hk]')) {
      const h = info.hotkeys?.[el.dataset.hk];
      el.className = `hk ${h?.ok ? 'ok' : 'bad'}`;
      el.textContent = h ? (h.ok ? '✓ active' : `✗ ${h.error}`) : '';
    }
    const port = S.hookPort;
    const hs = info.hooks || {};
    $('#hookHelp').textContent = `Hook server: ${hs.running ? `running on 127.0.0.1:${hs.port}` : `not running ${hs.error || ''}`}

PowerShell:
  Invoke-RestMethod -Method Post -Uri http://127.0.0.1:${port}/event -ContentType 'application/json' -Body '{"state":"done","message":"Build finished","source":"script"}'

curl:
  curl -X POST http://127.0.0.1:${port}/event -H "Content-Type: application/json" -d "{\\"state\\":\\"waiting\\",\\"source\\":\\"codex\\"}"

States: working · thinking · waiting · done · error · idle

Codex (~/.codex/config.toml):
  notify = ["node", "<app folder>/hooks/codex-notify.js"]

Claude Code: see hooks/claude-settings-example.json (Stop / Notification hooks → hooks/pet-event.js)`;
  }
  zoro.on('hotkeys', () => refreshHooks());

  // ── onboarding ──
  function renderObProvider() {
    const v = $('input[name=obProv]:checked')?.value || S.ai.provider;
    const box = $('#obProvDetail');
    if (v === 'offline') {
      box.textContent = 'No downloads or API key. Local commands and reminders work; AI chat and screen analysis require a model.';
    } else if (v === 'ollama') {
      box.innerHTML = `<div id="obOll">Checking Ollama…</div><div class="row"><button id="obPull" class="primary">⬇ Download ${esc(S.ai.ollama.visionModel)} (3.3 GB)</button><button id="obTest">Test</button></div><div id="obPullProg" class="muted"></div>`;
      refreshOllama().then((r) => {
        const has = r.running && (r.models || []).some((m) => m === S.ai.ollama.visionModel || m === `${S.ai.ollama.visionModel}:latest`);
        $('#obOll').innerHTML = !r.running
          ? '⚠ Ollama is not running. <a href="#" id="obDl">Download Ollama for Windows</a>, install, open it, then press Test.'
          : has ? `✓ Ollama is running and <b>${esc(S.ai.ollama.visionModel)}</b> is ready.` : `✓ Ollama is running. Now download the vision model:`;
        const dl = $('#obDl'); if (dl) dl.onclick = (e) => { e.preventDefault(); zoro.invoke('shell:open', 'https://ollama.com/download/windows'); };
        $('#obPull').style.display = r.running && !has ? '' : 'none';
      });
      $('#obPull').onclick = () => pull(S.ai.ollama.visionModel, true).then(renderObProvider);
      $('#obTest').onclick = async () => { const r = await runTest(false); $('#obPullProg').textContent = r.ok ? `✓ ${r.text}` : `✗ ${r.error || 'failed'}`; renderObProvider(); };
    } else {
      const key = v === 'gemini' ? 'gemini' : 'openai';
      box.innerHTML = `${v === 'gemini' ? '<p>Get a free key: <a href="#" id="obKeyLink">aistudio.google.com/apikey</a></p>' : `<label>Base URL <input id="obBase" value="${esc(S.ai.openai.baseUrl)}" /></label><label>Model <input id="obModel" value="${esc(S.ai.openai.visionModel)}" /></label>`}
        <label>API key ${S.hasKey[key] ? '<span class="haskey">✓ saved</span>' : ''}<input type="password" id="obKey" placeholder="paste key…" /></label>
        <div class="row"><button class="primary" id="obSaveKey">Save &amp; test</button></div><div id="obKeyMsg" class="muted"></div>`;
      const l = $('#obKeyLink'); if (l) l.onclick = (e) => { e.preventDefault(); zoro.invoke('shell:open', 'https://aistudio.google.com/apikey'); };
      $('#obSaveKey').onclick = async () => {
        const patch = { ai: { provider: v }, secrets: { [key]: $('#obKey').value } };
        if (v === 'openai') patch.ai.openai = { baseUrl: $('#obBase').value, visionModel: $('#obModel').value };
        const saved = await save(patch, true);
        if (!saved) { $('#obKeyMsg').textContent = 'Could not save settings. Please try again.'; return; }
        $('#obKey').value = '';
        $('#obKeyMsg').textContent = 'Testing…';
        const r = await runTest(false);
        $('#obKeyMsg').textContent = r.ok ? `✓ Works: "${r.text}"` : `✗ ${r.error || 'The connection test failed.'}`;
      };
    }
  }
  $$('input[name=obProv]').forEach((r) => r.addEventListener('change', async () => { await save({ ai: { provider: r.value } }, true); renderObProvider(); }));
  $('#obWatch').addEventListener('change', (e) => save({ watching: { enabled: e.target.checked } }, true));
  $('#obVoice').addEventListener('change', (e) => save({ voice: { enabled: e.target.checked } }, true));
  $('#obFinish').onclick = async () => {
    await save({ onboarded: true }, true);
    $('#obMsg').textContent = '✓ All set. Zoro is on your screen. You can close this window (he lives in the tray).';
    toast('Zoro is ready ⚔');
  };

  const onTab = {
    welcome: () => {
      renderPets($('#obPets'), true);
      const r = $(`input[name=obProv][value=${S.ai.provider}]`); if (r) r.checked = true;
      $('#obWatch').checked = S.watching.enabled;
      $('#obVoice').checked = S.voice.enabled;
      renderObProvider();
    },
    general: () => { $('#trackerNote').textContent = info.trackerSupported ? '' : 'Note: following windows needs Windows 10/11. On this OS Zoro stays on the taskbar.'; },
    pets: () => renderPets($('#petList')),
    watching: async () => { refreshLive(); try { $('#catText').value = (await call('categories:get')).text; } catch (e) { $('#catMsg').textContent = e.message; } },
    ai: () => { renderPullList(); if (S.ai.provider === 'ollama') refreshOllama(); },
    voice: loadSysVoices,
    stats: refreshStats,
    hooks: refreshHooks,
  };
  setInterval(() => { if ($('#tab-watching').classList.contains('active')) refreshLive(); }, 3000);

  // ── boot ──
  (async () => {
    S = await call('settings:get');
    DEFAULT_PERSONA = S.defaultPersona || S.brain.persona;
    info = await call('app:info');
    $('#ver').textContent = `v${info.version}`;
    fill();
    renderStatus();
    showTab((location.hash || '').slice(1) || (S.onboarded ? 'general' : 'welcome'));
  })();
})();
