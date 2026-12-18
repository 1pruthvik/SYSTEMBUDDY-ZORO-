# ⚔ START HERE: Install and run Zoro Companion (step by step)

Time needed: about 10 minutes, plus the AI model download (3.3 GB, if you choose the local AI).
You need: Windows 10 or 11, an internet connection (first time only), and about 6 GB of free disk space.

---

## PART 1: Get the files ready (one time)

### Step 1: Download the zip
- Download **`zoro-companion.zip`** from the files panel in this chat.
- It usually lands in your **Downloads** folder.

### Step 2: Extract (unzip) it, don't run it from inside the zip
1. Open **File Explorer** → **Downloads**.
2. **Right-click** `zoro-companion.zip` → **Extract All…**
3. Change the location to something simple, e.g. `C:\Zoro` → click **Extract**.
4. You should now have the folder **`C:\Zoro\zoro-companion`** containing `start.bat`, `README.md`, `src`, and other files.

> ⚠ If you double-click `start.bat` *inside* the zip without extracting, it will NOT work.

### Step 3: Install Node.js (the engine the app runs on)
1. Go to **https://nodejs.org**
2. Click the big **LTS** download button (version 22 or newer) → you get a file like `node-v22.x.x-x64.msi`.
3. Double-click it → **Next → I accept → Next → Next → Next → Install** → (Yes to the permission prompt) → **Finish**.
   - You do NOT need to tick "Automatically install the necessary tools". Leave it unticked.
4. **Check it worked:** press **Windows key**, type `cmd`, press Enter, then type:
   ```
   node -v
   ```
   You should see something like `v22.12.0`. Close the black window.
   - If it says *'node' is not recognized*, **restart your PC** and try again.

---

## PART 2: First start

### Step 4: Double-click `start.bat`
1. Open `C:\Zoro\zoro-companion`.
2. Double-click **`start.bat`** (it may show as just `start` with a gear icon).
3. If a blue box appears saying **"Windows protected your PC"**, click **More info** → **Run anyway**.
   (It appears because the file isn't from a known publisher. It's just a small text script you can open in Notepad to check.)
4. A black window shows **"[1/2] First run: installing packages…"**, then **"[2/2] Downloading the Electron app engine…"**.
   **Wait 2–5 minutes** and don't close it.
   - Yellow `npm warn …` lines (e.g. *install-scripts blocked*, *vulnerabilities*) are **normal**. Ignore them.
5. When it says **"Starting Zoro…"**, it's done. You can close the black window.

✅ **Zoro appears at the bottom-right of your screen**, above the taskbar, and the **Setup** window opens.

> Can't see the tray icon? Click the small **^** arrow next to the clock. Zoro's green icon hides there.
> Tip: drag it out onto the taskbar so it's always visible.

---

## PART 3: The Setup window (5 steps inside the app)

### Setup 1: Pick your Zoro
Click **Use** under *Chibi Zoro*, *Zoro*, or *King of Hell Zoro*. He changes on screen immediately.

### Setup 2: Choose Zoro's brain (AI). Pick ONE option.

#### Option A: Ollama (FREE, private, runs on your PC). Recommended if you have 8 GB+ RAM
1. In Setup, click the **Download Ollama for Windows** link (or go to https://ollama.com/download/windows).
2. Run `OllamaSetup.exe` → **Install**. When it finishes, Ollama runs in the tray (a llama icon).
3. Go back to Zoro's Setup window and click **Test** (or **Re-check**).
   It should say **"✓ Ollama is running."**
4. Click **⬇ Download qwen3-vl:4b (3.3 GB)**. A progress line shows, e.g. `pulling … 45%`.
   Wait until it says **"✓ qwen3-vl:4b downloaded."** (5–20 minutes depending on your internet).
5. Click **Test** → you should see `✓ Ready, captain.` (the first answer can take up to a minute while the model loads).

> Weak / old PC (4–8 GB RAM)? Go to **AI model** in the left menu and download **qwen3-vl:2b** or **moondream** instead.

#### Option B: Google Gemini (FREE key, very smart, fast on any PC)
1. Click the **aistudio.google.com/apikey** link → sign in with Google.
2. Click **Create API key** → **Copy** the key (it starts with `AIza…`).
3. Paste it in the **API key** box → click **Save & test**.
4. You should see **"✓ Works: …"**.
   *(Note: with Gemini, screenshots of your active window are sent to Google.)*

#### Option C: OpenAI-compatible (OpenAI, Groq, OpenRouter, LM Studio…)
Enter the **Base URL**, a **model** that supports images (e.g. `gpt-4o-mini`) and your **API key** → **Save & test**.

### Setup 3: Screen watching
- Switch **"Let Zoro watch my active window"** ON if you want him to see errors and react to what you're doing.
- Leave it OFF if you only want him to track app names, chat and nudge you.
- You can change this any time with **Ctrl + Alt + W**.

### Setup 4: Voice
Switch ON if you want Zoro to speak out loud (uses Windows voices).

### Setup 5: Click **Start Zoro ⚔**
Done! Close the Setup window. Zoro keeps running in the tray.

---

## PART 4: Using Zoro

| Do this | What happens |
|---|---|
| **Click Zoro** | Chat box opens. Ask anything ("what am I doing?", "explain this error") |
| **Double-click Zoro** | Special sword attack 🗡️ |
| **Drag Zoro** and let go | You throw him; he falls onto a window or the taskbar |
| **Right-click Zoro** | Menu: watching on/off, pause, hide, switch pet, settings, quit |
| **Ctrl + Alt + W** | Screen watching ON / pause / resume |
| **Ctrl + Alt + Z** | Hide / show Zoro |
| **Ctrl + Alt + Space** | Open chat |
| Type `help` in chat | Shows all commands: `pause 30m`, `resume`, `hide for 10m`, `summary`, `remind me in 20 min to drink water`, `switch pet king`… |

**Quick test that everything works:**
1. Make sure screen watching is ON (a 👁 badge appears above Zoro).
2. Open a website or some code that shows an error (e.g. a 404 page).
3. Within about 20–40 seconds Zoro should comment on it, and a **🗡️ Help me fix it** button appears for errors.

**Settings:** right-click Zoro → **Settings…** (or tray icon → Settings). Every option is there.

---

## PART 5: Next time you want Zoro

- Just double-click **`start.bat`** again. It starts in a few seconds (no install this time).
- **Desktop shortcut:** right-click `start.bat` → **Show more options** → **Send to** → **Desktop (create shortcut)**.
- **Start automatically:** Settings → General → turn on **Start with Windows**.
- **Quit completely:** tray icon → **Quit**.

### Optional: make a real .exe installer
Double-click **`build-exe.bat`** → wait 3–5 minutes → open the new **`dist`** folder:
- `Zoro Companion Setup 1.0.0.exe`: a normal installer (Start-menu and desktop shortcuts)
- `ZoroCompanion-Portable-1.0.0.exe`: runs without installing

After that you don't need `start.bat` or Node.js to run it.

---

## PART 6: Problems? Quick fixes

| Problem | Fix |
|---|---|
| **"Windows cannot find node_modules\electron\dist\electron.exe"** | You have an older `start.bat`. Use the new zip, or open `cmd` in the folder and run `node node_modules\electron\install.js`, then `start.bat` |
| `'node' is not recognized` | Restart the PC after installing Node.js. Still failing → reinstall Node.js LTS |
| Black window says **Install failed** | Check your internet → delete the `node_modules` folder → run `start.bat` again. On office/college Wi-Fi, try a mobile hotspot |
| Black window closes instantly | Open `cmd`, type `cd C:\Zoro\zoro-companion` then `start.bat` to read the error |
| Zoro doesn't appear | Press **Ctrl + Alt + Z**. Check the tray (^ arrow). Make sure only one copy is running |
| Zoro stays on the taskbar, doesn't jump onto windows | Settings → General → *Where Zoro stands* = **On top of the window**. Maximized windows have no room above them, so he waits on the taskbar. Antivirus/company PCs may block PowerShell, which window tracking needs |
| **"Cannot connect. Is the AI server running?"** | Ollama isn't open → start **Ollama** from the Start menu, then click Re-check |
| "model not found" | AI model tab → download the model, or fix the model name |
| Very slow answers | Use **qwen3-vl:2b**, switch to **Gemini**, or raise *Look every* to 40–60 s |
| Hotkey shows **✗ already used** | Settings → Hotkeys & hooks → pick another, e.g. `Control+Alt+Shift+Z` |
| Kokoro voice fails | Voice → Engine = **Windows voices** |
| Zoro talks too much / too little | Settings → Personality → *How often Zoro talks* |
| Want to delete everything | Stats & privacy → **Delete all activity data**, then delete the folder and `%APPDATA%\Zoro Companion` |

---

### Manual way (for people comfortable with the command line)
```
cd C:\Zoro\zoro-companion
npm install
npm start
```
