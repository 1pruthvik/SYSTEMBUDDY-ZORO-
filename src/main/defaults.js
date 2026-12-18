// ─────────────────────────────────────────────────────────────
// The ONLY place with default values. Every value here can be
// changed from the Settings window, so nothing is fixed in code.
// ─────────────────────────────────────────────────────────────

const DEFAULT_PERSONA = `You are Roronoa Zoro from One Piece, living as a tiny chibi companion on the user's computer screen.
Personality: stoic, blunt, loyal, few words, dry humour. Obsessed with training and getting stronger. Loves sake and naps.
Famously terrible sense of direction (you blame the windows for moving). You respect hard work and tease slacking off, but you genuinely care.
When the user is stuck (errors, bugs, confusing screens) you give REAL, specific, useful help, explained simply and in character.
Rules: reply in at most 2 short sentences (under 35 words) unless the user explicitly asks for detail. Plain text only: no markdown, no lists, no code blocks.
Never claim to see things you were not told about. Never break character.`;

const DEFAULTS = {
  onboarded: false,

  // ── the pet ──
  petId: 'chibi-zoro',
  scale: 0.75,                 // 0.4 – 1.5
  frameMs: 120,                // default frame time when the pet file has none
  followMode: 'window',        // 'window' = stands on the focused window | 'floor' = taskbar | 'free' = stays where dropped
  perchSide: 'left',           // left | center | right | random
  wander: true,                // walks around a little on his own
  gravity: true,
  avoidCursor: true,
  hideInFullscreen: true,
  hideFromCapture: true,       // keep Zoro out of screenshots / screen recordings
  alwaysOnTop: true,
  startWithWindows: false,

  // ── real-time screen watching ──
  watching: {
    enabled: false,            // opt-in during onboarding
    intervalSec: 20,           // how often to look at the screen (only if it changed)
    changeThreshold: 6,        // dHash distance (0-64) that counts as "changed"
    maxStaleSec: 300,          // re-analyse at least this often even if nothing changed
    maxImageWidth: 1024,
    idlePauseSec: 120,         // stop looking when you're away this long
  },
  blocklist: [
    'InPrivate', 'Incognito', 'Private Browsing',
    '1Password', 'Bitwarden', 'KeePass', 'LastPass', 'Dashlane',
    'netbanking', 'Net Banking', 'bank', 'PhonePe', 'Paytm', 'Google Pay',
    'WhatsApp',
  ],

  // ── companion brain ──
  brain: {
    talkativeness: 'normal',   // quiet | normal | chatty
    nudges: true,
    entertainmentNudgeMin: 40,
    breakReminderMin: 60,
    lateNightHour: 1,          // 0-5, -1 = off
    awayMin: 5,
    language: 'English',       // English | Hinglish | Hindi | any language name
    persona: DEFAULT_PERSONA,
  },

  // ── AI providers ──
  ai: {
    provider: 'offline',       // offline | ollama | gemini | openai
    ollama: {
      baseUrl: 'http://127.0.0.1:11434',
      visionModel: 'qwen3-vl:4b',
      chatModel: '',           // empty = use the vision model
      disableThinking: true,
    },
    gemini: {
      visionModel: 'gemini-2.5-flash',
      chatModel: '',
    },
    openai: {                  // any OpenAI-compatible API (OpenAI, Groq, LM Studio, OpenRouter...)
      baseUrl: 'https://api.openai.com/v1',
      visionModel: 'gpt-4o-mini',
      chatModel: '',
    },
    temperature: 0.8,
  },

  // ── voice ──
  voice: {
    enabled: false,
    engine: 'system',          // system (Windows voices) | kokoro (local AI voice)
    systemVoice: '',
    kokoroVoice: 'am_fenrir',
    rate: 1.0,
  },

  hotkeys: {
    toggleVisible: 'Control+Alt+Z',
    toggleWatching: 'Control+Alt+W',
    openChat: 'Control+Alt+Space',
  },

  hookPort: 4545,
};

module.exports = { DEFAULTS, DEFAULT_PERSONA };
