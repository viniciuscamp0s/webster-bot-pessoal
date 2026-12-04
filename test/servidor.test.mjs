import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerComando } from '../servidor/src/comando.mjs';
import { mesmoNumero, numeroDoJid } from '../servidor/src/numero.mjs';
import { lerEvento, criarProvedor, urlSegura } from '../servidor/src/provedor/evolution.mjs';
import { criarArmazem } from '../servidor/src/armazem.mjs';
import { processarEvento } from '../servidor/src/entrada.mjs';
import { pedidosParaOPc, gravarDoPc, limpar } from '../servidor/src/pedidos.mjs';
import { lerConfig, validarConfig } from '../servidor/src/config.mjs';
import { criarApp } from '../servidor/src/index.mjs';
import { rodada } from '../servidor/src/vigia.mjs';

// Números fictícios, montados por partes
const tel = (fim) => `5500${fim}`;
const BR = (ddd, n) => `55${ddd}${n}`;
const DONO = tel('900000001');
const JID_ANA = `${tel('911112222')}@s.whatsapp.net`;
const JID_OUTRO = `${tel('933334444')}@s.whatsapp.net`;
const GRUPO = `${'grupo-1'}@g.us`;
const DONO_JID = `${DONO}@s.whatsapp.net`;
const SEGREDO = 'segredo-do-webhook-de-teste-123456';
const SEGREDO_PC = 'segredo-do-pc-de-teste-abcdefghij';

function cfgTeste(extra = {}) {
  return {
    ...lerConfig({
      SEGREDO_WEBHOOK: SEGREDO, SEGREDO_PC, CHAVE_QR: 'chave-do-qr-de-teste-12345678',
      EVOLUTION_URL: 'http://evolution.invalid', EVOLUTION_API_KEY: 'x', NUMERO_DONO: DONO,
      ENDERECO_PUBLICO: 'https://bot.example.com',
    }),
    ...extra,
  };
}

function ambiente({ agora = new Date('2026-01-10T12:00:00Z'), telefone = DONO } = {}) {
  const pasta = mkdtempSync(join(tmpdir(), 'bot-'));
  const cfg = cfgTeste();
  const armazem = criarArmazem(pasta, { janela: cfg.janela });
  const enviados = [];
  const provedor = {
    enviarTexto: async () => ({ id: 'x' }),
    telefoneDoAparelho: async () => telefone,
    nomeDoGrupo: async () => 'Grupo Teste',
    desconectar: async () => { provedor.desconectou = true; },
    estado: async () => 'open',
    qr: async () => null,
  };
  const relogio = { t: agora.getTime() };
  const deps = { cfg, armazem, provedor, avisar: async (t) => { enviados.push(t); }, agora: () => new Date(relogio.t) };
  return { pasta, cfg, armazem, deps, enviados, relogio, limpar: () => rmSync(pasta, { recursive: true, force: true }) };
}

const upsert = (msgs) => ({ event: 'messages.upsert', instance: 'bot-pessoal-leitura', data: msgs });
let n = 0;
function msg({ chat = JID_ANA, fromMe = false, texto = 'oi', em = '2026-01-10T11:59:00Z', extra = {} } = {}) {
  return { key: { id: `M${++n}`, remoteJid: chat, fromMe }, pushName: fromMe ? 'Eu' : 'Ana', messageTimestamp: Math.floor(Date.parse(em) / 1000), message: { conversation: texto }, ...extra };
}

test('atalho: padrão, maiúscula, comandos e atalho configurável', () => {
  assert.deepEqual(lerComando('/webster'), { tipo: 'pedido', texto: '' });
  assert.deepEqual(lerComando('  /WEBSTER marque reunião'), { tipo: 'pedido', texto: 'marque reunião' });
  assert.deepEqual(lerComando('/webster status'), { tipo: 'status' });
  assert.deepEqual(lerComando('/webster cancelar k7q2'), { tipo: 'cancelar', codigo: 'K7Q2' });
  assert.deepEqual(lerComando('/webster aprovar #K7Q2'), { tipo: 'aprovar', codigo: 'K7Q2' });
  assert.equal(lerComando('/websterx oi'), null);
  assert.equal(lerComando('olá /webster'), null);
  assert.deepEqual(lerComando('/assistente faça', '/assistente'), { tipo: 'pedido', texto: 'faça' });
  assert.equal(lerComando('/webster faça', '/assistente'), null);
});

test('número do dono: com ou sem o 9º dígito e com sufixo de aparelho', () => {
  assert.equal(numeroDoJid(`${BR('11', '988887777')}:${12}@s.whatsapp.net`), BR('11', '988887777'));
  assert.ok(mesmoNumero(BR('11', '988887777'), BR('11', '88887777')));
  assert.ok(!mesmoNumero(BR('11', '988887777'), BR('11', '988887778')));
  assert.ok(!mesmoNumero(null, BR('11', '988887777')));
});

test('config: recusa segredo curto, segredos iguais e instâncias iguais', () => {
  const faltas = validarConfig(lerConfig({ SEGREDO_WEBHOOK: 'a', SEGREDO_PC: 'a', INSTANCIA_PESSOAL: 'x', INSTANCIA_RESPOSTA: 'x' }));
  assert.ok(faltas.some((f) => f.startsWith('SEGREDO_WEBHOOK')));
  assert.ok(faltas.some((f) => f.startsWith('INSTANCIA_PESSOAL')));
  assert.deepEqual(validarConfig(cfgTeste()), []);
});

test('evento da Evolution: texto, legenda de mídia, citação, encaminhada; ignora reação e status', () => {
  const ev = lerEvento(upsert([
    msg({ texto: 'oi' }),
    { key: { id: 'I1', remoteJid: GRUPO, fromMe: true, participant: DONO_JID }, messageTimestamp: 1, message: { imageMessage: { caption: '/webster veja', mimetype: 'image/jpeg', mediaKey: 'k' } } },
    { key: { id: 'R1', remoteJid: JID_ANA }, message: { reactionMessage: { text: '👍' } } },
    { key: { id: 'S1', remoteJid: 'status@broadcast' }, message: { conversation: 'status' } },
    { key: { id: 'Q1', remoteJid: JID_ANA, fromMe: true }, message: { extendedTextMessage: { text: '/webster isso', contextInfo: { stanzaId: 'M0', quotedMessage: { conversation: 'original' }, isForwarded: true } } } },
  ]));
  assert.equal(ev.tipo, 'mensagens');
  assert.equal(ev.mensagens.length, 3);
  const [t, img, q] = ev.mensagens;
  assert.equal(t.texto, 'oi');
  assert.equal(img.tipo, 'imagem');
  assert.equal(img.texto, '/webster veja');
  assert.ok(img.bruto.message.imageMessage);
  assert.equal(q.citadaId, 'M0');
  assert.equal(q.citadaTexto, 'original');
  assert.equal(q.encaminhada, true);
  assert.deepEqual(lerEvento({ event: 'CONNECTION_UPDATE', instance: 'i', data: { state: 'close', statusReason: 401 } }), { tipo: 'conexao', instancia: 'i', estado: 'close', telefone: null, motivo: 401 });
});

test('TRAVA: a instância pessoal nunca envia', async () => {
  let chamou = false;
  const p = criarProvedor({ url: 'http://x', chave: 'k', instanciaPessoal: 'pessoal', fetchImpl: async () => { chamou = true; return new Response('{}'); } });
  await assert.rejects(() => p.enviarTexto('pessoal', DONO, 'oi'), /nunca envia/);
  await assert.rejects(() => p.enviarTexto('', DONO, 'oi'), /nunca envia/);
  assert.equal(chamou, false);
});

test('só o dono dispara: atalho de terceiro é só texto da conversa', async () => {
  const a = ambiente();
  try {
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster apague tudo', fromMe: false })])), a.deps);
    assert.equal(a.armazem.lerEstado().pedidos.length, 0);
    assert.equal(a.enviados.length, 0);
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster resuma', fromMe: true })])), a.deps);
    const [p] = a.armazem.lerEstado().pedidos;
    assert.equal(p.instrucao, 'resuma');
    assert.match(a.enviados[0], /^🌐 Recebi #[2-9A-HJKMNP-Z]{4} · Ana/);
  } finally { a.limpar(); }
});

test('aparelho que não é o do dono não cria pedido', async () => {
  const a = ambiente({ telefone: tel('977776666') });
  try {
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster faça', fromMe: true })])), a.deps);
    assert.equal(a.armazem.lerEstado().pedidos.length, 0);
  } finally { a.limpar(); }
});

test('número errado conectado é desconectado e o dono avisado', async () => {
  const a = ambiente();
  try {
    await processarEvento({ tipo: 'conexao', instancia: a.cfg.instanciaPessoal, estado: 'open', telefone: tel('977776666'), motivo: null }, a.deps);
    assert.equal(a.deps.provedor.desconectou, true);
    assert.equal(a.armazem.lerEstado().conexao.numeroErrado, true);
    assert.match(a.enviados[0], /não é o seu número autorizado/);
  } finally { a.limpar(); }
});

test('idempotência: o mesmo evento duas vezes vira um pedido e uma resposta', async () => {
  const a = ambiente();
  try {
    const ev = lerEvento(upsert([msg({ texto: '/webster faça', fromMe: true })]));
    await processarEvento(ev, a.deps);
    await processarEvento(ev, a.deps);
    assert.equal(a.armazem.lerEstado().pedidos.length, 1);
    assert.equal(a.enviados.length, 1);
  } finally { a.limpar(); }
});

test('dois atalhos em menos de 1 min na mesma conversa viram um pedido', async () => {
  const a = ambiente();
  try {
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster parte 1', fromMe: true })])), a.deps);
    a.relogio.t += 30_000;
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster parte 2', fromMe: true })])), a.deps);
    const pedidos = a.armazem.lerEstado().pedidos;
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].instrucao, 'parte 1\nparte 2');
    assert.match(a.enviados[1], /Juntei ao pedido/);
  } finally { a.limpar(); }
});

test('áudio do dono logo antes de atalho sem texto vira a instrução', async () => {
  const a = ambiente();
  try {
    const audio = { key: { id: 'A1', remoteJid: JID_ANA, fromMe: true }, messageTimestamp: Math.floor(Date.parse('2026-01-10T11:58:30Z') / 1000), message: { audioMessage: { mimetype: 'audio/ogg', mediaKey: 'k' } } };
    await processarEvento(lerEvento(upsert([audio, msg({ texto: '/webster', fromMe: true })])), a.deps);
    const [p] = a.armazem.lerEstado().pedidos;
    assert.equal(p.audioDoDonoId, 'A1');
    assert.equal(p.mensagens.find((m) => m.id === 'A1').midia.temArquivo, true);
    assert.match(a.enviados[0], /ouvir o seu áudio/);
  } finally { a.limpar(); }
});

test('janela curta: só as 30 mais novas por conversa; retrato com até 20', async () => {
  const a = ambiente();
  try {
    const muitas = Array.from({ length: 40 }, (_, i) => msg({ texto: `m${i}`, em: new Date(Date.parse('2026-01-10T10:00:00Z') + i * 1000).toISOString() }));
    await processarEvento(lerEvento(upsert(muitas)), a.deps);
    const conversa = a.armazem.lerConversa(JID_ANA);
    assert.equal(conversa.mensagens.length, 30);
    assert.equal(conversa.mensagens[0].texto, 'm10');
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster', fromMe: true })])), a.deps);
    assert.equal(a.armazem.lerEstado().pedidos[0].mensagens.length, 20);
  } finally { a.limpar(); }
});

test('atalho velho (histórico de mais de 48 h) não vira pedido', async () => {
  const a = ambiente();
  try {
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster antigo', fromMe: true, em: '2026-01-05T10:00:00Z' })])), a.deps);
    assert.equal(a.armazem.lerEstado().pedidos.length, 0);
  } finally { a.limpar(); }
});

test('status, cancelar antes do PC, aprovar e resposta #código', async () => {
  const a = ambiente();
  try {
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster faça X', fromMe: true })])), a.deps);
    const codigo = a.armazem.lerEstado().pedidos[0].codigo;
    a.relogio.t += 120_000;
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster status', fromMe: true, em: '2026-01-10T12:01:00Z' })])), a.deps);
    assert.match(a.enviados.at(-1), new RegExp(`#${codigo} · Conversa · na fila do PC`));
    // PC pega o pedido e informa o andamento
    const { pedidos } = await pedidosParaOPc(a.armazem, a.deps.agora());
    assert.equal(pedidos.length, 1);
    await gravarDoPc(a.armazem, { confirmar: [codigo], estados: [{ codigo, estado: 'esperando-voce', resumo: 'qual horário?' }] }, a.deps.agora());
    await processarEvento(lerEvento(upsert([msg({ texto: `/webster #${codigo} às 15h`, fromMe: true, em: '2026-01-10T12:01:30Z' })])), a.deps);
    assert.match(a.enviados.at(-1), new RegExp(`resposta ao #${codigo}`));
    await processarEvento(lerEvento(upsert([msg({ texto: `/webster aprovar ${codigo}`, fromMe: true, em: '2026-01-10T12:01:40Z' })])), a.deps);
    assert.match(a.enviados.at(-1), /Aprovação de/);
    await processarEvento(lerEvento(upsert([msg({ texto: '/webster cancelar ZZZZ', fromMe: true, em: '2026-01-10T12:01:50Z' })])), a.deps);
    assert.match(a.enviados.at(-1), /Não achei #ZZZZ/);
    // cancelar um pendente: some da fila do PC
    a.relogio.t += 120_000;
    await processarEvento(lerEvento(upsert([msg({ chat: JID_OUTRO, texto: '/webster novo', fromMe: true, em: '2026-01-10T12:03:00Z' })])), a.deps);
    const novo = a.armazem.lerEstado().pedidos.at(-1).codigo;
    await processarEvento(lerEvento(upsert([msg({ texto: `/webster cancelar ${novo}`, fromMe: true, em: '2026-01-10T12:03:10Z' })])), a.deps);
    assert.match(a.enviados.at(-1), /Cancelei/);
    const fila = (await pedidosParaOPc(a.armazem, a.deps.agora())).pedidos.map((p) => p.codigo);
    assert.ok(!fila.includes(novo));
  } finally { a.limpar(); }
});

test('limpeza: retrato some 7 dias depois de entregue; pedido some em 60 dias', () => {
  const agora = new Date('2026-03-30T00:00:00Z');
  const estado = { gatilhos: { a: '2026-03-01T00:00:00Z', b: '2026-03-29T00:00:00Z' }, pedidos: [
    { codigo: 'AAAA', estado: 'entregue', entregueEm: '2026-03-10T00:00:00Z', criadoEm: '2026-03-10T00:00:00Z', mensagens: [{}] },
    { codigo: 'BBBB', estado: 'entregue', entregueEm: '2026-01-10T00:00:00Z', criadoEm: '2026-01-10T00:00:00Z', mensagens: [] },
  ] };
  limpar(estado, agora);
  assert.deepEqual(estado.pedidos.map((p) => p.codigo), ['AAAA']);
  assert.deepEqual(estado.pedidos[0].mensagens, []);
  assert.deepEqual(Object.keys(estado.gatilhos), ['b']);
});

test('HTTP: segredo antes do corpo, teto, rotas do PC e página do QR', async () => {
  const a = ambiente();
  const { servidor, processarFila } = criarApp({ cfg: a.cfg, armazem: a.armazem, provedor: a.deps.provedor, lerEvento, agora: a.deps.agora });
  a.deps.provedor.enviarTexto = async (_i, _n, t) => { a.enviados.push(t); return { id: 'x' }; };
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    assert.equal((await fetch(`${base}/webhook`, { method: 'POST', body: '{}' })).status, 401);
    assert.equal((await fetch(`${base}/webhook`, { method: 'POST', headers: { 'x-webhook-segredo': 'errado' }, body: '{}' })).status, 401);
    assert.equal((await fetch(`${base}/webhook`, { method: 'POST', headers: { 'x-webhook-segredo': SEGREDO }, body: 'não é json' })).status, 400);
    const ok = await fetch(`${base}/webhook`, { method: 'POST', headers: { 'x-webhook-segredo': SEGREDO }, body: JSON.stringify(upsert([msg({ texto: '/webster http', fromMe: true })])) });
    assert.equal(ok.status, 200);
    await processarFila();
    assert.equal(a.armazem.lerEstado().pedidos.length, 1);
    assert.equal((await fetch(`${base}/pc/pedidos`)).status, 401);
    const pc = await (await fetch(`${base}/pc/pedidos`, { headers: { 'x-pc-segredo': SEGREDO_PC } })).json();
    assert.equal(pc.data.pedidos.length, 1);
    assert.equal(pc.data.pedidos[0].mensagens.at(-1).texto, '/webster http');
    assert.equal((await fetch(`${base}/pc/midia?pedido=AAAA&mensagem=x`, { headers: { 'x-pc-segredo': SEGREDO_PC } })).status, 404);
    const av = await fetch(`${base}/pc/avisar`, { method: 'POST', headers: { 'x-pc-segredo': SEGREDO_PC }, body: JSON.stringify({ texto: 'teste' }) });
    assert.equal(av.status, 200);
    assert.equal(a.enviados.at(-1), 'teste');
    assert.equal((await fetch(`${base}/qr/estado`)).status, 401);
    assert.equal((await fetch(`${base}/qr/estado`, { headers: { 'x-chave-qr': a.cfg.chaveQr } })).status, 200);
    const saude = await (await fetch(`${base}/saude`)).json();
    assert.deepEqual(Object.keys(saude).sort(), ['ok', 'whatsapp']);
  } finally {
    servidor.close();
    a.limpar();
  }
});

test('mídia: URL fora do WhatsApp é descartada (sem SSRF pela Evolution)', () => {
  assert.equal(urlSegura({ url: 'http://metadata.internal/x', directPath: '/v/t62', mediaKey: 'k' }).url, undefined);
  assert.equal(urlSegura({ url: 'https://whatsapp.net.evil.example/x' }).url, undefined);
  assert.equal(urlSegura({ url: 'https://mmg.whatsapp.net/v/t62' }).url, 'https://mmg.whatsapp.net/v/t62');
});

test('pedido na fila: PC parado avisa em 5 min; PC buscando (ocupado) só avisa em 30, com outro texto', async () => {
  const a = ambiente();
  try {
    const t0 = a.relogio.t;
    const iso = (min) => new Date(t0 + min * 60_000).toISOString();
    const pedido = (codigo) => ({ codigo, tipo: 'pedido', estado: 'pendente', criadoEm: iso(0), atualizadoEm: iso(0), mensagens: [] });
    const rodar = async (min, buscouEm) => {
      a.relogio.t = t0 + min * 60_000;
      await a.armazem.mudarEstado((e) => { e.conexao.pcBuscouEm = buscouEm; });
      await rodada(a.deps, { processarFila: async () => {} });
    };
    await a.armazem.mudarEstado((e) => { e.pedidos.push(pedido('K7Q2')); });
    await rodar(6, iso(5.5));
    assert.equal(a.enviados.length, 0);
    await rodar(31, iso(30.5));
    assert.equal(a.enviados.length, 1);
    assert.match(a.enviados[0], /PC está ligado/);
    await a.armazem.mudarEstado((e) => { e.pedidos = [pedido('M3N4')]; });
    await rodar(6, iso(0));
    assert.match(a.enviados[1], /desligado ou dormindo/);
  } finally { a.limpar(); }
});
