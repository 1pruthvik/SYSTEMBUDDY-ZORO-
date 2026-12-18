<p align="center">
  <img src="docs/zoro-banner.png" alt="Illustrated green-haired swordsman at a desktop" width="100%" />
</p>

<h1 align="center">⚔️ Zoro Companion</h1>
<p align="center"><strong>A little swordsman. A lot of desktop personality.</strong></p>
<p align="center">
  A Windows desktop pet that follows your windows, keeps you company,<br />
  and can join your stream — with or without an AI model.
</p>
<p align="center">
  <a href="#-quick-start-windows-10--11">Get started</a> ·
  <a href="#-add-zoro-to-obs-offline">OBS overlay</a> ·
  <a href="#-choose-your-mode">Choose your mode</a> ·
  <a href="#-privacy">Privacy</a> ·
  <a href="#-for-developers">Developers</a>
</p>
<p align="center">
  <img src="docs/chibi-idle.gif" width="150" alt="Animated Chibi Zoro from the bundled pet pack" />
</p>
<p align="center"><sub>Animated using the actual in-app Chibi Zoro spritesheet · Banner is illustrated artwork</sub></p>
<img width="1600" height="939" alt="WhatsApp Image 2026-12-18 at 22 09 22" src="https://github.com/user-attachments/assets/7b75906f-f755-4069-a3bc-49b86f3ff64c" />
<img width="1383" height="1023" alt="image" src="https://github.com/user-attachments/assets/bcfa1cbb-8a02-425c-8a47-41a8c290aa24" />


---

## ✨ Meet your companion

| 🗡️ Desktop sidekick | 🎬 Stream-ready | 📴 Your choice of brain |
|---|---|---|
| Zoro perches on your windows, wanders, naps, and reacts to your clicks. | Add a transparent animated Chibi Zoro to OBS as a Browser source. | Start without a model, or connect an AI provider for chat and screen analysis. |

**Also included:** configurable reminders, local chat commands, optional voice, three built-in pets, and hooks for coding agents. Screen watching is opt-in.

> **New here?** Start with **Offline: no model**. No API key or AI download is needed for the core companion after installation. AI chat and screen analysis require a model.

### A closer look

<table>
  <tr>
    <td><img src="docs/pets.png" alt="Pet settings showing the three built-in Zoro packs" /><br /><strong>Choose your Zoro</strong><br /><sub>Pick a pet and adjust its size and animation speed.</sub></td>
    <td><img src="docs/in-action.png" alt="Zoro with example speech bubbles and chat" /><br /><strong>On your desktop</strong><br /><sub>Speech bubbles, local commands, and optional AI chat.</sub></td>
  </tr>
</table>

<sub>These screenshots show an earlier interface; the current setup also offers Offline mode. The chat screenshot includes an example connection error.</sub>

---

## 🚀 Quick start (Windows 10 / 11)

1. Install **Node.js LTS** from https://nodejs.org (one time).
2. Unzip this folder anywhere and double-click **`start.bat`**.
   - The first run installs Electron (1–3 min).
3. The **Setup** window opens. Pick your Zoro and choose a mode. **Offline** is the default for new installations.
4. Choose whether to enable screen watching (off by default; requires a vision model).
5. Click **Start Zoro**. Find him in the **system tray** (bottom-right, next to the clock).

> Want a Windows installer or portable `.exe`? Double-click **`build-exe.bat`**. Output appears in `dist/`.

## 🧠 Choose your mode

| Option | Cost | Privacy | What to do |
|---|---|---|---|
| **Offline (no model)** | Free | No AI service or model | Choose **Offline: no model**; local commands, animation and reminders work without AI chat or screen analysis |
| **Ollama** | Free | 100% local, nothing leaves your PC | Install [Ollama](https://ollama.com/download/windows), open it, then click **Download qwen3-vl:4b** in Setup (3.3 GB) |
| **Google Gemini** | Free tier | Screenshots go to Google | Get a key at https://aistudio.google.com/apikey and paste it |
| **OpenAI-compatible** | Varies | Goes to that provider | OpenAI, Groq, OpenRouter, LM Studio (local), and others |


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
Windows matching the default blocklist (including common private browsing, password manager, banking and messaging terms) are skipped. Matching is based on app names and window titles, so it is not foolproof. Review and edit the list in *Screen watching → Never look at*.

---

## 🧠 How it works

```
Active window (Win32 API, ~7×/sec) ──► Zoro walks/jumps onto that window, counts time per app/category
          │
          └─ by default every 20 s, when the screen changes (or becomes stale):
               capture ONLY that window (in memory) ──► vision model ──► JSON:
               {activity, category, error_detected, error_summary, mood, should_speak, zoro_line}
                                                          │
             Zoro reacts: speech bubble + animation + optional voice. Errors get a "🗡️ Help me fix it" button
```

- **Error spotting (requires a vision model):** red stack traces, failed builds, 404 pages, exceptions. Zoro explains the fix; *Help me fix it* sends that screenshot to chat for step-by-step help.
- **Smart categories:** coding, studying, work, entertainment, social, gaming, shopping. Unknown apps can be classified by AI and remembered when a model is enabled (editable JSON).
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
- The active window region is cropped from a display capture, rather than sending the whole display to the model; it is analyzed when it changes or becomes stale. Other windows covering that region may also appear in the crop. If the matching display cannot be identified, capture is skipped rather than using another display.
- **Saved locally:** settings, API keys (encrypted with Windows DPAPI via Electron safeStorage), time per app/category, short text notes ("editing index.js"), and learned categories.
- *Stats & privacy → Delete all activity data* wipes it.
- The data folder is `%APPDATA%\Zoro Companion`.

---

## ⚙️ Everything is configurable

Tune the companion in Settings:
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

**Artwork:** the banner is AI-generated illustration; the animated preview uses the bundled pet sprites.

**Credits:** pet sprites from [Petdex](https://petdex.dev) community submissions (*Chibi Zoro*, *Zoro*, *Roronoa Zoro: King of Hell*). Zoro and One Piece © Eiichiro Oda / Shueisha / Toei Animation. This is a non-commercial fan project.
