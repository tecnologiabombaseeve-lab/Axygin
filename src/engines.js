import { CONFIG } from './config.js';

export async function callEngine(model, messages, { temperature = 0.3, maxTokens = 32000 } = {}) {
  if (!CONFIG.nvidia.apiKey) throw new Error('NVIDIA_API_KEY ausente');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.nvidia.timeoutMs);

  try {
    const res = await fetch(`${CONFIG.nvidia.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${CONFIG.nvidia.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`LLM ${model}: HTTP ${res.status} ${txt.slice(0, 300)}`);
    }

    const data = await res.json();
    return data?.choices?.[0]?.message?.content || '';
  } finally {
    clearTimeout(timeout);
  }
}
