import { CONFIG, ENGINES, ENGINE_NAME } from './config.js';
import {
  LAYER_IDENTITY,
  LAYER_GAME_ARCHITECT,
  LAYER_GAME_CONSTRUCTOR,
  LAYER_SYNTHESIS,
} from './prompts.js';
import { callEngine } from './engines.js';
import { gerarTTS, gerarSFX } from './audio.js';
import { resolverAssets } from './assets.js';
import { getCachedGDD, setCachedGDD, getCachedAudio, setCachedAudio } from './cache.js';

const stripFences = (s = '') =>
  s.replace(/^```[a-z0-9_-]*\s*$/gim, '').replace(/^```$/gim, '').trim();

const LIXO_RE =
  /\/\/\s*(TODO|FIXME)|\/\*\s*(TODO|FIXME)|\{\s*\/\*\s*placeholder|\.\.\.\s*restante\b/i;

const MANIFEST_RE = /```json\s*\n([\s\S]*?)\n```/i;

function extrairManifesto(gdd) {
  const m = gdd.match(MANIFEST_RE);
  if (!m) return { audio: null, assets: null };
  try {
    const obj = JSON.parse(m[1].trim());
    return { audio: obj?.audio || null, assets: obj?.assets || null };
  } catch {
    return { audio: null, assets: null };
  }
}

async function gerarAudio(manifest) {
  if (!manifest || !CONFIG.audio.elevenlabsKey) return { tts: {}, sfx: {} };
  const jobs = [];

  if (manifest.tts) {
    const cached = getCachedAudio(`tts:${manifest.tts}`);
    if (cached) {
      jobs.push(Promise.resolve({ kind: 'tts', id: 'welcome', url: cached }));
    } else {
      jobs.push(
        gerarTTS(manifest.tts)
          .then(url => { setCachedAudio(`tts:${manifest.tts}`, url); return { kind: 'tts', id: 'welcome', url }; })
          .catch(() => null)
      );
    }
  }

  for (const s of (manifest.sfx || []).slice(0, 3)) {
    if (!s?.id || !s?.prompt) continue;
    const cached = getCachedAudio(`sfx:${s.prompt}`);
    if (cached) {
      jobs.push(Promise.resolve({ kind: 'sfx', id: s.id, url: cached }));
    } else {
      jobs.push(
        gerarSFX(s.prompt)
          .then(url => { setCachedAudio(`sfx:${s.prompt}`, url); return { kind: 'sfx', id: s.id, url }; })
          .catch(() => null)
      );
    }
  }

  const results = await Promise.allSettled(jobs);
  const tts = {}; const sfx = {};
  for (const r of results) {
    if (r.status !== 'fulfilled' || !r.value) continue;
    if (r.value.kind === 'tts') tts[r.value.id] = r.value.url;
    else sfx[r.value.id] = r.value.url;
  }
  return { tts, sfx };
}

function injetarRuntime(html, { audio, assets }) {
  const hasAudio = audio && (Object.keys(audio.tts || {}).length || Object.keys(audio.sfx || {}).length);
  const hasAssets = assets && ((assets.models || []).length || (assets.textures || []).length);
  if (!hasAudio && !hasAssets) return html;

  const payload = JSON.stringify({ audio: audio || { tts: {}, sfx: {} }, assets: assets || { models: [], textures: [] } });

  const bridge = `
<script>
window.__AXYGIN__ = ${payload};

window.AxyginAudio = (() => {
  let ctx = null; const buffers = {};
  const manifest = window.__AXYGIN__?.audio || { sfx: {}, tts: {} };
  async function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch {} }
    await Promise.all(Object.entries(manifest.sfx || {}).map(async ([id, url]) => {
      try {
        const res = await fetch(url); if (!res.ok) return;
        buffers[id] = await ctx.decodeAudioData(await res.arrayBuffer());
      } catch {}
    }));
  }
  function play(id, opts) {
    if (!ctx || !buffers[id]) return false;
    try {
      const src = ctx.createBufferSource(); src.buffer = buffers[id];
      if (opts?.volume != null) {
        const g = ctx.createGain(); g.gain.value = Math.max(0, Math.min(1, opts.volume));
        src.connect(g).connect(ctx.destination);
      } else src.connect(ctx.destination);
      src.start(); return true;
    } catch { return false; }
  }
  return { init, play, has: id => !!buffers[id] };
})();

window.AxyginAssets = {
  models: (window.__AXYGIN__?.assets?.models || []),
  textures: (window.__AXYGIN__?.assets?.textures || []),
  hasModels: () => (window.__AXYGIN__?.assets?.models || []).length > 0,
  hasTextures: () => (window.__AXYGIN__?.assets?.textures || []).length > 0,
};
</script>`;

  return html.includes('</body>')
    ? html.replace('</body>', `${bridge}\n</body>`)
    : html + bridge;
}

export async function gerarJogoAxygin(pedido, { onProgress } = {}) {
  const meta = { t0: Date.now(), synthesized: false, audio: 'none', assets: 'none', cachedGDD: false, engine: ENGINE_NAME };
  const emit = (stage, pct) => onProgress?.({ stage, pct });

  // 1. ARCHITECT (com cache)
  emit('architect', 10);
  let gdd = getCachedGDD(pedido);
  if (gdd) {
    meta.cachedGDD = true;
  } else {
    const rawGdd = await callEngine(ENGINES.brain, [
      { role: 'system', content: `${LAYER_IDENTITY}\n\n${LAYER_GAME_ARCHITECT}` },
      { role: 'user', content: pedido },
    ], { temperature: 0.4 });
    gdd = stripFences(rawGdd);
    if (!gdd) throw new Error('ARCHITECT: GDD vazio');
    setCachedGDD(pedido, gdd);
  }
  meta.gddMs = Date.now() - meta.t0;
  emit('architect', 30);

  const { audio: audioManifest, assets: assetsManifest } = extrairManifesto(gdd);

  // 2. CONSTRUCTOR + assets em paralelo
  emit('constructor', 40);
  const audioPromise = gerarAudio(audioManifest).catch(() => ({ tts: {}, sfx: {} }));
  const assetsPromise = resolverAssets(assetsManifest).catch(() => ({ models: [], textures: [] }));

  const tConst = Date.now();
  const rawCode = await callEngine(ENGINES.hands, [
    { role: 'system', content: `${LAYER_IDENTITY}\n\n${LAYER_GAME_CONSTRUCTOR}` },
    {
      role: 'user',
      content: `Pedido original:\n${pedido}\n\nGDD aprovado:\n${gdd}\n\nImplemente exatamente este GDD seguindo as regras canônicas. Entregue apenas o HTML completo.`,
    },
  ], { temperature: 0.3 });
  if (!rawCode?.trim()) throw new Error('CONSTRUCTOR: código vazio');
  meta.codeMs = Date.now() - tConst;
  emit('constructor', 75);

  // 3. Limpeza mecânica
  let final = stripFences(rawCode).replace(/^\s*\/\/\s*(TODO|FIXME).*$/gim, '').trim();
  if (!final) throw new Error('CONSTRUCTOR: código vazio após limpeza');

  // 4. Synthesis só se necessário
  const lixoMatch = final.match(LIXO_RE);
  if (lixoMatch) {
    meta.synthesized = true;
    emit('synthesis', 80);
    const synthOut = await callEngine(ENGINES.hands, [
      {
        role: 'system',
        content: `${LAYER_IDENTITY}\n\n${LAYER_SYNTHESIS}\n\nREGRAS CANÔNICAS:\n${LAYER_GAME_CONSTRUCTOR}`,
      },
      {
        role: 'user',
        content: `GDD:\n${gdd}\n\nCÓDIGO:\n${final}\n\nTrecho detectado: ${lixoMatch[0]}\nDevolva o arquivo completo corrigido, sem markdown.`,
      },
    ], { temperature: 0.0 });
    const cleaned = stripFences(synthOut);
    if (cleaned) final = cleaned;
  }
  if (!final) throw new Error('PIPELINE: saída vazia');

  // 5. Aguarda audio + assets
  emit('assets', 85);
  const [audio, assets] = await Promise.all([audioPromise, assetsPromise]);

  const hasAudio = audio && (Object.keys(audio.tts || {}).length || Object.keys(audio.sfx || {}).length);
  const hasAssets = assets && ((assets.models || []).length || (assets.textures || []).length);
  if (hasAudio) meta.audio = 'injected';
  if (hasAssets) meta.assets = 'injected';

  final = injetarRuntime(final, { audio, assets });

  // 6. Auditoria básica de HTML
  emit('audit', 95);
  const audit = auditarHTML(final);
  meta.audit = audit;

  meta.totalMs = Date.now() - meta.t0;
  emit('done', 100);

  return { gdd, final, audio, assets, meta };
}

function auditarHTML(html) {
  const issues = [];
  if (!/<canvas/i.test(html)) issues.push('sem <canvas>');
  if (!/three/i.test(html)) issues.push('sem referência a Three.js');
  if (!/requestAnimationFrame/.test(html)) issues.push('sem loop de animação');
  if (!/InstancedMesh/.test(html)) issues.push('sem InstancedMesh');
  if (!/roughnessMap|normalMap/i.test(html)) issues.push('sem mapas PBR procedurais (risco de porcelana)');
  return { ok: issues.length === 0, issues };
}
