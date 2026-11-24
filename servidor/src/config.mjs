// Configuração do servidor, lida do ambiente (servidor/.env). Nada aqui tem valor real: tudo vem do .env.
// Falta de configuração obrigatória derruba o processo na partida, com o NOME da variável (nunca o valor).

const texto = (v) => String(v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
const digitos = (v) => texto(v).replace(/\D/g, '');

export function lerConfig(env = process.env) {
  const cfg = {
    porta: Number(texto(env.PORTA) || 8787),
    pastaDados: texto(env.PASTA_DADOS) || '/dados',
    // O atalho do bot. Padrão: /webster. Só mude se quiser outro nome (ex.: /assistente).
    atalho: texto(env.ATALHO) || '/webster',
    segredoWebhook: texto(env.SEGREDO_WEBHOOK),
    segredoPc: texto(env.SEGREDO_PC),
    chaveQr: texto(env.CHAVE_QR),
    evolutionUrl: texto(env.EVOLUTION_URL).replace(/\/+$/, ''),
    evolutionChave: texto(env.EVOLUTION_API_KEY),
    instanciaPessoal: texto(env.INSTANCIA_PESSOAL) || 'bot-pessoal-leitura',
    instanciaResposta: texto(env.INSTANCIA_RESPOSTA) || 'bot-pessoal-resposta',
    numeroDono: digitos(env.NUMERO_DONO),
    enderecoPublico: texto(env.ENDERECO_PUBLICO).replace(/\/+$/, ''),
    fuso: texto(env.FUSO) || 'America/Sao_Paulo',
    janela: 30, // mensagens guardadas por conversa (por quantidade, não por tempo)
    contexto: 20, // mensagens que vão no retrato de cada pedido
    juntarMs: 60_000, // dois pedidos na mesma conversa em menos de 1 min viram um só
    pcSemBuscaMs: 5 * 60_000, // PC sem buscar há mais que isso: o dono é avisado
    quedaAvisoMs: 3 * 60_000, // queda que não é definitiva só avisa depois de 3 min fora
    idadeMaximaMs: 48 * 3600_000, // atalho mais velho que isso (histórico) não vira pedido
  };
  return cfg;
}

export function validarConfig(cfg) {
  const faltas = [];
  if (cfg.segredoWebhook.length < 24) faltas.push('SEGREDO_WEBHOOK (mínimo 24 caracteres)');
  if (cfg.segredoPc.length < 24) faltas.push('SEGREDO_PC (mínimo 24 caracteres)');
  if (cfg.chaveQr.length < 24) faltas.push('CHAVE_QR (mínimo 24 caracteres)');
  if (cfg.segredoWebhook && cfg.segredoWebhook === cfg.segredoPc) faltas.push('SEGREDO_WEBHOOK e SEGREDO_PC precisam ser diferentes');
  if (!cfg.evolutionUrl) faltas.push('EVOLUTION_URL');
  if (!cfg.evolutionChave) faltas.push('EVOLUTION_API_KEY');
  if (!/^\d{10,15}$/.test(cfg.numeroDono)) faltas.push('NUMERO_DONO (só dígitos, com país e DDD)');
  if (cfg.instanciaPessoal === cfg.instanciaResposta) faltas.push('INSTANCIA_PESSOAL e INSTANCIA_RESPOSTA precisam ser diferentes');
  if (!/^\/[\p{L}\p{N}_-]{2,30}$/u.test(cfg.atalho)) faltas.push('ATALHO (uma barra e de 2 a 30 letras, números, _ ou -)');
  return faltas;
}
