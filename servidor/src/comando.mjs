// O atalho (padrão /webster) no começo da mensagem do dono, maiúscula ou minúscula, sozinho ou com instrução.
//   /webster                      pedido sem instrução (o agente entende pela conversa)
//   /webster marque reunião ...   pedido com instrução
//   /webster status               lista os pedidos dos últimos 7 dias
//   /webster cancelar K7Q2        cancela um pedido
//   /webster aprovar K7Q2         aprova o que o agente perguntou (negar: recusa)
//   /webster #K7Q2 pode sim       responde a uma pergunta do pedido K7Q2

export const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODIGO = /^[2-9A-HJKMNP-Z]{4}$/;

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function lerComando(texto, atalho = '/webster') {
  const inicio = String(texto ?? '').trimStart();
  const prefixo = new RegExp(`^${escapar(atalho)}(?=$|\\s)`, 'iu').exec(inicio);
  if (!prefixo) return null;
  const resto = inicio.slice(prefixo[0].length).trim().slice(0, 4000);
  if (resto.toLocaleLowerCase('pt-BR') === 'status') return { tipo: 'status' };
  const acao = /^(cancelar|aprovar|negar)\s+#?(\S+)\s*$/iu.exec(resto);
  if (acao) {
    const codigo = acao[2].toUpperCase();
    if (CODIGO.test(codigo)) return { tipo: acao[1].toLowerCase(), codigo };
  }
  return { tipo: 'pedido', texto: resto };
}

/** "#K7Q2 pode sim" ou "K7Q2: pode sim" → K7Q2 (só o formato; quem confere se existe é o chamador). */
export function codigoNoComeco(texto) {
  return /^\s*#?([2-9A-HJKMNP-Z]{4})\b/i.exec(String(texto ?? ''))?.[1]?.toUpperCase() ?? null;
}
