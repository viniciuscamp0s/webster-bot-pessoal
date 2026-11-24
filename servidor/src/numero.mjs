// Telefone do aparelho conectado x NUMERO_DONO, comparados sem depender do formato: o jid pode trazer o sufixo do
// aparelho (":12") e o celular brasileiro pode vir com ou sem o 9º dígito. Comparação errada desconectaria o
// aparelho do dono (número errado), por isso nunca é um !== cru.

export function numeroDoJid(valor) {
  if (typeof valor !== 'string') return null;
  return /^(\d{10,15})(?::\d+)?@s\.whatsapp\.net$/u.exec(valor)?.[1] ?? null;
}

function normal(numero) {
  const d = String(numero ?? '').replace(/\D/g, '');
  // Brasil: 55 + DDD + 9 + 8 dígitos ≡ 55 + DDD + 8 dígitos
  return d.replace(/^(55\d{2})9(\d{8})$/u, '$1$2');
}

export function mesmoNumero(a, b) {
  if (!a || !b) return false;
  return normal(a) === normal(b);
}
