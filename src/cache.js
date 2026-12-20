const gddCache = new Map();
const audioCache = new Map();

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return String(h);
}

export function normalizarPedido(pedido) {
  return pedido.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
}

export function getCachedGDD(pedido) {
  return gddCache.get(hash(normalizarPedido(pedido))) || null;
}

export function setCachedGDD(pedido, gdd) {
  gddCache.set(hash(normalizarPedido(pedido)), gdd);
}

export function getCachedAudio(prompt) {
  return audioCache.get(hash(prompt)) || null;
}

export function setCachedAudio(prompt, url) {
  audioCache.set(hash(prompt), url);
}
