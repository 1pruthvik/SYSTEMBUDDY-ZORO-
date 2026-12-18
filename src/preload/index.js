// Safe bridge between the renderers and the main process (no Node access in pages).
const { contextBridge, ipcRenderer } = require('electron');

const SEND = new Set([
  'pet:metrics', 'pet:hit', 'pet:drag-start', 'pet:drag-end', 'pet:click', 'pet:context',
  'bubble:size', 'bubble:hidden', 'bubble:chat-send', 'bubble:action',
]);
const INVOKE = new Set([
  'settings:get', 'settings:save', 'app:info',
  'pets:list', 'pets:use', 'pets:import', 'pets:delete', 'pets:open-folder',
  'petdex:search', 'petdex:install',
  'ai:test', 'ai:models', 'ai:ollama-status', 'ai:ollama-pull',
  'stats:get', 'stats:recap', 'data:delete',
  'categories:get', 'categories:save',
  'tts:voices', 'tts:test', 'hooks:status', 'hotkeys:status', 'shell:open', 'chat:test-say',
]);
const ON = new Set([
  'pet:load', 'pet:move', 'pet:intent', 'pet:status',
  'bubble:say', 'bubble:chat-open', 'bubble:placement', 'bubble:stream-start', 'bubble:token', 'bubble:stream-end',
  'tts:audio', 'tts:system', 'tts:stop',
  'settings:tab', 'status', 'hotkeys', 'ai:pull-progress', 'tts:progress',
]);

contextBridge.exposeInMainWorld('zoro', {
  send(ch, data) { if (SEND.has(ch)) ipcRenderer.send(ch, data); },
  invoke(ch, data) { if (!INVOKE.has(ch)) return Promise.reject(new Error(`blocked channel ${ch}`)); return ipcRenderer.invoke(ch, data); },
  on(ch, fn) {
    if (!ON.has(ch)) return () => {};
    const h = (_e, d) => fn(d);
    ipcRenderer.on(ch, h);
    return () => ipcRenderer.removeListener(ch, h);
  },
});
