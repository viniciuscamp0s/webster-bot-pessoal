// PROVEDOR DE WHATSAPP: Evolution API v2. É a única peça que conhece a Evolution.
// Para usar outro provedor (WhatsApp Cloud API, Z-API, WPPConnect, Baileys direto...), escreva um arquivo com a
// MESMA interface (as funções de criarProvedor e lerEvento) e aponte PROVEDOR no .env. Guia: ADAPTAR.md.
//
// Trava por construção: enviarTexto RECUSA a instância pessoal. O número pessoal só é lido, nunca envia.

const objeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const corta = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

// ------------------------------------------------------------------ eventos que chegam no webhook

const IGNORAR = new Set(['reactionMessage', 'protocolMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage', 'messageContextInfo']);
const EMBRULHOS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
// Mensagem editada chega como protocolMessage e é ignorada: editar ou apagar depois não muda o pedido.

function desembrulhar(message) {
  let m = message;
  for (let i = 0; i < 5; i++) {
    const chave = EMBRULHOS.find((k) => objeto(m?.[k]) && objeto(m[k].message));
    if (!chave) return m;
    m = m[chave].message;
  }
  return m;
}

const TIPOS_DE_MIDIA = { imageMessage: 'imagem', videoMessage: 'video', audioMessage: 'audio', documentMessage: 'documento', stickerMessage: 'figurinha' };

function nomeDeArquivoSeguro(v) {
  const t = corta(v, 200);
  if (!t) return undefined;
  const limpo = t.split('').filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join('')
    .replace(/[\\/:*?"<>|]/g, '-').replace(/\.{2,}/g, '.').trim();
  return limpo || undefined;
}

// A URL da mídia vem de quem mandou a mensagem: só segue se for HTTPS do próprio WhatsApp. Sem ela, a Evolution
// monta o endereço pelo directPath. Evita que uma mensagem forjada faça a Evolution buscar um endereço interno.
export function urlSegura(no) {
  const { url, ...resto } = no;
  try {
    const u = new URL(String(url));
    if (u.protocol === 'https:' && (u.hostname === 'whatsapp.net' || u.hostname.endsWith('.whatsapp.net'))) return no;
  } catch { /* sem url ou url inválida */ }
  return resto;
}

function corpo(message) {
  if (!objeto(message)) return null;
  const chaves = Object.keys(message).filter((k) => !IGNORAR.has(k));
  if (chaves.length === 0) return null;
  if (typeof message.conversation === 'string') return { tipo: 'texto', texto: message.conversation.slice(0, 4000), midia: null };
  if (objeto(message.extendedTextMessage)) return { tipo: 'texto', texto: String(message.extendedTextMessage.text ?? '').slice(0, 4000), midia: null };
  for (const [chave, tipo] of Object.entries(TIPOS_DE_MIDIA)) {
    const no = message[chave];
    if (!objeto(no)) continue;
    const bytes = Number(no.fileLength?.low ?? no.fileLength);
    return {
      tipo,
      texto: String(no.caption ?? '').slice(0, 4000),
      midia: {
        mimetype: String(no.mimetype ?? '').slice(0, 100),
        bytes: Number.isFinite(bytes) ? bytes : null,
        ...(nomeDeArquivoSeguro(no.fileName) ? { nomeArquivo: nomeDeArquivoSeguro(no.fileName) } : {}),
      },
      // O nó original vai junto para o download depois (mediaKey, url): fica só no disco do servidor.
      bruto: { [chave]: urlSegura(no) },
    };
  }
  if (objeto(message.locationMessage)) return { tipo: 'localizacao', texto: `[localização] ${message.locationMessage.degreesLatitude ?? ''},${message.locationMessage.degreesLongitude ?? ''}`, midia: null };
  if (objeto(message.contactMessage)) return { tipo: 'contato', texto: `[contato] ${corta(message.contactMessage.displayName, 120) ?? ''}`, midia: null };
  return null;
}

function contexto(message) {
  for (const v of Object.values(message ?? {})) if (objeto(v) && objeto(v.contextInfo)) return v.contextInfo;
  return null;
}

function jidAceito(jid) {
  if (jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return false;
  return /^\d+@s\.whatsapp\.net$/.test(jid) || /@g\.us$/.test(jid) || /@lid$/.test(jid);
}

function quando(ts) {
  const n = Number(ts?.low ?? ts);
  if (!Number.isFinite(n) || n <= 0) return new Date();
  return new Date(n < 1e12 ? n * 1000 : n);
}

function itens(evento, tipo) {
  const data = evento.data;
  if (Array.isArray(data)) return data.filter(objeto);
  if (!objeto(data)) return [];
  if (tipo === 'messages.set' && Array.isArray(data.messages)) return data.messages.filter(objeto);
  return [data];
}

/**
 * Evento do webhook → formato neutro do bot:
 *   { tipo: 'mensagens', instancia, mensagens: [...] }
 *   { tipo: 'conexao', instancia, estado: 'open'|'connecting'|'close', telefone, motivo }
 *   { tipo: 'qr', instancia, base64 }
 *   null (o resto é ignorado)
 */
export function lerEvento(evento) {
  if (!objeto(evento) || typeof evento.event !== 'string') return null;
  const instancia = typeof evento.instance === 'string' ? evento.instance : null;
  const tipo = evento.event.toLowerCase().replace(/_/g, '.');
  const data = objeto(evento.data) ? evento.data : {};
  if (tipo === 'connection.update') {
    if (!['open', 'connecting', 'close'].includes(data.state)) return null;
    const motivo = Number(data.statusReason);
    const telefone = /^(\d{10,15})/.exec(String(data.wuid ?? data.ownerJid ?? ''))?.[1] ?? null;
    return { tipo: 'conexao', instancia, estado: data.state, telefone, motivo: Number.isInteger(motivo) && motivo > 0 ? motivo : null };
  }
  if (tipo === 'qrcode.updated') {
    const qr = objeto(data.qrcode) ? data.qrcode : data;
    return typeof qr.base64 === 'string' && qr.base64 ? { tipo: 'qr', instancia, base64: qr.base64 } : null;
  }
  if (tipo !== 'messages.upsert' && tipo !== 'messages.set') return null;
  const mensagens = [];
  for (const item of itens(evento, tipo)) {
    const key = objeto(item.key) ? item.key : {};
    const id = corta(key.id, 200);
    const chat = corta(key.remoteJid, 300);
    if (!id || !chat || !jidAceito(chat)) continue;
    const message = desembrulhar(objeto(item.message) ? item.message : {});
    const c = corpo(message);
    if (!c || (c.tipo === 'texto' && c.texto.trim() === '')) continue;
    const info = contexto(message);
    const citada = info && objeto(info.quotedMessage) ? corpo(desembrulhar(info.quotedMessage)) : null;
    const ehGrupo = chat.endsWith('@g.us');
    mensagens.push({
      id,
      chat,
      ehGrupo,
      deMim: key.fromMe === true,
      autor: corta(item.pushName, 120),
      autorId: ehGrupo ? corta(key.participant, 300) : null,
      tipo: c.tipo,
      texto: c.texto,
      midia: c.midia,
      bruto: c.bruto ? { key: { id, remoteJid: chat, fromMe: key.fromMe === true }, message: c.bruto } : null,
      citadaId: info ? corta(info.stanzaId, 200) : null,
      citadaTexto: citada ? citada.texto.slice(0, 1000) : null,
      encaminhada: info?.isForwarded === true,
      enviadaEm: quando(item.messageTimestamp).toISOString(),
    });
  }
  return { tipo: 'mensagens', instancia, mensagens };
}

// ------------------------------------------------------------------ chamadas à API

export class ErroDoProvedor extends Error {
  constructor(motivo, mensagem) { super(mensagem); this.name = 'ErroDoProvedor'; this.motivo = motivo; }
}

export function criarProvedor({ url, chave, instanciaPessoal, fetchImpl = fetch }) {
  async function chamar(metodo, caminho, corpo, { timeoutMs = 20_000 } = {}) {
    let r;
    try {
      r = await fetchImpl(`${url}${caminho}`, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', apikey: chave },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ErroDoProvedor('sem_resposta', 'o provedor de WhatsApp não respondeu');
    }
    const t = await r.text();
    let j = null;
    try { j = t ? JSON.parse(t) : null; } catch { /* corpo não JSON */ }
    if (r.status === 404) throw new ErroDoProvedor('nao_encontrado', 'instância ou recurso não encontrado');
    if (!r.ok) throw new ErroDoProvedor('recusado', `o provedor recusou (${r.status})`);
    return j;
  }
  const i = (nome) => encodeURIComponent(nome);

  return {
    /** Envia texto. NUNCA pela instância pessoal (trava por construção, com teste). */
    async enviarTexto(instancia, numero, texto) {
      if (!instancia || instancia === instanciaPessoal) throw new ErroDoProvedor('trava', 'a instância pessoal nunca envia');
      const j = await chamar('POST', `/message/sendText/${i(instancia)}`, { number: String(numero).replace(/\D/g, ''), text: String(texto).slice(0, 4000) });
      if (!j?.key?.id) throw new ErroDoProvedor('recusado', 'o WhatsApp não confirmou o envio');
      return { id: j.key.id };
    },
    async estado(instancia) {
      const j = await chamar('GET', `/instance/connectionState/${i(instancia)}`);
      const s = j?.instance?.state ?? j?.state;
      return ['open', 'connecting', 'close'].includes(s) ? s : 'close';
    },
    async telefoneDoAparelho(instancia) {
      const j = await chamar('GET', `/instance/fetchInstances?instanceName=${i(instancia)}`);
      const inst = Array.isArray(j) ? j[0] : j;
      const dono = inst?.ownerJid ?? inst?.instance?.owner ?? inst?.owner;
      return /^(\d{10,15})/.exec(String(dono ?? ''))?.[1] ?? null;
    },
    async qr(instancia) {
      const j = await chamar('GET', `/instance/connect/${i(instancia)}`);
      return typeof j?.base64 === 'string' && j.base64 ? j.base64 : null;
    },
    async desconectar(instancia) {
      await chamar('DELETE', `/instance/logout/${i(instancia)}`);
    },
    async nomeDoGrupo(instancia, jid) {
      const j = await chamar('GET', `/group/findGroupInfos/${i(instancia)}?groupJid=${encodeURIComponent(jid)}`);
      return corta(j?.subject, 200);
    },
    /** Baixa a mídia de uma mensagem (leitura: permitida na instância pessoal). Devolve { base64, mimetype }. */
    async baixarMidia(instancia, bruto) {
      const j = await chamar('POST', `/chat/getBase64FromMediaMessage/${i(instancia)}`, { message: bruto, convertToMp4: false }, { timeoutMs: 180_000 });
      if (typeof j?.base64 !== 'string' || !j.base64) throw new ErroDoProvedor('recusado', 'o WhatsApp não entregou o arquivo (pode ter expirado)');
      return { base64: j.base64, mimetype: typeof j.mimetype === 'string' ? j.mimetype : '' };
    },
    /** Cria ou reconfigura uma instância. Usado só pelo script de instalação. */
    async prepararInstancia(instancia, { webhook } = {}) {
      const ajustes = { rejectCall: false, groupsIgnore: false, alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: false };
      let existe = false;
      try { const j = await chamar('GET', `/instance/fetchInstances?instanceName=${i(instancia)}`); existe = Array.isArray(j) ? j.length > 0 : Boolean(j); } catch (e) { if (e.motivo !== 'nao_encontrado') throw e; }
      if (existe) await chamar('POST', `/settings/set/${i(instancia)}`, ajustes);
      else await chamar('POST', '/instance/create', { instanceName: instancia, integration: 'WHATSAPP-BAILEYS', qrcode: false, ...ajustes });
      if (webhook) await chamar('POST', `/webhook/set/${i(instancia)}`, { webhook: { enabled: true, byEvents: false, base64: false, ...webhook } });
      return { criada: !existe };
    },
  };
}
