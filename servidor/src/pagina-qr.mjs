// Página do QR: abre no celular ou no PC, renova o QR sozinha até conectar e mostra "Conectado" no fim.
// Protegida pela CHAVE_QR no fragmento da URL (#chave=...), que o navegador nunca manda ao servidor nem a log. O QR só aparece enquanto o WhatsApp pessoal está desconectado.

export function paginaQr(atalho) {
  const a = atalho.replace(/[<>&"']/g, '');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>Conectar WhatsApp</title>
<style>
:root{--fundo:#0b0d10;--cartao:#151a20;--texto:#e9eef3;--suave:#93a1ae;--ok:#3ecf8e}
@media (prefers-color-scheme: light){:root{--fundo:#f4f6f8;--cartao:#fff;--texto:#14181d;--suave:#5b6773;--ok:#15935a}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--fundo);color:var(--texto);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px}
main{background:var(--cartao);border-radius:20px;padding:28px 24px;max-width:420px;width:100%;text-align:center;box-shadow:0 10px 40px #0003}
h1{font-size:20px;margin:0 0 6px}p{color:var(--suave);margin:6px 0}img{width:100%;max-width:300px;aspect-ratio:1;border-radius:12px;background:#fff;padding:10px;margin:16px auto;display:block}
.ok{color:var(--ok);font-size:22px;font-weight:700;margin:24px 0}ol{text-align:left;color:var(--suave);padding-left:22px}
</style></head><body><main>
<h1>${a} · conectar o seu WhatsApp</h1>
<div id="area"><p>Carregando…</p></div>
<ol><li>Abra o WhatsApp no celular.</li><li>Configurações (ou ⋮) &gt; Aparelhos conectados &gt; Conectar aparelho.</li><li>Aponte a câmera para o QR acima.</li></ol>
<p>O QR se renova sozinho. O bot só lê; nunca envia nada pelo seu número.</p>
</main>
<script>
const chave=new URLSearchParams(location.hash.slice(1)).get('chave')||'';
history.replaceState(null,'',location.pathname);
const area=document.getElementById('area');
function mostrar(texto,qr,ok){
  area.replaceChildren();
  const p=document.createElement(ok?'div':'p');p.className=ok?'ok':'';p.textContent=texto;area.append(p);
  if(qr&&/^data:image\\/(png|jpeg);base64,[A-Za-z0-9+\\/=]+$/.test(qr)){const i=document.createElement('img');i.alt='QR para conectar';i.src=qr;area.append(i);}
}
async function ciclo(){
  try{
    const r=await fetch('qr/estado',{headers:{'x-chave-qr':chave},cache:'no-store'});
    if(r.status===401){mostrar('Link sem a chave certa. Use o link que o bot mandou no seu WhatsApp.');return;}
    const j=await r.json();
    if(j.estado==='open'){mostrar('✓ Conectado',null,true);return;}
    if(j.numeroErrado)mostrar('O último aparelho conectado não era o número autorizado. Conecte o aparelho certo:',j.qr);
    else mostrar(j.qr?'':'Gerando o QR…',j.qr);
  }catch(e){mostrar('Sem resposta do servidor; tentando de novo…');}
  setTimeout(ciclo,4000);
}
ciclo();
</script></body></html>`;
}
