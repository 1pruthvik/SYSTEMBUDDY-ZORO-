// System tray icon + menu. The icon changes when screen watching is active.
const { Tray, Menu, nativeImage } = require('electron');

function createTray({ icons, getState, actions }) {
  const img = (p) => { const i = nativeImage.createFromPath(p); return i.isEmpty() ? nativeImage.createEmpty() : i; };
  const tray = new Tray(img(icons.normal));

  function refresh() {
    const st = getState();
    const watchingLabel = !st.watching ? 'OFF' : st.paused ? 'PAUSED' : 'ON';
    tray.setImage(img(st.watching && !st.paused ? icons.watching : icons.normal));
    tray.setToolTip(`Zoro Companion | Screen watching: ${watchingLabel}${st.aiDown ? ' | AI offline' : ''}`);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: st.visible ? 'Hide Zoro' : 'Show Zoro', click: actions.toggleVisible },
      { type: 'separator' },
      { label: `👁  Screen watching: ${watchingLabel}`, enabled: false },
      { label: st.watching ? 'Turn watching OFF' : 'Turn watching ON', click: actions.toggleWatching },
      { label: 'Pause watching 15 min', enabled: st.watching, click: () => actions.pause(15 * 60000) },
      { label: 'Pause watching 1 hour', enabled: st.watching, click: () => actions.pause(60 * 60000) },
      { label: 'Resume watching', enabled: st.watching && st.paused, click: actions.resume },
      { type: 'separator' },
      { label: '💬  Chat with Zoro', click: actions.openChat },
      { label: '📊  Daily recap', click: actions.recap },
      { label: 'Switch pet', submenu: st.pets.map((p) => ({ label: p.name, type: 'radio', checked: p.id === st.petId, click: () => actions.usePet(p.id) })) },
      { type: 'separator' },
      { label: '⚙️  Settings…', click: actions.openSettings },
      { label: 'Quit', click: actions.quit },
    ]));
  }

  tray.on('click', actions.toggleVisible);
  refresh();
  return { tray, refresh };
}

module.exports = { createTray };
