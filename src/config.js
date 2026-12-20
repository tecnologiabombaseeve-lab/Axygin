import 'dotenv/config';

export const CONFIG = {
  port: Number(process.env.PORT || 3000),

  nvidia: {
    baseUrl: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1',
    apiKey: process.env.NVIDIA_API_KEY || '',
    models: {
      brain: process.env.AXYGIN_MODEL_BRAIN || 'deepseek-ai/deepseek-v4-flash',
      hands: process.env.AXYGIN_MODEL_HANDS || 'nvidia/nemotron-3-ultra-550b-a55b',
    },
    timeoutMs: Number(process.env.AXYGIN_TIMEOUT_MS || 120000),
  },

  audio: {
    elevenlabsKey: process.env.ELEVENLABS_API_KEY || '',
    ttsVoiceId: process.env.ELEVENLABS_TTS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM',
    sfxEnabled: process.env.ELEVENLABS_SFX_ENABLED === 'true',
  },

  assets: {
    polyPizzaKey: process.env.POLY_PIZZA_API_KEY || '',
    sketchfabToken: process.env.SKETCHFAB_API_TOKEN || '',
    enablePolyHaven: true,
    enableAmbientCG: true,
    maxModelsPerRequest: 3,
    maxTexturesPerRequest: 4,
  },
};

export const ENGINES = {
  brain: CONFIG.nvidia.models.brain,
  hands: CONFIG.nvidia.models.hands,
};

export const ENGINE_NAME = 'Axygin';

// Catálogo exposto para a interface e para a própria IA
export const ENGINE_CATALOG = {
  name: 'Axygin',
  version: '2.1.0',
  mode: '3D Open-World',
  identity: 'Obsidian & Liquid Amber',

  brain: {
    role: 'Arquiteto lógico / GDD / matemática / física',
    provider: 'NVIDIA NIM — DeepSeek',
    configured: Boolean(CONFIG.nvidia.apiKey),
    current: CONFIG.nvidia.models.brain,
    models: [
      {
        id: 'deepseek-ai/deepseek-v4-flash',
        label: 'DeepSeek V4 Flash',
        context: '1M tokens',
        focus: 'Raciocínio rápido, agentes e arquitetura de jogo',
      },
      {
        id: 'deepseek-ai/deepseek-v4-pro',
        label: 'DeepSeek V4 Pro',
        context: '1M tokens',
        focus: 'Raciocínio complexo e matemática pesada',
      },
      {
        id: 'deepseek-ai/deepseek-r1',
        label: 'DeepSeek R1',
        focus: 'Cadeia de raciocínio aberta (fallback)',
      },
    ],
    capabilities: [
      'GDD técnico',
      'física e colisão',
      'geração procedural (Simplex noise)',
      'arquitetura de chunks',
      'matemática vetorial',
      'planejamento de mundo aberto',
    ],
  },

  hands: {
    role: 'Construtor criativo / código WebGL / game juice',
    provider: 'NVIDIA NIM — Nemotron',
    configured: Boolean(CONFIG.nvidia.apiKey),
    current: CONFIG.nvidia.models.hands,
    models: [
      {
        id: 'nvidia/nemotron-3-ultra-550b-a55b',
        label: 'Nemotron 3 Ultra 550B',
        focus: 'Máxima qualidade 3D, WebGL, PBR e direção de arte',
      },
      {
        id: 'nvidia/nemotron-3-super-120b-a12b',
        label: 'Nemotron 3 Super 120B',
        focus: 'Equilíbrio qualidade/velocidade',
      },
      {
        id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
        label: 'Nemotron 3 Nano Omni 30B',
        focus: 'Multimodal leve (texto + imagem)',
      },
    ],
    capabilities: [
      'Three.js via CDN ESM',
      'InstancedMesh obrigatório',
      'PBR anti-porcelana (roughnessMap + normalMap)',
      'iluminação assada (1 Directional + 1 Hemisphere + FogExp2)',
      'Object Pooling e chunks',
      'HUD responsivo + controles touch/teclado',
      'Web Audio API procedural',
      'Game Juice (partículas, screen shake, lerp)',
    ],
  },

  audio: {
    role: 'Voz da IA + efeitos sonoros',
    provider: 'ElevenLabs',
    configured: Boolean(CONFIG.audio.elevenlabsKey),
    ttsEnabled: Boolean(CONFIG.audio.elevenlabsKey),
    sfxEnabled: Boolean(CONFIG.audio.elevenlabsKey && CONFIG.audio.sfxEnabled),
    voiceChain: [
      'Lowshelf +8 dB @ 140 Hz (peso)',
      'Lowpass 3600 Hz (anti-chiado)',
      'WaveShaper tanh drive 18 (soft clipping 4x oversample)',
      'Delay paralelo 220 ms (feedback 0.22 / volume 0.25)',
      'Convolver reverb procedural 1.8 s (volume 0.30)',
      'DynamicsCompressor final (-6 dB)',
    ],
    capabilities: [
      'Text-to-Speech (voz da Axygin)',
      'Sound Effects API (SFX dos jogos)',
      'Filtro de voz processada no navegador',
      'Fallback procedural Web Audio se API falhar',
    ],
  },

  assets: {
    role: 'Modelos e texturas CC0 reais',
    sources: [
      { id: 'polyhaven', label: 'Poly Haven', license: 'CC0', requiresKey: false, enabled: CONFIG.assets.enablePolyHaven },
      { id: 'ambientcg', label: 'ambientCG', license: 'CC0', requiresKey: false, enabled: CONFIG.assets.enableAmbientCG },
      { id: 'polypizza', label: 'Poly Pizza', license: 'CC0/CC-BY', requiresKey: Boolean(CONFIG.assets.polyPizzaKey), enabled: Boolean(CONFIG.assets.polyPizzaKey) },
    ],
    capabilities: [
      'modelos GLB/GLTF leves',
      'texturas PBR (diffuse/roughness/normal)',
      'injeção via window.AxyginAssets',
      'fallback 100% procedural',
    ],
  },

  pipeline: {
    stages: [
      'ARCHITECT — DeepSeek gera GDD + manifesto',
      'CONSTRUCTOR — Nemotron gera HTML 3D único',
      'LIMPEZA — strip de fences/TODO',
      'SYNTHESIS — só se houver placeholder real',
      'ASSETS — Poly Haven/ambientCG em paralelo',
      'AUDIO — ElevenLabs em paralelo',
      'AUDIT — valida canvas/RAF/InstancedMesh/PBR',
    ],
    rules: [
      'Exclusivamente 3D de mundo aberto',
      'Zero 2D (pedido 2D é reformulado para 3D)',
      'Anti-porcelana obrigatório',
      'Sem rate-limit por IP',
      'Sandbox isolado sem allow-same-origin',
    ],
  },
};
