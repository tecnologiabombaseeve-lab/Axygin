import { CONFIG, ENGINES, ENGINE_NAME } from './config.js';
import {
  LAYER_IDENTITY,
  LAYER_GAME_ARCHITECT,
  LAYER_GAME_CONSTRUCTOR,
  LAYER_SYNTHESIS,
  LAYER_CHAT_AXYGIN,
} from './prompts.js';
import { callEngine, callEngineStream } from './engines.js';
import { gerarTTS, gerarSFX } from './audio.js';
import { resolverAssets } from './assets.js';
import { getCachedGDD, setCachedGDD, getCachedAudio, setCachedAudio } from './cache.js';

const stripFences = (s = '') =>
  s.replace(/^```[a-z0-9_-]*\s*$/gim, '').replace(/^```$/gim, '').trim();

const LIXO_RE =
  /\/\/\s*(TODO|FIXME)|\/\*\s*(TODO|FIXME)|\{\s*\/\*\s*placeholder|\.\.\.\s*restante\b/i;

const MANIFEST_RE = /```json\s*\n([\s\S]*?)\n```/i;

export function buildFileContext(files = []) {
  if (!Array.isArray(files) || !files.length) return '';
  const parts = [];

  for (const f of files.slice(0, 8)) {
    const name = f?.name || 'arquivo';
    const kind = f?.kind || 'text';

    if (kind === 'text' && typeof f.content === 'string') {
      const content = f.content.slice(0, 20000);
      parts.push(`### Arquivo anexado: ${name}\n\`\`\`\n${content}\n\`\`\``);
    } else if (kind === 'image' && f.dataUrl) {
      parts.push(`### Imagem anexada: ${name}\n[imagem recebida como referência visual]`);
    } else if (kind === 'audio' && f.dataUrl) {
      parts.push(`### Áudio anexado: ${name}\n[áudio recebido como referência sonora]`);
    }
  }

  return parts.length ? `\n\nANEXOS DO USUÁRIO:\n${parts.join('\n\n')}` : '';
}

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

  const payload = JSON.stringify({
    audio: audio || { tts: {}, sfx: {} },
    assets: assets || { models: [], textures: [] },
  });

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

function auditarHTML(html) {
  const issues = [];
  if (!/<canvas/i.test(html)) issues.push('sem <canvas>');
  if (!/three/i.test(html)) issues.push('sem referência a Three.js');
  if (!/requestAnimationFrame/.test(html)) issues.push('sem loop de animação');
  if (!/InstancedMesh/.test(html)) issues.push('sem InstancedMesh');
  if (!/roughnessMap|normalMap/i.test(html)) issues.push('sem mapas PBR procedurais');
  return { ok: issues.length === 0, issues };
}

// ============================================================
// CHAT COMPLETO (com arquivos e streaming)
// ============================================================
export async function* chatAxyginStream({ messages = [], model, files = [], temperature = 0.5 }) {
  const chosenModel = model || ENGINES.brain;
  const fileCtx = buildFileContext(files);

  const sys = {
    role: 'system',
    content: `${LAYER_IDENTITY}\n\n${LAYER_CHAT_AXYGIN}`,
  };

  const cleanHistory = messages
    .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
    .slice(-20)
    .map(m => ({ role: m.role, content: String(m.content || '') }));

  // Injeta arquivos na última mensagem do usuário
  if (fileCtx && cleanHistory.length) {
    const last = cleanHistory[cleanHistory.length - 1];
    if (last.role === 'user') last.content += fileCtx;
  }

  const payloadMessages = [sys, ...cleanHistory];

  try {
    for await (const delta of callEngineStream(chosenModel, payloadMessages, { temperature })) {
      yield delta;
    }
  } catch (err) {
    // Fallback: se streaming não suportado, busca completo
    const full = await callEngine(chosenModel, payloadMessages, { temperature });
    yield full;
  }
}

// ============================================================
// GERAÇÃO DE JOGO 3D OPEN-WORLD
// ============================================================
export async function gerarJogoAxygin(pedidoBase, { onProgress, files = [] } = {}) {
  const pedido = pedidoBase + buildFileContext(files);
  const meta = {
    t0: Date.now(),
    synthesized: false,
    audio: 'none',
    assets: 'none',
    cachedGDD: false,
    engine: ENGINE_NAME,
  };
  const emit = (stage, pct) => onProgress?.({ stage, pct });

  // 1. ARCHITECT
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

  // 2. CONSTRUCTOR + assets/audio em paralelo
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

  // 3. Limpeza
  let final = stripFences(rawCode).replace(/^\s*\/\/\s*(TODO|FIXME).*$/gim, '').trim();
  if (!final) throw new Error('CONSTRUCTOR: código vazio após limpeza');

  // 4. Synthesis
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

  // 5. Assets + áudio
  emit('assets', 85);
  const [audio, assets] = await Promise.all([audioPromise, assetsPromise]);

  const hasAudio = audio && (Object.keys(audio.tts || {}).length || Object.keys(audio.sfx || {}).length);
  const hasAssets = assets && ((assets.models || []).length || (assets.textures || []).length);
  if (hasAudio) meta.audio = 'injected';
  if (hasAssets) meta.assets = 'injected';

  final = injetarRuntime(final, { audio, assets });

  // 6. Auditoria
  emit('audit', 95);
  meta.audit = auditarHTML(final);
  meta.totalMs = Date.now() - meta.t0;
  emit('done', 100);

  return { gdd, final, audio, assets, meta };
}

export { gerarTTS };
