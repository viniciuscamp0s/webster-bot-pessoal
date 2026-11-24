// TRANSCRIÇÃO DE ÁUDIO, gratuita e plugável (TRANSCRICAO no pc/.env):
//   auto     tenta o Whisper local e, se falhar, o Groq (grátis, com GROQ_API_KEY). Padrão.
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
  await rodar(env.WHISPER_CMD || 'whisper', [arquivo, '--model', env.WHISPER_MODELO || 'small', '--language', env.IDIOMA || 'pt', '--output_format', 'txt', '--output_dir', dir, '--fp16', 'False'], 15 * 60_000);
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
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` }, body: form, signal: AbortSignal.timeout(120_000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || typeof j?.text !== 'string') throw new Error(`transcrição recusada (${r.status})`);
  return j.text.trim();
}

export async function transcrever(arquivo, env) {
  const modo = (env.TRANSCRICAO || 'auto').toLowerCase();
  if (modo === 'nenhuma') throw new Error('transcrição desligada (TRANSCRICAO=nenhuma)');
  if (modo === 'whisper') return whisperLocal(arquivo, env);
  if (modo === 'groq') return groq(arquivo, env);
  try { return await whisperLocal(arquivo, env); } catch { return groq(arquivo, env).catch(() => { throw new Error('sem Whisper local e sem Groq configurado'); }); }
}
