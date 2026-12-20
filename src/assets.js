import { CONFIG } from './config.js';

const cache = new Map();

async function fetchJSON(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function polyHavenModels(query) {
  const list = await fetchJSON('https://api.polyhaven.com/assets?t=models');
  const q = query.toLowerCase();
  const hits = Object.values(list).filter(
    a => a.name?.toLowerCase().includes(q) || (a.tags || []).some(t => t.toLowerCase().includes(q))
  ).slice(0, 2);

  const results = [];
  for (const hit of hits) {
    try {
      const files = await fetchJSON(`https://api.polyhaven.com/files/${hit.id}`);
      const glb = files?.gltf?.['1k']?.gltf?.url || files?.gltf?.['2k']?.gltf?.url;
      if (glb) results.push({ id: hit.id, name: hit.name, url: glb, source: 'polyhaven', license: 'CC0' });
    } catch {}
  }
  return results;
}

async function polyHavenTextures(query) {
  const list = await fetchJSON('https://api.polyhaven.com/assets?t=textures');
  const q = query.toLowerCase();
  const hits = Object.values(list).filter(
    a => a.name?.toLowerCase().includes(q) || (a.tags || []).some(t => t.toLowerCase().includes(q))
  ).slice(0, 2);

  const results = [];
  for (const hit of hits) {
    try {
      const files = await fetchJSON(`https://api.polyhaven.com/files/${hit.id}`);
      const diff = files?.Diffuse?.['1k']?.jpg?.url;
      const rough = files?.Rough?.['1k']?.jpg?.url;
      const nor = files?.nor_gl?.['1k']?.jpg?.url;
      if (diff || rough || nor) {
        results.push({
          id: hit.id, name: hit.name,
          diffuse: diff || null, roughness: rough || null, normal: nor || null,
          source: 'polyhaven', license: 'CC0',
        });
      }
    } catch {}
  }
  return results;
}

async function ambientCGModels(query) {
  const data = await fetchJSON(
    `https://ambientcg.com/api/v2/full_json?type=3DModel&q=${encodeURIComponent(query)}&limit=2`
  );
  const results = [];
  for (const a of (data?.foundAssets || []).slice(0, 2)) {
    const d = a.downloadFolders?.['1K-JPG']?.downloadLink;
    if (d) results.push({ id: a.assetId, name: a.displayName, url: d, source: 'ambientcg', license: 'CC0' });
  }
  return results;
}

async function ambientCGTextures(query) {
  const data = await fetchJSON(
    `https://ambientcg.com/api/v2/full_json?type=Material&q=${encodeURIComponent(query)}&limit=2&include=downloadData`
  );
  const results = [];
  for (const a of (data?.foundAssets || []).slice(0, 2)) {
    results.push({
      id: a.assetId, name: a.displayName,
      download: a.downloadFolders?.['1K-JPG']?.downloadLink || null,
      source: 'ambientcg', license: 'CC0',
    });
  }
  return results;
}

export async function resolverAssets(manifestAssets) {
  if (!manifestAssets) return { models: [], textures: [] };

  const key = JSON.stringify(manifestAssets);
  if (cache.has(key)) return cache.get(key);

  const models = [];
  const textures = [];

  for (const m of (manifestAssets.models || []).slice(0, CONFIG.assets.maxModelsPerRequest)) {
    const q = m.query || m.id || '';
    try {
      const found = CONFIG.assets.enablePolyHaven ? await polyHavenModels(q) : [];
      if (found.length) { models.push(...found); continue; }
      if (CONFIG.assets.enableAmbientCG) {
        const found2 = await ambientCGModels(q);
        models.push(...found2);
      }
    } catch {}
  }

  for (const t of (manifestAssets.textures || []).slice(0, CONFIG.assets.maxTexturesPerRequest)) {
    const q = t.query || t.id || '';
    try {
      const found = CONFIG.assets.enablePolyHaven ? await polyHavenTextures(q) : [];
      if (found.length) { textures.push(...found); continue; }
      if (CONFIG.assets.enableAmbientCG) {
        const found2 = await ambientCGTextures(q);
        textures.push(...found2);
      }
    } catch {}
  }

  const out = { models, textures };
  cache.set(key, out);
  return out;
}
