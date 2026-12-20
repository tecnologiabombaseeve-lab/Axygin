import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.js';
import { gerarJogoAxygin } from './pipeline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '4mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// SSE — progresso em tempo real
app.post('/api/gerar-jogo-stream', async (req, res) => {
  const pedido = (req.body?.pedido || '').toString().trim();
  if (!pedido || pedido.length < 8) {
    return res.status(400).json({ error: 'PEDIDO_INVALIDO', message: 'Descreva o jogo com pelo menos 8 caracteres.' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const result = await gerarJogoAxygin(pedido, {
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

// Endpoint síncrono (fallback)
app.post('/api/gerar-jogo', async (req, res) => {
  const pedido = (req.body?.pedido || '').toString().trim();
  if (!pedido || pedido.length < 8) {
    return res.status(400).json({ error: 'PEDIDO_INVALIDO' });
  }
  try {
    const result = await gerarJogoAxygin(pedido);
    res.json(result);
  } catch (err) {
    console.error('[AXYGIN] error:', err);
    res.status(500).json({ error: 'PIPELINE_ERROR', message: err?.message });
  }
});

app.get('/health', (_req, res) => res.json({ ok: true, engine: 'Axygin', mode: '3D-open-world' }));

const server = app.listen(CONFIG.port, () => {
  console.log(`[AXYGIN] motor 3D online em http://localhost:${CONFIG.port}`);
});
server.requestTimeout = 130_000;
server.headersTimeout = 130_000;
