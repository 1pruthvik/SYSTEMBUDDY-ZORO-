// Real-time active-window tracker for Windows.
// Uses ONE long-running hidden PowerShell process that calls the Win32 API
// (GetForegroundWindow, DwmGetWindowAttribute...) about 7 times a second and prints a
// JSON line only when something changes. No native npm module needs compiling.
const { spawn } = require('child_process');
const readline = require('readline');
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');

// The C# lives in its own file so no JavaScript string escaping can corrupt it.
// (When packaged, it is read from inside app.asar, which Electron's fs supports.)
const CSHARP = fs.readFileSync(path.join(__dirname, 'tracker-win.cs'), 'utf8');

const PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
${CSHARP}
'@
$last = ''
while ($true) {
  try {
    $j = [ZW]::Snapshot()
    if ($j -ne $last) { [Console]::Out.WriteLine($j); [Console]::Out.Flush(); $last = $j }
  } catch {}
  Start-Sleep -Milliseconds 140
}
`;

// Windows shell surfaces that are not "real" app windows
const SHELL_CLASSES = new Set([
  'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'Progman', 'WorkerW', 'NotifyIconOverflowWindow',
  'TopLevelWindowForOverflowXamlIsland', 'XamlExplorerHostIslandWindow', 'ForegroundStaging',
  'MultitaskingViewFrame', 'Windows.UI.Core.CoreWindow', 'TaskListThumbnailWnd', '#32768',
]);
const DESKTOP_CLASSES = new Set(['Progman', 'WorkerW']);

class Tracker extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.stopped = false;
    this.restarts = 0;
    this.last = null;
  }

  get supported() { return process.platform === 'win32'; }

  start() {
    if (!this.supported) { this.emit('unsupported'); return; }
    this.stopped = false;
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    this.proc = spawn('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on('line', (line) => {
      line = line.trim();
      if (!line.startsWith('{')) return;
      try {
        const raw = JSON.parse(line);
        this.restarts = 0;
        this.last = raw;
        this.emit('raw', raw);
      } catch { /* partial line */ }
    });
    this.proc.stderr.on('data', (d) => { const s = String(d).trim(); if (s) console.warn('[tracker]', s.slice(0, 300)); });
    this.proc.on('exit', (code) => {
      this.proc = null;
      if (this.stopped) return;
      this.restarts += 1;
      const wait = Math.min(30000, 1000 * 2 ** Math.min(this.restarts, 5));
      console.warn(`[tracker] exited (${code}), restarting in ${wait}ms`);
      setTimeout(() => !this.stopped && this.start(), wait);
    });
    this.proc.on('error', (e) => { console.error('[tracker] spawn failed', e); this.emit('error', e); });
  }

  stop() {
    this.stopped = true;
    if (this.proc) { try { this.proc.kill(); } catch { /* ignore */ } }
  }
}

// Classify a raw snapshot: is it a real app window we should follow?
function describe(raw, { selfPids = new Set(), selfExe = '' } = {}) {
  if (!raw || raw.none) return { kind: 'none' };
  const procName = String(raw.proc || '').toLowerCase();
  const exe = String(raw.path || '').toLowerCase();
  if (selfPids.has(raw.pid) || (selfExe && exe === selfExe.toLowerCase())) return { kind: 'self' };
  if (DESKTOP_CLASSES.has(raw.cls)) return { kind: 'desktop' };
  if (SHELL_CLASSES.has(raw.cls)) return { kind: 'shell' };
  if (raw.min) return { kind: 'minimized' };
  if (!raw.title && procName !== 'explorer') return { kind: 'untitled' };
  if (raw.r - raw.l < 120 || raw.b - raw.t < 60) return { kind: 'tiny' };
  return { kind: 'app', procName };
}

module.exports = { Tracker, describe, SHELL_CLASSES, PS_SCRIPT };
