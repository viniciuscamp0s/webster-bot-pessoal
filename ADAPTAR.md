# Adaptar o Webster Bot Pessoal

O bot foi feito para **VPS + Evolution API + Claude Code**, mas cada peça trocável fica atrás de uma interface
pequena. Este guia é para você ou o seu agente de IA adaptar sem reescrever o resto. Depois de mudar, rode `npm test`
e escreva um teste para a peça nova.

## 1. Outro provedor de WhatsApp

Arquivo de referência: `servidor/src/provedor/evolution.mjs`. Crie `servidor/src/provedor/<nome>.mjs` com:

```js
// Evento cru do webhook do provedor -> formato neutro (ou null para ignorar)
export function lerEvento(evento) {
  // { tipo: 'mensagens', instancia, mensagens: [Mensagem] }
  // { tipo: 'conexao', instancia, estado: 'open' | 'connecting' | 'close', telefone: '5511...' | null, motivo: number | null }
  // { tipo: 'qr', instancia, base64: 'data:image/png;base64,...' }
}

export function criarProvedor({ url, chave, instanciaPessoal }) {
  return {
    enviarTexto(instancia, numero, texto),   // RECUSE instanciaPessoal (trava: o número pessoal nunca envia)
    estado(instancia),                       // 'open' | 'connecting' | 'close'
    telefoneDoAparelho(instancia),           // número do aparelho conectado, só dígitos
    qr(instancia),                           // data URI do QR, ou null
    desconectar(instancia),
    nomeDoGrupo(instancia, jid),             // nome do grupo, ou null
    baixarMidia(instancia, bruto),           // { base64, mimetype }
    prepararInstancia(instancia, { webhook }),  // usado só pelo script de instalação
  };
}
```

`Mensagem` = `{ id, chat, ehGrupo, deMim, autor, autorId, tipo: 'texto'|'imagem'|'video'|'audio'|'documento'|...,
texto, midia: { mimetype, bytes, nomeArquivo? } | null, bruto (o que baixarMidia precisa) | null, citadaId,
citadaTexto, encaminhada, enviadaEm (ISO) }`.

Aponte no `servidor/.env`: `PROVEDOR=<nome>`. Notas por provedor:

- **API oficial da Meta (Cloud API):** ela não lê o seu WhatsApp pessoal; só funciona com o atalho escrito na
  conversa com o número do bot (que vira o "número pessoal" do ponto de vista do bot: troque a regra de `deMim` por
  "mensagem recebida do `NUMERO_DONO`" em `entrada.mjs`). As respostas saem pelo mesmo número, dentro da janela de 24 h.
- **Z-API, WPPConnect, Baileys direto:** leem o pessoal como a Evolution; é só mapear o formato.

## 2. Outro agente (Codex, Gemini CLI, o seu)

Arquivo de referência: `pc/agente/claude.mjs`. Crie `pc/agente/<nome>.mjs` exportando:

```js
export async function abrir({ modo, pastaTrabalho, pastaPedido, prompt, sessionId, retomar, titulo, env }) {
  // modo: 'orca' | 'terminal' | 'fundo'. Lance erro se não abrir (o leitor avisa o dono).
  // retomar: true = o dono respondeu; continue a mesma conversa (sessionId) com o novo prompt.
}
```

Aponte no `pc/.env`: `AGENTE_ADAPTADOR=<nome>` (e `AGENTE_CMD`, se o adaptador usar). O contrato com a sessão não
muda: ela lê `triagem.md` e `pedido.md` e conta o andamento no `estado.json` da pasta do pedido (`estado`,
`entendimento`, `previsao`, `pergunta`, `mensagemAoDono`, `resumo`, `atualizadoEm`). Qualquer agente que leia arquivo
e escreva JSON serve.

## 3. Outra transcrição

`pc/transcricao.mjs`: troque `transcrever(arquivo, env) => Promise<string>` (ex.: whisper.cpp, faster-whisper, outro
serviço gratuito). Lance erro se falhar: o dono é avisado e o agente recebe o arquivo de áudio.

## 4. Tudo no PC, sem VPS

Possível, com o PC ligado o tempo todo: rode a Evolution e o servidor no Docker Desktop do PC, use `BOT_URL=http://127.0.0.1:8787`
e `WEBHOOK_INTERNO=http://bot:8787`, sem domínio nem Caddy. A página do QR fica só no PC (para abrir do celular,
exponha com um túnel seguro, como Cloudflare Tunnel ou Tailscale). PC desligado = bot fora: os avisos de queda deixam
de chegar.

## 5. Integrar ao seu sistema

O servidor é independente. Para outro destino dos pedidos (um CRM, um quadro de tarefas, um N8N), consuma as rotas do
PC (`GET /pc/pedidos`, `POST /pc/pedidos`, `GET /pc/midia`, `POST /pc/avisar`, todas com o cabeçalho `x-pc-segredo`)
de onde quiser: o leitor do PC é só um cliente delas. O formato de cada pedido está em `servidor/src/pedidos.mjs`.

## 6. Regras da sessão

`pc/triagem.md` é o que o agente segue em todo pedido. Acrescente as suas (quem são os seus clientes, onde ficam as
pastas, quais ferramentas usar para agenda e e-mail), mas mantenha as 6 regras do topo: elas são a segurança do bot.
