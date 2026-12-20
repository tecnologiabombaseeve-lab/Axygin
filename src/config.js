import 'dotenv/config';

export const CONFIG = {
  port: Number(process.env.PORT || 3000),

  nvidia: {
    baseUrl: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1',
    apiKey: process.env.NVIDIA_API_KEY || '',
    models: {
      brain: process.env.AXYGIN_MODEL_BRAIN || 'deepseek-ai/deepseek-r1',
      hands: process.env.AXYGIN_MODEL_HANDS || 'nvidia/llama-3.1-nemotron-70b-instruct',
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
    // Poly Haven e ambientCG são CC0 e não exigem chave
    enablePolyHaven: true,
    enableAmbientCG: true,
    enablePolyPizza: Boolean(process.env.POLY_PIZZA_API_KEY),
    maxModelsPerRequest: 3,
    maxTexturesPerRequest: 4,
  },
};

export const ENGINES = {
  brain: CONFIG.nvidia.models.brain,
  hands: CONFIG.nvidia.models.hands,
};

export const ENGINE_NAME = 'Axygin';
