// TRANSCRIÇÃO DE ÁUDIO, gratuita e plugável (TRANSCRICAO no pc/.env):
//   auto     com GROQ_API_KEY: Groq (grátis, segundos) e o Whisper local de reserva; sem a chave: só o local. Padrão.
//            Para o áudio nunca sair do PC, use TRANSCRICAO=whisper.
//   whisper  só o Whisper local (pip install openai-whisper; precisa do ffmpeg). Nada sai do seu PC.
//   groq     só o Groq (camada gratuita; o áudio vai para a Groq).
//   nenhuma  não transcreve: o agente recebe o arquivo de áudio e decide.
// Para outro motor, troque transcrever() mantendo a assinatura: (arquivo, env) => Promise<string>.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function rodar(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 << 20 }, (err, out) => (err ? reject(err) : resolve(out)));
  });
}

async function whisperLocal(arquivo, env) {
  const dir = path.join(path.dirname(arquivo), '.transcricao');
  fs.mkdirSync(dir, { recursive: true });
  await rodar(env.WHISPER_CMD || 'whisper', [arquivo, '--model', env.WHISPER_MODELO || 'small', '--language', env.IDIOMA || 'pt', '--output_format', 'txt', '--output_dir', dir, '--fp16', 'False'], 10 * 60_000);
  const t = fs.readFileSync(path.join(dir, `${path.parse(arquivo).name}.txt`), 'utf8').trim();
  if (!t) throw new Error('whisper devolveu vazio');
  return t;
}

async function groq(arquivo, env) {
  if (!env.GROQ_API_KEY) throw new Error('sem GROQ_API_KEY');
  const form = new FormData();
  form.append('model', 'whisper-large-v3');
  form.append('language', env.IDIOMA || 'pt');
  form.append('file', new Blob([fs.readFileSync(arquivo)]), path.basename(arquivo));
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` }, body: form, signal: AbortSignal.timeout(60_000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || typeof j?.text !== 'string') throw new Error(`transcrição recusada (${r.status})`);
  return j.text.trim();
}

export async function transcrever(arquivo, env, motores = { groq, whisper: whisperLocal }) {
  const modo = (env.TRANSCRICAO || 'auto').toLowerCase();
  if (modo === 'nenhuma') throw new Error('transcrição desligada (TRANSCRICAO=nenhuma)');
  if (modo === 'whisper') return motores.whisper(arquivo, env);
  if (modo === 'groq') return motores.groq(arquivo, env);
  // Erro corrigido: com o Whisper local primeiro, um áudio num PC fraco segurava a rodada por muitos minutos e o
  // pedido seguinte ficava esperando.
  if (env.GROQ_API_KEY) {
    try { const t = await motores.groq(arquivo, env); if (t) return t; } catch { /* cai para o Whisper local */ }
  }
  try { return await motores.whisper(arquivo, env); } catch { throw new Error(env.GROQ_API_KEY ? 'o Groq e o Whisper local falharam' : 'sem Whisper local e sem Groq configurado'); }
}
