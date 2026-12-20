import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, ENGINE_CATALOG, ENGINES } from './config.js';
import { gerarJogoAxygin, chatAxyginStream } from './pipeline.js';
import { gerarTTS } from './audio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Catálogo completo de motores/capacidades para a interface
app.get('/api/engines', (_req, res) => {
  res.json({
    ...ENGINE_CATALOG,
    configured: {
      nvidia: Boolean(CONFIG.nvidia.apiKey),
      elevenlabs: Boolean(CONFIG.audio.elevenlabsKey),
    },
  });
});

// ============================================================
// CHAT STREAM (SSE) — IA completa com arquivos e voz
// ============================================================
app.post('/api/chat-stream', async (req, res) => {
  const { messages = [], model, files = [], voice = false } = req.body || {};

  if (!Array.isArray(messages) || !messages.length) {
    return res.status(400).json({ error: 'MESSAGES_INVALIDAS' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  send({ type: 'status', status: 'thinking' });

  let fullText = '';
  try {
    for await (const delta of chatAxyginStream({ messages, model, files })) {
      fullText += delta;
      send({ type: 'delta', text: delta });
    }

    let audioUrl = null;
    if (voice && fullText && CONFIG.audio.elevenlabsKey) {
      try {
        const trecho = fullText.replace(/\s+/g, ' ').slice(0, 260);
        audioUrl = await gerarTTS(trecho);
      } catch (e) {
        console.warn('[AXYGIN] TTS chat falhou:', e.message);
      }
    }

    send({ type: 'done', message: fullText, audioUrl, model: model || ENGINES.brain });
  } catch (err) {
    console.error('[AXYGIN] chat error:', err);
    send({ type: 'error', message: err?.message || 'Erro no chat' });
  } finally {
    res.end();
  }
});

// ============================================================
// GERAÇÃO DE JOGO 3D STREAM (SSE)
// ============================================================
app.post('/api/gerar-jogo-stream', async (req, res) => {
  const pedido = (req.body?.pedido || '').toString().trim();
  const files = Array.isArray(req.body?.files) ? req.body.files : [];

  if (!pedido || pedido.length < 8) {
    return res.status(400).json({
      error: 'PEDIDO_INVALIDO',
      message: 'Descreva o jogo com pelo menos 8 caracteres.',
    });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const result = await gerarJogoAxygin(pedido, {
      files,
      onProgress: ({ stage, pct }) => send({ type: 'progress', stage, pct }),
    });
    send({ type: 'result', ...result });
  } catch (err) {
    console.error('[AXYGIN] pipeline error:', err);
    send({ type: 'error', message: err?.message || 'Erro na geração' });
  } finally {
    res.end();
  }
});

// Fallback síncrono
app.post('/api/gerar-jogo', async (req, res) => {
  const pedido = (req.body?.pedido || '').toString().trim();
  const files = Array.isArray(req.body?.files) ? req.body.files : [];
  if (!pedido || pedido.length < 8) {
    return res.status(400).json({ error: 'PEDIDO_INVALIDO' });
  }
  try {
    const result = await gerarJogoAxygin(pedido, { files });
    res.json(result);
  } catch (err) {
    console.error('[AXYGIN] error:', err);
    res.status(500).json({ error: 'PIPELINE_ERROR', message: err?.message });
  }
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    engine: 'Axygin',
    mode: '3D-open-world',
    nvidiaConfigured: Boolean(CONFIG.nvidia.apiKey),
    audioConfigured: Boolean(CONFIG.audio.elevenlabsKey),
  });
});

const server = app.listen(CONFIG.port, () => {
  console.log(`[AXYGIN] motor 3D online em http://localhost:${CONFIG.port}`);
});

server.requestTimeout = 130_000;
server.headersTimeout = 130_000;
