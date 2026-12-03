# Mudanças

## 2026-12-03

- **Corrigido:** a pergunta da sessão podia nunca chegar a você. O leitor do PC só lia o campo `pergunta`; se o
  agente gravasse em `perguntaAoDono` (texto ou `{ "pergunta", "recorte" }`), nada era enviado. Agora os três
  formatos chegam, o recorte vai junto como "Trecho" e o texto é cortado em 1.800 caracteres.
- Pedido parado esperando você sem pergunta legível agora avisa (com o motivo, se houver) e diz como retomar ou
  cancelar, em vez de ficar mudo.
- O `/webster status` mostra a pergunta pendente no resumo do pedido.
- Para atualizar: `git pull` no PC. O servidor não muda.
