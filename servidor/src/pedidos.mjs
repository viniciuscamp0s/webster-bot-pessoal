// PEDIDOS: o que o atalho do dono vira. Sem IA: só regra.
// Idempotência pelo id da mensagem (o provedor reenvia), junção de dois pedidos em menos de 1 min na mesma conversa,
// áudio do dono logo antes do atalho vira instrução, citação põe o foco, status/cancelar/aprovar/negar/resposta.

import { randomInt } from 'node:crypto';
import { ALFABETO, codigoNoComeco } from './comando.mjs';
import { textos, ROTULO_DO_ESTADO, hora } from './textos.mjs';

const DIA = 86_400_000;

function novoCodigo(existentes) {
  for (let t = 0; t < 64; t++) {
    const c = Array.from({ length: 4 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
    if (!existentes.has(c)) return c;
  }
  throw new Error('não foi possível gerar o código do pedido');
}

const nomeDaConversa = (nome, ehGrupo) => nome || (ehGrupo ? 'Grupo' : 'Conversa');

/** As até `contexto` mensagens da conversa até a do atalho (inclusive), sem o nó bruto de mídia. */
export function retrato(conversa, msg, contexto) {
  const todas = conversa?.mensagens ?? [];
  const ate = todas.findIndex((m) => m.id === msg.id);
  const fatia = (ate >= 0 ? todas.slice(0, ate + 1) : todas).slice(-contexto);
  return fatia.map((m) => ({
    id: m.id,
    deMim: m.deMim,
    autor: m.deMim ? 'Você' : m.autor,
    tipo: m.tipo,
    texto: m.texto,
    enviadaEm: m.enviadaEm,
    midia: m.midia ? { ...m.midia, temArquivo: Boolean(m.bruto) } : null,
    citadaId: m.citadaId,
    citadaTexto: m.citadaTexto,
    encaminhada: m.encaminhada,
  }));
}

function novoPedido(estado, base) {
  const codigo = novoCodigo(new Set(estado.pedidos.map((p) => p.codigo)));
  const pedido = {
    codigo, tipo: 'pedido', alvoCodigo: null, chat: null, chatNome: null, ehGrupo: false, instrucao: '',
    focoId: null, audioDoDonoId: null, mensagens: [], estado: 'pendente', estadoPc: null, resumoPc: null,
    atrasoMin: null, avisoPcEm: null, criadoEm: null, entregueEm: null, atualizadoEm: null, ...base,
  };
  estado.pedidos.push(pedido);
  return pedido;
}

/**
 * Trata um atalho do dono. Devolve o texto da resposta imediata (ou null se já tratado).
 * deps: { armazem, avisar(texto), agora(): Date, cfg }
 */
export async function tratarComando(msg, comando, deps) {
  const { armazem, cfg } = deps;
  const agora = deps.agora().toISOString();
  const conversa = armazem.lerConversa(msg.chat);
  const resposta = await armazem.mudarEstado((estado) => {
    if (estado.gatilhos[msg.id]) return null;
    estado.gatilhos[msg.id] = agora;
    const daConversa = { chat: msg.chat, chatNome: conversa?.nome ?? null, ehGrupo: msg.ehGrupo, focoId: msg.citadaId, criadoEm: agora, atualizadoEm: agora };

    if (comando.tipo === 'pedido') {
      const fotografia = retrato(conversa, msg, cfg.contexto);
      // "/webster #K7Q2 pode sim": resposta a um pedido aberto. O PC leva ao pedido certo.
      const citado = codigoNoComeco(comando.texto);
      const respondido = citado && estado.pedidos.find((p) => p.codigo === citado && p.tipo === 'pedido' && p.estado !== 'cancelado');
      // Dois atalhos na mesma conversa em menos de 1 min: um pedido só.
      const recente = !respondido && estado.pedidos.filter((p) => p.chat === msg.chat && p.tipo === 'pedido' && p.estado === 'pendente'
        && Date.parse(agora) - Date.parse(p.criadoEm) < cfg.juntarMs).at(-1);
      if (recente) {
        recente.instrucao = [recente.instrucao, comando.texto].filter(Boolean).join('\n');
        recente.mensagens = fotografia;
        recente.atualizadoEm = agora;
        return `🌐 Juntei ao pedido #${recente.codigo}.`;
      }
      // Áudio do dono logo antes de um atalho sem texto: o áudio é a instrução.
      const idx = (conversa?.mensagens ?? []).findIndex((m) => m.id === msg.id);
      const anterior = idx > 0 ? conversa.mensagens[idx - 1] : null;
      const audio = comando.texto === '' && anterior?.tipo === 'audio' && anterior.deMim
        && Date.parse(msg.enviadaEm) - Date.parse(anterior.enviadaEm) <= 5 * 60_000 ? anterior.id : null;
      const atrasoMs = Date.parse(agora) - Date.parse(msg.enviadaEm);
      const atrasoMin = atrasoMs > 2 * 60_000 ? Math.floor(atrasoMs / 60_000) : null;
      const p = novoPedido(estado, { ...daConversa, instrucao: comando.texto, audioDoDonoId: audio, mensagens: fotografia, atrasoMin });
      if (respondido) return `🌐 Recebi a sua resposta ao #${respondido.codigo}; repasso ao PC.`;
      return textos.recebido({
        codigo: p.codigo, conversa: nomeDaConversa(p.chatNome, p.ehGrupo), instrucao: comando.texto, temAudio: audio !== null,
        atrasoMin, pcBuscouEm: estado.conexao.pcBuscouEm, agora, pcSemBuscaMs: cfg.pcSemBuscaMs, fuso: cfg.fuso,
      });
    }

    if (comando.tipo === 'status') {
      const desde = Date.parse(agora) - 7 * DIA;
      const lista = estado.pedidos
        .filter((p) => p.tipo === 'pedido' && p.estado !== 'cancelado' && Date.parse(p.criadoEm) >= desde)
        .slice(-10).reverse()
        .map((p) => ({
          codigo: p.codigo,
          conversa: nomeDaConversa(p.chatNome, p.ehGrupo),
          estado: p.estado === 'pendente' ? 'na fila do PC' : (ROTULO_DO_ESTADO[p.estadoPc] ?? `com o PC desde ${hora(p.entregueEm ?? agora, cfg.fuso)}`),
          resumo: p.resumoPc,
        }));
      return textos.status(lista, cfg.atalho);
    }

    if (comando.tipo === 'aprovar' || comando.tipo === 'negar') {
      novoPedido(estado, { ...daConversa, tipo: comando.tipo, alvoCodigo: comando.codigo });
      return `🌐 ${comando.tipo === 'aprovar' ? 'Aprovação' : 'Negação'} de #${comando.codigo} enviada ao PC.`;
    }

    // cancelar
    const alvo = estado.pedidos.find((p) => p.codigo === comando.codigo && p.tipo === 'pedido');
    if (!alvo || alvo.estado === 'cancelado') return `🌐 Não achei #${comando.codigo} aberto.`;
    if (alvo.estado === 'pendente') {
      alvo.estado = 'cancelado';
      alvo.atualizadoEm = agora;
      return `🌐 Cancelei #${comando.codigo} antes de o PC abrir.`;
    }
    novoPedido(estado, { ...daConversa, tipo: 'cancelar', alvoCodigo: comando.codigo });
    return `🌐 Pedi ao PC para cancelar #${comando.codigo}.`;
  });
  if (resposta) {
    try { await deps.avisar(resposta); } catch (e) { console.error('[aviso]', e?.name ?? 'erro'); }
  }
  return resposta;
}

// ------------------------------------------------------------------ o lado do PC

export async function pedidosParaOPc(armazem, agora) {
  return armazem.mudarEstado((estado) => {
    estado.conexao.pcBuscouEm = agora.toISOString();
    return {
      pedidos: estado.pedidos.filter((p) => p.estado === 'pendente').map((p) => ({ ...p })),
      conexao: { estado: estado.conexao.estado, mudouEm: estado.conexao.mudouEm, numeroErrado: estado.conexao.numeroErrado },
    };
  });
}

export const ESTADOS_DO_PC = new Set(['triagem', 'executando', 'esperando-voce', 'entregue', 'falhou', 'cancelado']);

export async function gravarDoPc(armazem, { confirmar = [], estados = [] }, agora) {
  return armazem.mudarEstado((estado) => {
    let confirmados = 0;
    let gravados = 0;
    for (const c of new Set(confirmar)) {
      const p = estado.pedidos.find((x) => x.codigo === c && x.estado === 'pendente');
      if (p) { p.estado = 'entregue'; p.entregueEm = agora.toISOString(); p.atualizadoEm = p.entregueEm; confirmados++; }
    }
    for (const e of estados) {
      const p = estado.pedidos.find((x) => x.codigo === e.codigo && x.estado !== 'cancelado');
      if (!p || !ESTADOS_DO_PC.has(e.estado)) continue;
      p.estadoPc = e.estado;
      p.resumoPc = typeof e.resumo === 'string' && e.resumo.trim() ? e.resumo.trim().slice(0, 300) : null;
      p.atualizadoEm = agora.toISOString();
      gravados++;
    }
    return { confirmados, gravados };
  });
}

/** A mensagem de mídia de um pedido não cancelado (com o nó bruto para o download), ou null. */
export function midiaDoPedido(armazem, codigo, id) {
  const p = armazem.lerEstado().pedidos.find((x) => x.codigo === codigo && x.estado !== 'cancelado');
  if (!p || !p.mensagens.some((m) => m.id === id && m.midia?.temArquivo)) return null;
  const m = armazem.lerConversa(p.chat)?.mensagens.find((x) => x.id === id);
  return m?.bruto ? { bruto: m.bruto, midia: m.midia } : null;
}

/** Limpeza: retrato some 7 dias depois de entregue ou cancelado; pedido some em 60 dias; gatilho em 7. */
export function limpar(estado, agora) {
  const t = agora.getTime();
  for (const p of estado.pedidos) {
    const fim = p.estado === 'entregue' ? p.entregueEm : p.estado === 'cancelado' ? p.atualizadoEm : null;
    if (fim && t - Date.parse(fim) > 7 * DIA) p.mensagens = [];
  }
  estado.pedidos = estado.pedidos.filter((p) => t - Date.parse(p.criadoEm) <= 60 * DIA);
  for (const [id, em] of Object.entries(estado.gatilhos)) if (t - Date.parse(em) > 7 * DIA) delete estado.gatilhos[id];
}
