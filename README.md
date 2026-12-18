# ⚔ Zoro Companion

**Roronoa Zoro lives on your Windows desktop.** He stands on top of whatever window you're using and follows it when you switch apps. He watches your screen in real time (only if you allow it), spots errors, tells you off for doom-scrolling, reminds you to take breaks, and chats with you about what you're doing.

![Zoro in action](docs/in-action.png)

---

## 🚀 Quick start (Windows 10 / 11)

1. Install **Node.js LTS** from https://nodejs.org (one time).
2. Unzip this folder anywhere and double-click **`start.bat`**.
   - The first run installs Electron (1–3 min).
3. The **Setup** window opens. Pick your Zoro and choose an AI brain:

| Option | Cost | Privacy | What to do |
|---|---|---|---|
| **Offline (no model)** | Free | No AI service or model | Choose **Offline: no model**; local commands, animation and reminders work without AI chat or screen analysis |
| **Ollama** | Free | 100% local, nothing leaves your PC | Install [Ollama](https://ollama.com/download/windows), open it, then click **Download qwen3-vl:4b** in Setup (3.3 GB) |
| **Google Gemini** | Free tier | Screenshots go to Google | Get a key at https://aistudio.google.com/apikey and paste it |
| **OpenAI-compatible** | Varies | Goes to that provider | OpenAI, Groq, OpenRouter, LM Studio (local), and others |

4. Decide whether Zoro may **watch your active window**. It is OFF until you turn it on.
5. Click **Start Zoro**. He lives in the **system tray** (bottom-right, next to the clock).

> Want a real `.exe` instead? Double-click **`build-exe.bat`**. It creates an installer and a portable exe in `dist/`.

---

## 🎥 Add Zoro to OBS (offline)

1. In OBS, add a **Browser** source and check **Local file**.
2. Browse to `obs/overlay.html` in this project folder. For an installed build, use `resources/obs/overlay.html` inside the installation folder. Keep the accompanying `resources/pets/chibi-zoro` folder in place.
3. Set the source size to **192 × 208**, then resize and position it in your scene. The background is transparent.

This is a standalone animated Chibi Zoro overlay: it works without the desktop app, internet, API keys or a model. It does **not** yet mirror the desktop pet, its chat, actions or pet selection. The project files must remain on the streaming PC. For a portable build, use the project copy of the overlay rather than a temporary extracted app folder.

To capture the actual desktop pet instead, turn off **General → Hide Zoro from screenshots and screen recordings**, and add a Display Capture source in OBS. This exposes the pet to other capture tools too; turn the setting back on for privacy. Fullscreen hiding can also be disabled in General. Display Capture includes your screen, so check it for private content before streaming.

## 🔴 The off switch (always available)

| What | How |
|---|---|
| Turn screen watching on / pause | **Ctrl + Alt + W** · tray icon menu · right-click Zoro |
| Show / hide Zoro | **Ctrl + Alt + Z** · click the tray icon |
| Pause for a while | Right-click Zoro → *Pause 15 min / 1 hour*, or type `pause 30m` in chat |
| Quit completely | Tray → *Quit* |

When watching is on, Zoro shows a 👁 badge and the tray icon gets a green dot.
Private windows (Incognito/InPrivate, password managers, banking, UPI apps, WhatsApp) are **never captured**. Edit that list in *Screen watching → Never look at*.

---

## 🧠 What happens in real time (nothing scripted)

```
Active window (Win32 API, ~7×/sec) ──► Zoro walks/jumps onto that window, counts time per app/category
          │
          └─ every 20 s, only if the screen CHANGED (perceptual hash):
               capture ONLY that window (in memory) ──► vision model ──► JSON:
               {activity, category, error_detected, error_summary, mood, should_speak, zoro_line}
                                                          │
             Zoro reacts: speech bubble + animation + optional voice. Errors get a "🗡️ Help me fix it" button
```

- **Error spotting (requires a vision model):** red stack traces, failed builds, 404 pages, exceptions. Zoro explains the fix; *Help me fix it* sends that screenshot to chat for step-by-step help.
- **Smart categories:** coding, studying, work, entertainment, social, gaming, shopping. Unknown apps are classified by the AI once and remembered (editable JSON).
- **Nudges:** 40 min of YouTube/Instagram, no break for an hour, still up at 1 AM. Every threshold can be changed.
- **Away/back:** he naps when you leave and greets you when you return.
- **Daily recap:** *Stats & privacy → Ask Zoro for a daily recap*, or type `summary` in chat.
- **Chat** (AI replies require a model; click Zoro or press Ctrl+Alt+Space). He knows your current app and recent activity. Local commands work even offline: `pause 30m`, `resume`, `watch off`, `hide for 10m`, `remind me in 20 min to drink water`, `switch pet king`, `attack`, `summary`, `help`.
- **Cooldowns:** he never talks while you're typing, and talks at most every 1 / 3 / 10 minutes (Chatty / Normal / Quiet).

---

## 🗡️ Pets

Three Zoro packs are built in: **Chibi Zoro**, **Zoro**, and **King of Hell Zoro**. King of Hell cycles Oni Giri → Black Rope Dragon Twister → Purgatory Oni Giri → … when you double-click him, and gets a random haki aura.

Get more in *Settings → Pets → Get more from Petdex*. [Petdex](https://github.com/crafter-station/petdex) is an open-source gallery of Codex-format pets with one-click install. You can also *Import* any folder containing `pet.json` and a spritesheet. Pets installed with `npx petdex install` are picked up automatically.

Mouse controls: **click** = chat · **double-click** = special attack · **drag** = throw him (gravity!) · **right-click** = menu.

---

## 🔊 Voice (optional)

- **Windows voices:** instant, no download.
- **Kokoro:** a local AI voice ([Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), Apache-2.0). It downloads about 90 MB once from Hugging Face and runs on the CPU in a background thread. `am_fenrir` makes a good gruff Zoro.

---

## 🔌 Coding-agent hooks

Zoro can react when **Codex, Claude Code, Gemini CLI**, or any script finishes or needs you:

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:4545/event -ContentType 'application/json' -Body '{"state":"done","message":"Build passed","source":"script"}'
```
States: `working` · `thinking` · `waiting` · `done` · `error` · `idle`.

The hook server listens only on localhost and rejects browser-origin requests. It has no authentication: other local programs can still send events to it.
- **Codex:** in `~/.codex/config.toml`, add `notify = ["node", "C:\\path\\to\\zoro-companion\\hooks\\codex-notify.js"]`
- **Claude Code:** see `hooks/claude-settings-example.json`.

---

## 🔒 Privacy

- After the app is installed, **Offline (no model)** mode needs no model download, API key or internet for its core features (initial installation and optional downloads still need internet). Screen analysis is disabled and no screenshot is captured for it. AI chat and vision features are unavailable; local commands and preset reminders still work.
- Screenshots are **never written to disk**. They exist in memory for a few seconds (kept up to 3 minutes only for *Help me fix it*).
- Only the **active window** is captured, not your whole screen, and only when it changed. If the matching display cannot be identified, capture is skipped rather than using another display.
- **Saved locally:** settings, API keys (encrypted with Windows DPAPI via Electron safeStorage), time per app/category, short text notes ("editing index.js"), and learned categories.
- *Stats & privacy → Delete all activity data* wipes it.
- The data folder is `%APPDATA%\Zoro Companion`.

---

## ⚙️ Everything is configurable

Nothing is hardcoded. Every option is in Settings:
- Where he stands (on the window / taskbar / where you drop him) and which side.
- Size, wandering, gravity, cursor dodging, hide-in-fullscreen, hide-from-screen-recording.
- Watching interval, change sensitivity, screenshot size, blocklist, categories (JSON).
- Personality prompt, language (English / Hinglish / Hindi / Kannada…), talkativeness, nudge timings.
- AI provider, models, temperature; voice engine and speed; hotkeys; hook port.

---

## 🛠 For developers

```
src/main/        Electron main process
  index.js       wires everything · ui.js windows · tray.js · hotkeys.js
  tracker.js     + tracker-win.cs: hidden PowerShell + Win32 C# (no native npm modules)
  mover.js       perching, walking/jumping between windows, drag + gravity, cursor dodge
  brain.js       watch loop, dHash change detection, cooldowns, nudges, recap
  capture.js     crop of the active window (desktopCapturer) · phash.js
  classifier.js  rules + AI fallback, cached · prompts.js persona + strict-JSON prompts
  ai/            ollama.js · gemini.js · openai.js (streaming, vision)
  chat.js · tts.js (+ workers/tts-worker.mjs) · petLoader.js · petdex.js · hookServer.js
src/renderer/    pet (sprite engine, alpha hit-testing), bubble (speech/chat/voice), settings
config/          categories.json, fallback-lines.json (used only when the AI is offline)
tests/           npm test · tools/mock-ai.js (fake OpenAI-compatible server for offline E2E)
```

- `npm test` runs the unit tests (settings, dHash, classifier, JSON parsing, tracker script, sprite tables, and privacy regressions).
- **Self-test:** set `ZORO_SMOKE=<folder>` (and optionally `ZORO_SMOKE_AI=http://127.0.0.1:5599/v1` with `node tests/tools/mock-ai.js`). It screenshots every window and runs the whole capture → AI → reaction loop.

**Credits:** pet sprites from [Petdex](https://petdex.dev) community submissions (*Chibi Zoro*, *Zoro*, *Roronoa Zoro: King of Hell*). Zoro and One Piece © Eiichiro Oda / Shueisha / Toei Animation. This is a non-commercial fan project.
