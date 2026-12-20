// ============================================================
// AXYGIN — VOZ PROCESSADA (cadeia completa)
// Graves +8dB → Lowpass 3.6kHz → Soft-Clipping tanh →
// Ramo paralelo: Delay 220ms (fb .22 / vol .25) + Reverb 1.8s (vol .30)
// ============================================================

let _axyginCtx = null;
let _axyginReverbCache = { ctx: null, duracao: 0, decaimento: 0, buffer: null };
let _axyginCurvaCache = new Map();
let _axyginVoice = null;

function getAxyginAudioCtx() {
  if (!_axyginCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    _axyginCtx = new AC({ latencyHint: 'interactive' });
  }
  return _axyginCtx;
}

function criarCurvaSuave(intensidade = 18) {
  const key = Number(intensidade);
  if (_axyginCurvaCache.has(key)) return _axyginCurvaCache.get(key);

  const amostras = 4096;
  const curva = new Float32Array(amostras);
  const drive = 1 + Math.max(0, key) / 10;

  for (let i = 0; i < amostras; i++) {
    const x = (i * 2) / (amostras - 1) - 1;
    curva[i] = Math.tanh(x * drive);
  }

  _axyginCurvaCache.set(key, curva);
  return curva;
}

function criarImpulsoReverb(ctx, duracao = 1.8, decaimento = 2.5) {
  const c = _axyginReverbCache;
  if (c.ctx === ctx && c.duracao === duracao && c.decaimento === decaimento && c.buffer) {
    return c.buffer;
  }

  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * duracao));
  const impulse = ctx.createBuffer(2, length, rate);

  for (let canal = 0; canal < 2; canal++) {
    const dados = impulse.getChannelData(canal);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      dados[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decaimento);
    }
  }

  _axyginReverbCache = { ctx, duracao, decaimento, buffer: impulse };
  return impulse;
}

function decodeAudioCompat(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (buf) => { if (!settled) { settled = true; resolve(buf); } };
    const fail = (err) => { if (!settled) { settled = true; reject(err); } };
    try {
      const maybePromise = ctx.decodeAudioData(arrayBuffer, ok, fail);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(ok, fail);
      }
    } catch (err) {
      fail(err);
    }
  });
}

async function carregarAudioBuffer(ctx, audioInput) {
  if (audioInput instanceof AudioBuffer) return audioInput;
  if (audioInput instanceof ArrayBuffer) {
    return await decodeAudioCompat(ctx, audioInput.slice(0));
  }
  if (audioInput instanceof Blob) {
    const ab = await audioInput.arrayBuffer();
    return await decodeAudioCompat(ctx, ab);
  }
  if (typeof audioInput === 'string') {
    const res = await fetch(audioInput);
    if (!res.ok) throw new Error(`AUDIO: falha ao buscar (${res.status})`);
    const ab = await res.arrayBuffer();
    return await decodeAudioCompat(ctx, ab);
  }
  throw new Error('AUDIO: entrada inválida (use URL, Blob, ArrayBuffer ou AudioBuffer)');
}

export async function tocarVozAxygin(audioInput, opts = {}) {
  const {
    interrupt = true,
    volume = 0.9,
    intensidade = 18,
    onEnded = null,
  } = opts;

  if (interrupt && _axyginVoice?.cleanup) {
    try { _axyginVoice.cleanup(); } catch {}
    _axyginVoice = null;
  }

  const ctx = getAxyginAudioCtx();
  if (ctx.state === 'suspended') {
    try { await ctx.resume(); } catch {}
  }

  let audioBuffer;
  try {
    audioBuffer = await carregarAudioBuffer(ctx, audioInput);
  } catch (err) {
    console.error('Axygin voice load error:', err);
    if (typeof onEnded === 'function') onEnded(false, err);
    throw err;
  }

  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;

  const bassBoost = ctx.createBiquadFilter();
  bassBoost.type = 'lowshelf';
  bassBoost.frequency.value = 140;
  bassBoost.gain.value = 8;

  const antiRuido = ctx.createBiquadFilter();
  antiRuido.type = 'lowpass';
  antiRuido.frequency.value = 3600;

  const distorcao = ctx.createWaveShaper();
  distorcao.curve = criarCurvaSuave(intensidade);
  distorcao.oversample = '4x';

  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.22;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.22;
  const volumeEco = ctx.createGain();
  volumeEco.gain.value = 0.25;

  const reverb = ctx.createConvolver();
  reverb.normalize = true;
  reverb.buffer = criarImpulsoReverb(ctx, 1.8, 2.5);
  const volumeReverb = ctx.createGain();
  volumeReverb.gain.value = 0.30;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 6;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;

  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));

  source.connect(bassBoost);
  bassBoost.connect(antiRuido);
  antiRuido.connect(distorcao);
  distorcao.connect(limiter);

  distorcao.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(volumeEco);
  volumeEco.connect(limiter);

  distorcao.connect(reverb);
  reverb.connect(volumeReverb);
  volumeReverb.connect(limiter);

  limiter.connect(master);
  master.connect(ctx.destination);

  const nodes = [
    source, bassBoost, antiRuido, distorcao, delay, feedback,
    volumeEco, reverb, volumeReverb, limiter, master,
  ];

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try { source.stop(); } catch {}
    for (const n of nodes) {
      try { n.disconnect(); } catch {}
    }
    if (_axyginVoice && _axyginVoice.source === source) _axyginVoice = null;
  };

  let cleanupTimer = null;
  source.onended = () => {
    cleanupTimer = setTimeout(() => {
      cleanup();
      if (typeof onEnded === 'function') onEnded(true);
    }, 2200);
  };

  _axyginVoice = {
    source,
    cleanup: () => {
      if (cleanupTimer) { clearTimeout(cleanupTimer); cleanupTimer = null; }
      cleanup();
    },
  };

  source.start();
  return { source, stop: _axyginVoice.cleanup };
}
