#!/usr/bin/env node
// SERVIDOR DO BOT PESSOAL: roda na VPS, ao lado do provedor de WhatsApp (Evolution API por padrão). Sem IA.
//
// ROTAS
//   POST /webhook              eventos da instância pessoal (cabeçalho x-webhook-segredo, corpo até 32 MB)
//   GET  /pc/pedidos           o PC puxa os pedidos pendentes (cabeçalho x-pc-segredo; a VPS nunca alcança o PC)
//   POST /pc/pedidos           o PC confirma o que pegou e informa o andamento ({ confirmar, estados })
//   GET  /pc/midia             o PC baixa um arquivo de um pedido (?pedido=K7Q2&mensagem=<id>)
//   POST /pc/avisar            o PC manda um texto ao dono pelo número do bot ({ texto })
//   GET  /qr#chave=...         página para (re)conectar o WhatsApp pessoal
//   GET  /qr/estado            estado + QR para a página (cabeçalho x-chave-qr)
//   GET  /saude                { ok, whatsapp } sem nenhum dado
//
// Segredos são conferidos em tempo constante ANTES de ler o corpo. Nenhum log leva conversa, nome, número ou segredo.

import { createServer } from 'node:http';
import { lerConfig, validarConfig } from './config.mjs';
import { criarArmazem } from './armazem.mjs';
import { segredoConfere, lerCorpo, limitador, json } from './http.mjs';
import { pedidosParaOPc, gravarDoPc, midiaDoPedido, ESTADOS_DO_PC } from './pedidos.mjs';
import { CODIGO } from './comando.mjs';
import { rodada, reprocessarSpool } from './vigia.mjs';
import { paginaQr } from './pagina-qr.mjs';

const TETO_WEBHOOK = 32 * 1024 * 1024;
const TETO_PC = 64 * 1024;

export async function carregarProvedor(nome) {
  const mod = await import(`./provedor/${nome.replace(/[^a-z0-9-]/gi, '')}.mjs`);
  return mod;
}

export function criarApp({ cfg, armazem, provedor, lerEvento, agora = () => new Date() }) {
  const avisar = (texto) => provedor.enviarTexto(cfg.instanciaResposta, cfg.numeroDono, texto);
  const deps = { cfg, armazem, provedor, avisar, agora };
  const limitePc = limitador(60);
  const limiteAviso = limitador(30);
  const limiteQr = limitador(40);
  let processando = Promise.resolve();
  const processarFila = () => { processando = processando.then(() => reprocessarSpool(deps, { lerEvento })).catch(() => {}); return processando; };

  async function tratar(req, res) {
    const url = new URL(req.url, 'http://local');
    const rota = `${req.method} ${url.pathname.replace(/\/+$/, '') || '/'}`;

    if (rota === 'GET /saude') return json(res, 200, { ok: true, whatsapp: armazem.lerEstado().conexao.estado });

    if (rota === 'POST /webhook') {
      if (!segredoConfere(req.headers['x-webhook-segredo'], cfg.segredoWebhook)) { req.resume(); return json(res, 401, { ok: false }); }
      const corpo = await lerCorpo(req, TETO_WEBHOOK);
      if (!corpo.ok) return json(res, corpo.motivo === 'grande' ? 413 : 400, { ok: false });
      try { JSON.parse(corpo.bytes.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
      armazem.spool.guardar(corpo.bytes); // grava antes de responder: se o processo cair, o evento não se perde
      json(res, 200, { ok: true });
      processarFila();
      return;
    }

    if (url.pathname.startsWith('/pc/')) {
      if (!segredoConfere(req.headers['x-pc-segredo'], cfg.segredoPc)) { req.resume(); return json(res, 401, { ok: false }); }
      if (!limitePc()) { req.resume(); return json(res, 429, { ok: false }, { 'Retry-After': '60' }); }

      if (rota === 'GET /pc/pedidos') return json(res, 200, { ok: true, data: await pedidosParaOPc(armazem, agora()) });

      if (rota === 'POST /pc/pedidos') {
        const corpo = await lerCorpo(req, TETO_PC);
        if (!corpo.ok) return json(res, 413, { ok: false });
        let j;
        try { j = JSON.parse(corpo.bytes.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
        const confirmar = Array.isArray(j?.confirmar) ? j.confirmar.filter((c) => CODIGO.test(c)).slice(0, 100) : [];
        const estados = Array.isArray(j?.estados) ? j.estados.filter((e) => CODIGO.test(e?.codigo) && ESTADOS_DO_PC.has(e?.estado)).slice(0, 100) : [];
        return json(res, 200, { ok: true, data: await gravarDoPc(armazem, { confirmar, estados }, agora()) });
      }

      if (rota === 'GET /pc/midia') {
        const codigo = url.searchParams.get('pedido') ?? '';
        const id = url.searchParams.get('mensagem') ?? '';
        if (!CODIGO.test(codigo) || !id || id.length > 200) return json(res, 400, { ok: false });
        const alvo = midiaDoPedido(armazem, codigo, id);
        if (!alvo) return json(res, 404, { ok: false });
        try {
          const { base64, mimetype } = await provedor.baixarMidia(cfg.instanciaPessoal, alvo.bruto);
          const bytes = Buffer.from(base64, 'base64');
          res.writeHead(200, { 'Content-Type': (mimetype || alvo.midia.mimetype || 'application/octet-stream').split(';')[0], 'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
          return res.end(bytes);
        } catch (e) {
          console.error('[midia]', e?.name ?? 'erro');
          return json(res, 502, { ok: false, erro: 'o WhatsApp não entregou o arquivo (pode ter expirado)' });
        }
      }

      if (rota === 'POST /pc/avisar') {
        if (!limiteAviso()) { req.resume(); return json(res, 429, { ok: false }); }
        const corpo = await lerCorpo(req, TETO_PC);
        if (!corpo.ok) return json(res, 413, { ok: false });
        let j;
        try { j = JSON.parse(corpo.bytes.toString('utf8')); } catch { return json(res, 400, { ok: false }); }
        const texto = typeof j?.texto === 'string' ? j.texto.trim().slice(0, 4000) : '';
        if (!texto) return json(res, 400, { ok: false });
        try { await avisar(texto); return json(res, 200, { ok: true }); } catch (e) { console.error('[avisar]', e?.name ?? 'erro'); return json(res, 502, { ok: false }); }
      }
      return json(res, 404, { ok: false });
    }

    if (rota === 'GET /qr') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" });
      return res.end(paginaQr(cfg.atalho));
    }
    if (rota === 'GET /qr/estado') {
      if (!segredoConfere(req.headers['x-chave-qr'], cfg.chaveQr)) return json(res, 401, { ok: false });
      if (!limiteQr()) return json(res, 429, { ok: false });
      const c = armazem.lerEstado().conexao;
      if (c.estado === 'open') return json(res, 200, { estado: 'open' });
      let qr = armazem.lerQr()?.base64 ?? null;
      if (!qr) qr = await provedor.qr(cfg.instanciaPessoal).catch(() => null);
      return json(res, 200, { estado: c.estado, numeroErrado: c.numeroErrado, qr });
    }
    return json(res, 404, { ok: false });
  }

  const servidor = createServer((req, res) => {
    tratar(req, res).catch((e) => { console.error('[http]', e?.name ?? 'erro'); if (!res.headersSent) json(res, 500, { ok: false }); else res.end(); });
  });
  return { servidor, deps, processarFila };
}

// ---------------------------------------------------------------- partida
if (process.argv[1]?.replaceAll('\\', '/').endsWith('src/index.mjs')) {
  const cfg = lerConfig();
  const faltas = validarConfig(cfg);
  if (faltas.length) { console.error(`Configuração incompleta no .env: ${faltas.join('; ')}`); process.exit(2); }
  const { criarProvedor, lerEvento } = await carregarProvedor(process.env.PROVEDOR || 'evolution');
  const armazem = criarArmazem(cfg.pastaDados, { janela: cfg.janela });
  const provedor = criarProvedor({ url: cfg.evolutionUrl, chave: cfg.evolutionChave, instanciaPessoal: cfg.instanciaPessoal });
  const { servidor, deps, processarFila } = criarApp({ cfg, armazem, provedor, lerEvento });
  servidor.requestTimeout = 120_000;
  servidor.listen(cfg.porta, () => console.log(`bot pessoal ouvindo na porta ${cfg.porta}`));
  processarFila(); // o que ficou no disco antes de uma queda
  const ciclo = () => rodada(deps, { processarFila }).catch((e) => console.error('[vigia]', e?.name ?? 'erro'));
  setTimeout(ciclo, 5_000);
  setInterval(ciclo, 60_000);
}
