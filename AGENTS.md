# Webster Bot Pessoal (instruções para agentes)

- **Pediram para instalar?** Siga [`INSTALAR.md`](INSTALAR.md), na ordem.
- **Pediram para adaptar** (outro provedor de WhatsApp, outro agente, rodar sem VPS)? Siga [`ADAPTAR.md`](ADAPTAR.md).
- O atalho é `/webster` e só muda se a pessoa pedir (variável `ATALHO` nos dois `.env`).

## Regras de quem mexe neste repositório

1. A instância pessoal **nunca envia**: a trava mora em `enviarTexto` do provedor e tem teste. Não remova.
2. Só mensagem do dono (deMim + aparelho do `NUMERO_DONO`) vira pedido.
3. Nenhum log leva conversa, nome, número, ponteiro de mídia ou segredo; segredo nunca aparece na tela.
4. Servidor sem IA e sem dependência externa (Node puro). A IA roda no PC.
5. `npm test` antes de qualquer commit.
