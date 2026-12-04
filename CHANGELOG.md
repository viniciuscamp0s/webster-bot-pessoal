# Mudanças

## 2026-12-04

- **Corrigido:** uma rodada do leitor que morria no meio deixava a trava e os pedidos ficavam parados até ela vencer.
  Agora a trava só vale enquanto o processo que a criou está vivo; rodada viva e travada perde a vez em 20 minutos.
- **Corrigido:** aviso falso de "PC desligado" enquanto o PC baixava ou transcrevia. O leitor dá sinal de vida a cada
  minuto durante a rodada; o servidor só diz que o PC está desligado se ele parou de buscar. Com o PC buscando, um
  pedido que não abre em 30 minutos tem um aviso próprio.
- **Mudou:** em `TRANSCRICAO=auto` com `GROQ_API_KEY`, a Groq (grátis, segundos) vem primeiro e o Whisper local fica
  de reserva (até 10 minutos). Com isso o áudio vai para a Groq; para ficar só no PC, use `TRANSCRICAO=whisper`.
- Para atualizar: `git pull` no PC e na VPS, e na VPS recrie o container do bot (`docker compose up -d --build` na
  pasta `servidor/`).

## 2026-12-03

- **Corrigido:** a pergunta da sessão podia nunca chegar a você. O leitor do PC só lia o campo `pergunta`; se o
  agente gravasse em `perguntaAoDono` (texto ou `{ "pergunta", "recorte" }`), nada era enviado. Agora os três
  formatos chegam, o recorte vai junto como "Trecho" e o texto é cortado em 1.800 caracteres.
- Pedido parado esperando você sem pergunta legível agora avisa (com o motivo, se houver) e diz como retomar ou
  cancelar, em vez de ficar mudo.
- O `/webster status` mostra a pergunta pendente no resumo do pedido.
- Para atualizar: `git pull` no PC. O servidor não muda.
