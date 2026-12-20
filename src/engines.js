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

// Streaming compatível com OpenAI/NVIDIA
export async function* callEngineStream(model, messages, { temperature = 0.4, maxTokens = 16000 } = {}) {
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
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`LLM stream ${model}: HTTP ${res.status} ${txt.slice(0, 300)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') return;

        try {
          const json = JSON.parse(payload);
          const delta = json?.choices?.[0]?.delta;
          if (!delta) continue;
          if (typeof delta.content === 'string' && delta.content) yield delta.content;
          else if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
            // Raciocínio pode ser exibido como contexto discreto
          }
        } catch {
          // ignora linhas inválidas
        }
      }
    }
  } finally {
    clearTimeout(timeout);
  }
}
