// Live access to the Petdex community gallery (https://petdex.dev): search + install any pet.
const fs = require('fs');
const path = require('path');

const MANIFEST_URL = 'https://petdex.dev/api/manifest';
let cache = { at: 0, pets: [] };

async function fetchManifest(force = false) {
  if (!force && cache.pets.length && Date.now() - cache.at < 3600_000) return cache.pets;
  const res = await fetch(MANIFEST_URL, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Petdex manifest error ${res.status}`);
  const j = await res.json();
  const pets = Array.isArray(j) ? j : j.pets || [];
  cache = { at: Date.now(), pets };
  return pets;
}

async function search(query = '', limit = 48) {
  const pets = await fetchManifest();
  const q = query.trim().toLowerCase();
  const scored = pets
    .filter((p) => p && p.slug && p.spritesheetUrl)
    .map((p) => {
      const hay = `${p.slug} ${p.displayName || ''} ${p.kind || ''}`.toLowerCase();
      let score = 0;
      if (!q) score = 1;
      else if ((p.displayName || '').toLowerCase() === q || p.slug === q) score = 100;
      else if (hay.includes(q)) score = 50 - hay.indexOf(q) / 10;
      else if (q.split(/\s+/).every((w) => hay.includes(w))) score = 20;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ p }) => ({
      slug: p.slug,
      name: p.displayName || p.slug,
      kind: p.kind || '',
      by: p.submittedBy || '',
      spritesheetUrl: p.spritesheetUrl,
      petJsonUrl: p.petJsonUrl,
      page: `https://petdex.dev/pets/${p.slug}`,
    }));
  return { total: pets.length, results: scored };
}

const safeSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 80);

async function install(slug, userPetsDir) {
  const pets = await fetchManifest();
  const p = pets.find((x) => x.slug === slug);
  if (!p) throw new Error(`Pet "${slug}" not found on Petdex`);
  const dir = path.join(userPetsDir, safeSlug(slug));
  fs.mkdirSync(dir, { recursive: true });

  const sheetRes = await fetch(p.spritesheetUrl, { signal: AbortSignal.timeout(60000) });
  if (!sheetRes.ok) throw new Error(`Sprite download failed (${sheetRes.status})`);
  const buf = Buffer.from(await sheetRes.arrayBuffer());
  const ext = /\.png($|\?)/i.test(p.spritesheetUrl) ? 'png' : 'webp';
  const sheetName = `spritesheet.${ext}`;
  fs.writeFileSync(path.join(dir, sheetName), buf);

  let json = { id: safeSlug(slug), displayName: p.displayName || slug };
  if (p.petJsonUrl) {
    try {
      const jr = await fetch(p.petJsonUrl, { signal: AbortSignal.timeout(30000) });
      if (jr.ok) json = { ...json, ...(await jr.json()) };
    } catch { /* keep minimal json */ }
  }
  json.spritesheetPath = sheetName; // point at the file we actually saved
  fs.writeFileSync(path.join(dir, 'pet.json'), JSON.stringify(json, null, 2));
  return { dir, id: json.id };
}

module.exports = { search, install, fetchManifest };
