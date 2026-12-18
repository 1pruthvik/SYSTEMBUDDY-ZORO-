/* global zoro */
// Speech bubble + chat panel + voice playback.
(() => {
  const $ = (id) => document.getElementById(id);
  const root = $('root'); const say = $('say'); const sayText = $('sayText'); const sayActions = $('sayActions');
  const chat = $('chat'); const log = $('log'); const input = $('input');
  let hideTimer = null; let mode = 'none'; let typingEl = null;

  // keep the window exactly the size of the bubble
  const ro = new ResizeObserver(() => {
    const r = root.getBoundingClientRect();
    zoro.send('bubble:size', { w: r.width, h: r.height });
  });
  ro.observe(root);

  function hideAll() {
    clearTimeout(hideTimer);
    say.classList.remove('show'); chat.classList.remove('show');
    mode = 'none';
    zoro.send('bubble:hidden');
  }

  zoro.on('bubble:placement', ({ below }) => document.body.classList.toggle('below', below));

  // ── speech ──
  zoro.on('bubble:say', ({ text, tone, actions, sticky }) => {
    if (mode === 'chat') { addMsg('z', text, tone === 'bad' ? 'err' : ''); return; }
    mode = 'say';
    clearTimeout(hideTimer);
    say.className = `bubble show ${tone || ''}`;
    sayText.textContent = text;
    sayActions.innerHTML = '';
    for (const a of actions || []) {
      const b = document.createElement('button');
      b.className = 'act'; b.textContent = a.label;
      b.onclick = () => { zoro.send('bubble:action', { action: a.id }); };
      sayActions.appendChild(b);
    }
    if (!sticky) hideTimer = setTimeout(hideAll, Math.min(20000, 4500 + text.length * 70));
  });
  $('sayX').onclick = hideAll;
  say.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  say.addEventListener('mouseleave', () => { if (mode === 'say' && !sayActions.children.length) hideTimer = setTimeout(hideAll, 3500); });

  // ── chat ──
  function addMsg(cls, text, extra = '') {
    const d = document.createElement('div');
    d.className = `m ${cls} ${extra}`;
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }

  zoro.on('bubble:chat-open', ({ prefill }) => {
    clearTimeout(hideTimer);
    mode = 'chat';
    say.classList.remove('show');
    chat.classList.add('show');
    if (!log.children.length) addMsg('z', 'Oi. What do you need?');
    if (prefill) input.value = prefill;
    setTimeout(() => input.focus(), 50);
  });

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = input.value.trim();
    if (!t) return;
    input.value = '';
    zoro.send('bubble:chat-send', t);
  });

  zoro.on('bubble:stream-start', ({ user }) => {
    if (mode !== 'chat') { mode = 'chat'; say.classList.remove('show'); chat.classList.add('show'); }
    addMsg('u', user);
    typingEl = addMsg('z', '', 'typing');
  });
  zoro.on('bubble:token', ({ t }) => {
    if (!typingEl) return;
    typingEl.textContent += t;
    log.scrollTop = log.scrollHeight;
  });
  zoro.on('bubble:stream-end', ({ ok, text, error }) => {
    if (!typingEl) typingEl = addMsg('z', '');
    typingEl.classList.remove('typing');
    if (ok) typingEl.textContent = text || typingEl.textContent;
    else { typingEl.textContent = `⚠ ${error}`; typingEl.classList.add('err'); }
    typingEl = null;
    log.scrollTop = log.scrollHeight;
  });

  $('chatX').onclick = hideAll;
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideAll(); });

  // ── voice ──
  let audio = null;
  function stopVoice() {
    try { speechSynthesis.cancel(); } catch { /* ignore */ }
    if (audio) { audio.pause(); audio = null; }
  }
  zoro.on('tts:stop', stopVoice);
  zoro.on('tts:audio', ({ wav }) => {
    stopVoice();
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    audio.play().catch(() => {});
  });
  zoro.on('tts:system', ({ text, voice, rate }) => {
    stopVoice();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => x.name === voice)
      || voices.find((x) => /male|david|mark|guy|ravi|george/i.test(x.name) && /^en/i.test(x.lang))
      || voices.find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    u.rate = rate || 1; u.pitch = 0.8;
    speechSynthesis.speak(u);
  });
})();
