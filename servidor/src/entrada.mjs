// ENTRADA: um evento do webhook (já no formato neutro do provedor) → janela curta, conexão, QR e pedidos.
// Só a instância pessoal é aceita. Só mensagem do PRÓPRIO dono (deMim, com o aparelho do número autorizado)
// vira pedido; o atalho escrito por outra pessoa é só texto da conversa.

import { lerComando } from './comando.mjs';
import { mesmoNumero } from './numero.mjs';
import { tratarComando } from './pedidos.mjs';
import { textos } from './textos.mjs';

/**
 * deps: { armazem, provedor, cfg, avisar(texto), agora(): Date }
 */
export async function aplicarConexao(ev, deps) {
  const { armazem, cfg } = deps;
  const agora = deps.agora().toISOString();
  // O link do QR (com a chave) só vai para o próprio dono, pelo número do bot.
  const enderecoQr = `${cfg.enderecoPublico}/qr#chave=${encodeURIComponent(cfg.chaveQr)}`;
  let acao = null;
  await armazem.mudarEstado((estado) => {
    const c = estado.conexao;
    const antes = c.estado;
    if (ev.telefone) c.telefone = ev.telefone;
    if (ev.estado === 'open') {
      if (c.telefone && !mesmoNumero(c.telefone, cfg.numeroDono)) {
        c.estado = 'close'; c.numeroErrado = true; c.mudouEm = agora;
        acao = 'numero-errado';
        return;
      }
      c.numeroErrado = false;
      c.jaConectou = true;
      if (c.avisoQuedaEm) acao = 'volta';
      c.estado = 'open'; c.motivo = null; c.foraDesde = null; c.avisoQuedaEm = null;
      if (antes !== 'open') c.mudouEm = agora;
      return;
    }
    if (ev.estado === 'close') {
      if (antes !== 'close') c.mudouEm = agora;
      c.estado = 'close';
      c.motivo = ev.motivo ?? c.motivo;
      c.foraDesde = c.foraDesde ?? agora;
      // 401/403: aparelho removido ou recusado, não volta sozinho: avisa já.
      if (c.jaConectou && (ev.motivo === 401 || ev.motivo === 403) && !c.avisoQuedaEm) { c.avisoQuedaEm = agora; acao = 'queda'; }
      return;
    }
    c.estado = 'connecting';
  });
  if (acao === 'numero-errado') {
    try { await deps.provedor.desconectar(cfg.instanciaPessoal); } catch (e) { console.error('[conexao/desconectar]', e?.name ?? 'erro'); }
    await avisarSeguro(deps, textos.numeroErrado({ atalho: cfg.atalho, enderecoQr }));
  }
  if (acao === 'queda') await avisarSeguro(deps, textos.queda({ atalho: cfg.atalho, motivo: ev.motivo, enderecoQr }));
  if (acao === 'volta') await avisarSeguro(deps, textos.volta({ atalho: cfg.atalho, agora, fuso: cfg.fuso }));
  return acao;
}

async function avisarSeguro(deps, texto) {
  try { await deps.avisar(texto); } catch (e) { console.error('[aviso]', e?.name ?? 'erro'); }
}

async function nomeDaConversa(msg, deps) {
  const atual = deps.armazem.lerConversa(msg.chat);
  if (atual?.nome) return atual.nome;
  if (!msg.ehGrupo) return msg.deMim ? null : msg.autor;
  try { return await deps.provedor.nomeDoGrupo(deps.cfg.instanciaPessoal, msg.chat); } catch { return null; }
}

export async function processarEvento(ev, deps) {
  const { cfg, armazem } = deps;
  if (!ev || ev.instancia !== cfg.instanciaPessoal) return;
  if (ev.tipo === 'conexao') { await aplicarConexao(ev, deps); return; }
  if (ev.tipo === 'qr') { armazem.definirQr(ev.base64); return; }
  if (ev.tipo !== 'mensagens') return;
  for (const msg of ev.mensagens) {
    await armazem.gravarMensagem(msg, await nomeDaConversa(msg, deps));
    if (!msg.deMim) continue;
    const comando = lerComando(msg.texto, cfg.atalho);
    if (!comando) continue;
    const conexao = armazem.lerEstado().conexao;
    let telefone = conexao.telefone;
    if (!telefone) {
      try { telefone = await deps.provedor.telefoneDoAparelho(cfg.instanciaPessoal); } catch { telefone = null; }
      if (telefone) await armazem.mudarEstado((e) => { e.conexao.telefone = telefone; });
    }
    // Sem saber de quem é o aparelho, nada vira pedido.
    if (conexao.numeroErrado || !mesmoNumero(telefone, cfg.numeroDono)) continue;
    if (deps.agora().getTime() - Date.parse(msg.enviadaEm) > cfg.idadeMaximaMs) continue;
    await tratarComando(msg, comando, deps);
  }
}
