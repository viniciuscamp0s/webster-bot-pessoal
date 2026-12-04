// Todo texto que o bot manda ao dono. Curto, legível sozinho, sem pedir desculpa. 🌐 marca a IA.

export function hora(iso, fuso = 'America/Sao_Paulo') {
  return new Date(iso).toLocaleTimeString('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit', hour12: false });
}

export function motivoDaQueda(motivo) {
  if (motivo === 401) return 'aparelho removido ou saiu';
  if (motivo === 403) return 'recusado pelo WhatsApp';
  if ([408, 428, 440, 500].includes(motivo)) return 'queda de conexão';
  return 'sem detalhe';
}

export const textos = {
  queda: ({ atalho, motivo, enderecoQr }) =>
    `🌐 Seu WhatsApp pessoal desconectou do ${atalho} (${motivoDaQueda(motivo)}). Para reconectar, abra ${enderecoQr} e leia o QR pelo celular (Aparelhos conectados > Conectar aparelho). Até lá o ${atalho} não recebe nada.`,
  volta: ({ atalho, agora, fuso }) => `🌐 WhatsApp pessoal reconectado ao ${atalho} às ${hora(agora, fuso)}.`,
  numeroErrado: ({ atalho, enderecoQr }) =>
    `🌐 O aparelho conectado ao ${atalho} não é o seu número autorizado e foi desconectado. Abra ${enderecoQr} e conecte o aparelho certo.`,
  pcOcupado: ({ codigo, criadoEm, fuso }) =>
    `🌐 O pedido #${codigo} está na fila desde ${hora(criadoEm, fuso)}: o seu PC está ligado, mas ainda não conseguiu abri-lo. Veja o leitor.log na pasta dos pedidos.`,

  pcSemBusca: ({ codigo, criadoEm, fuso }) =>
    `🌐 O pedido #${codigo} ainda não foi buscado pelo seu PC (desde ${hora(criadoEm, fuso)}). Ele deve estar desligado ou dormindo; o pedido sai quando ele voltar.`,
  eventoPerdido: () => '🌐 Uma mensagem do WhatsApp não pôde ser processada pelo bot depois de 5 tentativas. Se você mandou um pedido e não recebeu o "Recebi", mande de novo.',
  recebido({ codigo, conversa, instrucao, temAudio, atrasoMin, pcBuscouEm, agora, pcSemBuscaMs, fuso }) {
    const l = [`🌐 Recebi #${codigo} · ${conversa}`, instrucao || 'Sem instrução: vou ler a conversa e te digo o que entendi.'];
    if (temAudio) l.push('Vou ouvir o seu áudio como instrução.');
    if (atrasoMin !== null) l.push(`Chegou com ${atrasoMin} min de atraso (o bot estava fora).`);
    if (!pcBuscouEm || Date.parse(agora) - Date.parse(pcBuscouEm) <= pcSemBuscaMs) l.push('O PC pega o pedido em até 1 minuto.');
    else l.push(`Seu PC não busca pedidos desde ${hora(pcBuscouEm, fuso)} (desligado ou dormindo): o pedido espera e sai quando ele voltar.`);
    return l.join('\n');
  },
  status(pedidos, atalho) {
    if (pedidos.length === 0) return `🌐 Não há pedidos do ${atalho} nos últimos 7 dias.`;
    return ['🌐 Pedidos dos últimos 7 dias:', ...pedidos.map((p) => `#${p.codigo} · ${p.conversa} · ${p.estado}${p.resumo ? ` · ${p.resumo}` : ''}`)].join('\n');
  },
};

export const ROTULO_DO_ESTADO = {
  triagem: 'entendendo o pedido',
  executando: 'executando',
  'esperando-voce': 'esperando a sua resposta',
  entregue: 'entregue',
  falhou: 'falhou',
  cancelado: 'cancelado',
};
