// VIGIA: roda a cada minuto dentro do servidor. Confere a conexão do WhatsApp pessoal (queda vira aviso com o link
// do QR), avisa pedido que o PC não buscou em 5 min (ou, com o PC buscando, que não abriu em 30), reprocessa evento que falhou e limpa o que passou do prazo.

import { aplicarConexao, processarEvento } from './entrada.mjs';
import { limpar } from './pedidos.mjs';
import { textos } from './textos.mjs';

const PC_OCUPADO_MS = 30 * 60_000;

export async function rodada(deps, { processarFila }) {
  const { armazem, provedor, cfg } = deps;
  const agora = deps.agora();

  // 1. Conexão
  try {
    const estado = await provedor.estado(cfg.instanciaPessoal);
    let telefone = null;
    if (estado === 'open') telefone = await provedor.telefoneDoAparelho(cfg.instanciaPessoal).catch(() => null);
    await aplicarConexao({ estado, telefone, motivo: null }, deps);
  } catch (e) {
    if (e?.motivo === 'nao_encontrado') await aplicarConexao({ estado: 'close', telefone: null, motivo: null }, deps);
    else console.error('[vigia/conexao]', e?.name ?? 'erro');
  }

  // 2. Queda que não voltou sozinha em 3 min: avisa uma vez
  const avisarQueda = await armazem.mudarEstado((e) => {
    const c = e.conexao;
    // antes do primeiro pareamento (instalação) não há queda a avisar
    if (c.jaConectou && c.estado !== 'open' && c.foraDesde && !c.avisoQuedaEm && agora - Date.parse(c.foraDesde) >= cfg.quedaAvisoMs) {
      c.avisoQuedaEm = agora.toISOString();
      return c.motivo;
    }
    return undefined;
  });
  if (avisarQueda !== undefined) {
    const enderecoQr = `${cfg.enderecoPublico}/qr#chave=${encodeURIComponent(cfg.chaveQr)}`;
    await deps.avisar(textos.queda({ atalho: cfg.atalho, motivo: avisarQueda, enderecoQr })).catch((er) => console.error('[vigia/aviso]', er?.name ?? 'erro'));
  }

  // 3. Pedido parado na fila. PC sem buscar: avisa em 5 min. PC buscando (ocupado com um download ou um áudio longo):
  // não é "PC desligado"; só avisa, com o texto certo, se o pedido não abrir em 30 min.
  const atrasados = await armazem.mudarEstado((e) => {
    const buscou = Date.parse(e.conexao.pcBuscouEm ?? '');
    const pcVivo = Number.isFinite(buscou) && agora - buscou <= cfg.pcSemBuscaMs;
    const prazo = pcVivo ? PC_OCUPADO_MS : cfg.pcSemBuscaMs;
    const lista = e.pedidos.filter((p) => p.estado === 'pendente' && !p.avisoPcEm && agora - Date.parse(p.criadoEm) > prazo);
    for (const p of lista) p.avisoPcEm = agora.toISOString();
    return lista.map((p) => ({ codigo: p.codigo, criadoEm: p.criadoEm, pcVivo }));
  });
  for (const { pcVivo, ...p } of atrasados) await deps.avisar(textos[pcVivo ? 'pcOcupado' : 'pcSemBusca']({ ...p, fuso: cfg.fuso })).catch(() => {});

  // 4. Eventos do webhook que falharam: nova tentativa; depois de 5, vão para falhas/ e o dono é avisado
  await processarFila();

  // 5. Limpeza
  await armazem.mudarEstado((e) => limpar(e, agora));
}

const tentativas = new Map();

/** Processa os eventos guardados no disco, em ordem. Sucesso apaga; falha fica para a próxima. */
export async function reprocessarSpool(deps, { lerEvento, maxTentativas = 5 }) {
  const { spool } = deps.armazem;
  for (const nome of spool.listar()) {
    try {
      await processarEvento(lerEvento(JSON.parse(spool.ler(nome))), deps);
      spool.apagar(nome);
      tentativas.delete(nome);
    } catch (e) {
      const n = (tentativas.get(nome) ?? 0) + 1;
      tentativas.set(nome, n);
      console.error('[spool]', e?.name ?? 'erro', n);
      if (e instanceof SyntaxError || n >= maxTentativas) {
        spool.mover(nome);
        tentativas.delete(nome);
        await deps.avisar(textos.eventoPerdido()).catch(() => {});
      }
      return; // mantém a ordem: não passa à frente de um evento que falhou
    }
  }
}
