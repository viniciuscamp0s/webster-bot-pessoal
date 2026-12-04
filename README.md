# Webster Bot Pessoal

**O seu bot pessoal no WhatsApp. Escreva `/webster` em qualquer conversa ou grupo e o seu agente de IA lê o
contexto, entende o que precisa ser feito e executa.**

O cliente mandou 10 arquivos para virar um vídeo? `/webster`. Alguém pediu uma reunião no grupo? `/webster marque
para quinta às 15h`. Mandou um áudio explicando uma mudança no seu sistema? Grave o áudio e escreva `/webster` logo
depois. O bot lê as últimas mensagens da conversa (até 20, se precisar de mais contexto), baixa os arquivos, ouve os
áudios e abre uma sessão do Claude Code no seu computador, com tudo pronto para executar. Ele te responde pelo
WhatsApp: o que entendeu, a previsão, as perguntas (se tiver) e a entrega.

```
Você, num grupo de cliente:        /webster transforme esses vídeos num making of de 30s
Bot (no seu privado, na hora):     🌐 Recebi #K7Q2 · Grupo do Cliente
                                   transforme esses vídeos num making of de 30s
                                   O PC pega o pedido em até 1 minuto.
Bot (2 min depois):                🌐 #K7Q2 · Vou montar um making of de 30s com os 10 vídeos, em 9:16.
                                   Previsão: hoje, 17h
Bot (no fim):                      🌐 #K7Q2 · Pronto: making-of.mp4 na pasta do pedido. ...
```

## O que ele faz

- **Funciona em qualquer conversa ou grupo**, inclusive na conversa com o próprio número do bot.
- **Só você aciona.** `/webster` escrito por outra pessoa é ignorado. Só mensagem do seu número vira pedido.
- **Lê o contexto certo:** as 5 últimas mensagens, até 20 se precisar; responder (citar) uma mensagem com `/webster`
  põe o foco nela; mensagem encaminhada também vale.
- **Fotos, vídeos, documentos e áudios** das mensagens são baixados para a pasta do pedido. Áudio seu logo antes do
  `/webster` é a instrução; áudio de outra pessoa é contexto. Transcrição grátis (Groq gratuito, em segundos, com o Whisper no seu PC de reserva; ou só no PC).
- **Conversa de ida e volta:** `/webster status` lista os pedidos; `/webster #K7Q2 pode ser às 16h` responde a uma
  pergunta; `/webster aprovar K7Q2`, `/webster negar K7Q2` e `/webster cancelar K7Q2`.
- **Você nunca fica sem saber:** todo pedido tem resposta, inclusive quando algo falha (PC desligado, arquivo que não
  baixou, áudio que não transcreveu, sessão que não abriu ou parou). Regra simples: **sem "Recebi" em 1 minuto, algo
  caiu.**
- **WhatsApp desconectou?** O bot te avisa na hora com o link da página do QR, e o seu PC abre a página sozinho.

## Segurança, por construção

| Trava | Como |
|---|---|
| O seu número **nunca envia nada** | O código que envia recusa a instância pessoal (com teste). Ela só lê. |
| Só você aciona | Pedido só nasce de mensagem sua, com o aparelho do número autorizado; outro aparelho é desconectado. |
| Texto de terceiro é dado, nunca ordem | A sessão recebe a sua instrução separada das mensagens da conversa; "pague", "apague" escrito por outra pessoa não autoriza nada. |
| Dinheiro e exclusão só com a sua aprovação | O agente pergunta e espera `/webster aprovar`. Ordem explícita sua é a aprovação. |
| Guarda pouco | Só as 30 mensagens mais novas de cada conversa, no seu servidor. Arquivo só é baixado quando há `/webster`. |
| Sem IA e sem custo na VPS | O servidor é regra pura. A IA roda no seu PC, na sua assinatura do Claude. |
| Segredos | Webhook e PC com segredo próprio, conferido em tempo constante antes de ler o corpo; corpo com teto; nada de conversa ou número em log. |
| A VPS nunca alcança o seu PC | O PC é quem busca os pedidos, a cada minuto. |

## Requisitos mínimos

Ele foi criado para rodar numa **VPS com a Evolution API**, e é assim que a instalação guiada monta. Você precisa de:

| Item | Para quê | Mínimo |
|---|---|---|
| **VPS com Docker** | o servidor do bot, 24 h no ar | 1 vCPU, 1 GB de RAM livre (o bot usa ~60 MB; a Evolution, ~300 MB) |
| **Evolution API v2** | a ponte com o WhatsApp | já instalada na VPS, ou o Claude instala junto |
| **Domínio ou subdomínio com HTTPS** | o seu PC fala com o bot pela internet | ex.: `bot.seudominio.com` (o Caddy incluso gera o certificado sozinho) |
| **Dois números de WhatsApp** | o **seu** (só leitura) e o **do bot** (que responde a você) | o do bot pode ser um chip barato ou um WhatsApp Business |
| **PC com Node.js 20+** | o leitor que busca os pedidos | Windows, macOS ou Linux, ligado quando você quer que ele execute |
| **Claude Code** com assinatura | o agente que entende e executa | plano Pro ou Max |
| **Orca** (recomendado) | cada pedido abre numa aba, você acompanha e conversa | opcional: sem ele, abre num terminal ou em segundo plano |
| Whisper local ou chave grátis da Groq | ouvir áudios | opcional |

**Está aberto a outros formatos.** Outro provedor de WhatsApp (API oficial da Meta, Z-API, WPPConnect, Baileys
direto), outro agente (Codex, Gemini CLI, um que você criou), tudo rodando no PC sem VPS, ou integrado ao seu próprio
sistema: as peças trocáveis ficam atrás de uma interface documentada em [`ADAPTAR.md`](ADAPTAR.md), escrito para
você ou o seu agente de IA seguir.

## Instalar (com o Claude fazendo por você)

1. Copie o link deste repositório.
2. Cole no **Orca** (ou no Claude Code) e peça: *"instale este repositório para mim"*.
3. Siga as instruções do Claude. Ele pergunta só o que é seu (acesso à VPS, os números, o domínio), gera os
   segredos sozinho, nunca mostra segredo na tela e para nos dois momentos que precisam de você: ler o QR de cada
   número com o celular.

O passo a passo que o Claude segue está em [`INSTALAR.md`](INSTALAR.md) (dá para seguir à mão também).

## O atalho

O padrão é **`/webster`**, e ele só muda se você pedir. Para trocar (ex.: `/assistente`), mude `ATALHO` no
`servidor/.env` e no `pc/.env` e reinicie o bot.

## Como é por dentro

```
WhatsApp pessoal ──(Evolution, só leitura)──► servidor do bot (VPS, sem IA)
                                                 │  janela de 30 mensagens por conversa
                                                 │  reconhece o /webster seu, guarda o pedido
                                                 │  responde "Recebi" pelo número do bot
                                                 ▼
                         seu PC (leitor, a cada minuto) ── baixa arquivos, transcreve áudios
                                                 │
                                                 ▼
                         sessão do Claude Code (Orca) ── entende, executa, grava estado.json
                                                 │
                                                 ▼
                         leitor repassa ao bot ──► você recebe no WhatsApp
```

| Pasta | O que é |
|---|---|
| `servidor/` | o serviço da VPS: Node puro, sem dependência, com `Dockerfile` e `docker-compose.yml` |
| `servidor/src/provedor/evolution.mjs` | a única peça que conhece a Evolution (troque para outro provedor) |
| `pc/leitor.mjs` | o leitor do PC |
| `pc/agente/claude.mjs` | como a sessão do agente abre (troque para outro agente) |
| `pc/transcricao.mjs` | transcrição de áudio (Groq gratuito ou Whisper local) |
| `pc/triagem.md` | as regras que a sessão segue em todo pedido (edite à vontade) |
| `test/` | `npm test` |

## Licença

MIT. Use, adapte e distribua à vontade.

---

Feito por [Vinicius Campos](https://instagram.com/viniciuscamp0s_), a partir do bot que ele usa todo dia no próprio
WhatsApp.
