// Discovers pet packs (Codex / Petdex format) in several folders and loads them tolerantly.
//   pet folder = pet.json + spritesheet.(webp|png)
const fs = require('fs');
const path = require('path');
const os = require('os');
const { pathToFileURL } = require('url');

function petDirs(builtInDir, userDir) {
  return [
    { dir: builtInDir, source: 'built-in', removable: false },
    { dir: userDir, source: 'installed', removable: true },
    { dir: path.join(os.homedir(), '.petdex', 'pets'), source: 'petdex', removable: false },
    { dir: path.join(os.homedir(), '.codex', 'pets'), source: 'codex', removable: false },
  ];
}

function findSprite(folder, declared) {
  if (declared) {
    const p = path.join(folder, declared);
    if (!path.relative(folder, p).startsWith('..') && fs.existsSync(p)) return p;
  }
  // tolerant fallback: any spritesheet.* or the first webp/png in the folder
  const files = fs.readdirSync(folder);
  const pref = files.find((f) => /^spritesheet\.(webp|png)$/i.test(f));
  if (pref) return path.join(folder, pref);
  const any = files.find((f) => /\.(webp|png)$/i.test(f) && !/preview|icon/i.test(f));
  return any ? path.join(folder, any) : null;
}

function loadPet(folder, meta = {}) {
  const jsonPath = path.join(folder, 'pet.json');
  if (!fs.existsSync(jsonPath)) return null;
  let json;
  try { json = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch { return null; }
  const sprite = findSprite(folder, json.spritesheetPath);
  if (!sprite) return null;
  const id = String(json.id || path.basename(folder));
  return {
    id,
    key: `${meta.source || 'local'}:${id}`,
    name: String(json.displayName || json.name || id),
    description: String(json.description || ''),
    dir: folder,
    source: meta.source || 'local',
    removable: !!meta.removable,
    spritePath: sprite,
    sheetUrl: pathToFileURL(sprite).href,
    json,
  };
}

function discoverPets(builtInDir, userDir) {
  const seen = new Set();
  const pets = [];
  for (const loc of petDirs(builtInDir, userDir)) {
    if (!loc.dir || !fs.existsSync(loc.dir)) continue;
    let entries = [];
    try { entries = fs.readdirSync(loc.dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const pet = loadPet(path.join(loc.dir, e.name), loc);
      if (!pet) continue;
      // same id in several places: first one wins (built-in < installed order keeps it predictable)
      if (seen.has(pet.id)) { pet.id = `${pet.id}@${loc.source}`; }
      seen.add(pet.id);
      pets.push(pet);
    }
  }
  return pets;
}

module.exports = { discoverPets, loadPet, findSprite, petDirs };
