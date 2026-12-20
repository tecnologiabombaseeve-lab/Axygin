import { CONFIG } from './config.js';

export async function gerarTTS(texto) {
  if (!CONFIG.audio.elevenlabsKey) throw new Error('ELEVENLABS_API_KEY ausente');
  if (!texto?.trim()) throw new Error('TTS: texto vazio');

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${CONFIG.audio.ttsVoiceId}`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': CONFIG.audio.elevenlabsKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: texto.slice(0, 300),
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    }
  );

  if (!res.ok) throw new Error(`TTS: HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  return `data:audio/mpeg;base64,${buffer.toString('base64')}`;
}

export async function gerarSFX(prompt) {
  if (!CONFIG.audio.elevenlabsKey) throw new Error('ELEVENLABS_API_KEY ausente');
  if (!CONFIG.audio.sfxEnabled) throw new Error('SFX desabilitado');
  if (!prompt?.trim()) throw new Error('SFX: prompt vazio');

  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: {
      'xi-api-key': CONFIG.audio.elevenlabsKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: prompt.slice(0, 200),
      duration_seconds: 3,
      prompt_influence: 0.5,
    }),
  });

  if (!res.ok) throw new Error(`SFX: HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  return `data:audio/mpeg;base64,${buffer.toString('base64')}`;
}
