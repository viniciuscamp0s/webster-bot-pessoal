#!/usr/bin/env node
// Cria (ou reconfigura) as duas instâncias na Evolution e liga o webhook da pessoal ao bot. Roda DENTRO do
// contêiner do bot, que já tem o .env:   docker compose exec bot node scripts/configurar-whatsapp.mjs
//
// Instância pessoal (INSTANCIA_PESSOAL): o seu número. Só leitura: sem marcar lido, sem ficar online, com grupos,
//   só o histórico recente do pareamento. O webhook manda os eventos ao bot com o cabeçalho secreto.
// Instância de resposta (INSTANCIA_RESPOSTA): o número do bot, que fala com você. Sem webhook.
// Nunca imprime chave, número ou QR: só o estado e os links das páginas.

import { lerConfig, validarConfig } from '../src/config.mjs';
import { criarProvedor } from '../src/provedor/evolution.mjs';

const cfg = lerConfig();
const faltas = validarConfig(cfg);
if (faltas.length) { console.error(`Configuração incompleta no .env: ${faltas.join('; ')}`); process.exit(2); }
// Endereço que a EVOLUTION usa para chegar ao bot (rede interna do Docker, de preferência).
const destino = (process.env.WEBHOOK_INTERNO || `http://bot:${cfg.porta}`).replace(/\/+$/, '') + '/webhook';
const p = criarProvedor({ url: cfg.evolutionUrl, chave: cfg.evolutionChave, instanciaPessoal: cfg.instanciaPessoal });

const pessoal = await p.prepararInstancia(cfg.instanciaPessoal, {
  webhook: {
    url: destino,
    headers: { 'x-webhook-segredo': cfg.segredoWebhook, 'Content-Type': 'application/json' },
    events: ['MESSAGES_UPSERT', 'MESSAGES_SET', 'CONNECTION_UPDATE', 'QRCODE_UPDATED'],
  },
});
console.log(`instância pessoal: ${pessoal.criada ? 'criada' : 'reconfigurada'}; webhook apontado para o bot`);
const resposta = await p.prepararInstancia(cfg.instanciaResposta);
console.log(`instância de resposta: ${resposta.criada ? 'criada' : 'reconfigurada'}`);

for (const [nome, inst] of [['pessoal', cfg.instanciaPessoal], ['de resposta', cfg.instanciaResposta]]) {
  const estado = await p.estado(inst).catch(() => 'close');
  console.log(`estado da instância ${nome}: ${estado}`);
}
console.log('\nPróximo passo: conecte os dois números (veja INSTALAR.md, passo "Conectar os números").');
console.log(`Página do QR do número PESSOAL: ${cfg.enderecoPublico}/qr#chave=<CHAVE_QR do .env>`);
