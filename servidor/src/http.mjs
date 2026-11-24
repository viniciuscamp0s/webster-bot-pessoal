// Ferramentas HTTP: segredo em tempo constante, corpo lido por partes com teto, limite de chamadas por minuto.

import { createHash, timingSafeEqual } from 'node:crypto';

export function segredoConfere(recebido, esperado) {
  if (typeof recebido !== 'string' || !recebido || !esperado) return false;
  const a = createHash('sha256').update(recebido).digest();
  const b = createHash('sha256').update(esperado).digest();
  return timingSafeEqual(a, b);
}

/** Lê o corpo com teto. Devolve { ok: true, bytes } ou { ok: false, motivo: 'grande' | 'erro' }. */
export function lerCorpo(req, teto) {
  return new Promise((resolve) => {
    const declarado = Number(req.headers['content-length']);
    if (Number.isFinite(declarado) && declarado > teto) { req.resume(); resolve({ ok: false, motivo: 'grande' }); return; }
    const partes = [];
    let total = 0;
    let fim = false;
    req.on('data', (p) => {
      if (fim) return;
      total += p.length;
      if (total > teto) { fim = true; partes.length = 0; resolve({ ok: false, motivo: 'grande' }); req.resume(); return; }
      partes.push(p);
    });
    req.on('end', () => { if (!fim) { fim = true; resolve({ ok: true, bytes: Buffer.concat(partes) }); } });
    req.on('error', () => { if (!fim) { fim = true; resolve({ ok: false, motivo: 'erro' }); } });
  });
}

export function limitador(maxPorMinuto) {
  let marcas = [];
  return () => {
    const agora = Date.now();
    marcas = marcas.filter((t) => agora - t < 60_000);
    if (marcas.length >= maxPorMinuto) return false;
    marcas.push(agora);
    return true;
  };
}

export function json(res, status, corpo, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(corpo));
}
