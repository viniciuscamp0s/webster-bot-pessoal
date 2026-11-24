// ARMAZÉM: arquivos JSON no volume do servidor, sem banco. Uma conversa por arquivo (nome = hash do id, nunca o
// número), com no máximo `janela` mensagens; o resto é apagado na hora. Pedidos, gatilhos e conexão num estado.json.
// Toda escrita passa por uma fila única (um processo só) e é atômica (arquivo temporário + rename).

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ESTADO_VAZIO = () => ({
  conexao: { estado: 'close', telefone: null, motivo: null, mudouEm: null, foraDesde: null, avisoQuedaEm: null, pcBuscouEm: null, numeroErrado: false, jaConectou: false },
  pedidos: [],
  gatilhos: {},
});

export function criarArmazem(pasta, { janela = 30 } = {}) {
  const conversas = join(pasta, 'conversas');
  mkdirSync(conversas, { recursive: true, mode: 0o700 });
  const arqEstado = join(pasta, 'estado.json');
  let seq = 0;
  let fila = Promise.resolve();
  let qr = null; // o QR fica só na memória

  const gravar = (arq, obj) => {
    const tmp = `${arq}.${process.pid}.${seq++}.tmp`;
    writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 });
    renameSync(tmp, arq);
  };
  const ler = (arq, padrao) => { try { return JSON.parse(readFileSync(arq, 'utf8')); } catch { return padrao; } };
  const arqConversa = (chat) => join(conversas, `${createHash('sha256').update(chat).digest('hex').slice(0, 32)}.json`);

  /** Executa fn sozinho (fila única de escrita). */
  function emSerie(fn) {
    const p = fila.then(fn);
    fila = p.catch(() => {});
    return p;
  }

  return {
    emSerie,
    lerEstado: () => ler(arqEstado, ESTADO_VAZIO()),
    /** Lê, muda e grava o estado dentro da fila. fn(estado) pode devolver um valor. */
    mudarEstado: (fn) => emSerie(() => {
      const estado = ler(arqEstado, ESTADO_VAZIO());
      const r = fn(estado);
      gravar(arqEstado, estado);
      return r;
    }),
    lerConversa: (chat) => ler(arqConversa(chat), null),
    /** Guarda uma mensagem (sem repetir pelo id) e poda a conversa nas `janela` mais novas. */
    gravarMensagem: (msg, nome) => emSerie(() => {
      const arq = arqConversa(msg.chat);
      const c = ler(arq, { chat: msg.chat, ehGrupo: msg.ehGrupo, nome: null, mensagens: [] });
      if (!c.nome && nome) c.nome = nome;
      if (!c.mensagens.some((m) => m.id === msg.id)) c.mensagens.push(msg);
      c.mensagens.sort((a, b) => a.enviadaEm.localeCompare(b.enviadaEm));
      if (c.mensagens.length > janela) c.mensagens = c.mensagens.slice(-janela);
      gravar(arq, c);
      return c;
    }),
    definirQr: (base64) => { qr = base64 ? { base64, em: new Date().toISOString() } : null; },
    lerQr: () => qr,
    // ---- fila de eventos do webhook (spool): grava antes de responder, processa depois, apaga no sucesso
    spool: {
      pasta: join(pasta, 'entrada'),
      guardar(bytes) {
        mkdirSync(this.pasta, { recursive: true, mode: 0o700 });
        const nome = `${String(Date.now()).padStart(13, '0')}-${String(seq++).padStart(9, '0')}.json`;
        const tmp = join(this.pasta, `${nome}.tmp`);
        writeFileSync(tmp, bytes, { mode: 0o600 });
        renameSync(tmp, join(this.pasta, nome));
        return nome;
      },
      listar() { return existsSync(this.pasta) ? readdirSync(this.pasta).filter((n) => n.endsWith('.json')).sort() : []; },
      ler(nome) { return readFileSync(join(this.pasta, nome), 'utf8'); },
      apagar(nome) { try { unlinkSync(join(this.pasta, nome)); } catch { /* já foi */ } },
      mover(nome) {
        const falhas = join(pasta, 'falhas');
        mkdirSync(falhas, { recursive: true, mode: 0o700 });
        try { renameSync(join(this.pasta, nome), join(falhas, nome)); } catch { /* já foi */ }
      },
    },
  };
}
