// AGENTE: Claude Code. Abre a sessão que entende e executa o pedido.
// Interface (para trocar por Codex, Gemini CLI, outro agente): exporte abrir(opcoes) com a mesma assinatura.
//   abrir({ modo, pastaTrabalho, pastaPedido, prompt, sessionId, retomar, titulo, env }) => Promise<void>
//     modo: 'orca' (aba no Orca, recomendado) | 'terminal' (janela de terminal nova) | 'fundo' (sem janela)
//     retomar: true quando a sessão já existe (resposta do dono): continua a mesma conversa pelo sessionId.
// Lança erro se não conseguir abrir: o leitor avisa o dono.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const noWindows = process.platform === 'win32';

/** Aspas de shell: PowerShell no Windows, sh no resto. */
export function citar(s) {
  const t = String(s);
  return noWindows ? `'${t.replace(/'/g, "''")}'` : `'${t.replace(/'/g, `'\\''`)}'`;
}

/** Os argumentos do claude para abrir ou retomar. */
export function argumentosDoClaude({ prompt, sessionId, retomar, pastaPedido, pastaTrabalho, env }) {
  const a = [];
  if (retomar) a.push('--resume', sessionId);
  else a.push('--session-id', sessionId);
  if (env.AGENTE_MODELO) a.push('--model', env.AGENTE_MODELO);
  if (env.AGENTE_PERMISSOES) a.push('--permission-mode', env.AGENTE_PERMISSOES);
  if (path.resolve(pastaPedido) !== path.resolve(pastaTrabalho)) a.push('--add-dir', pastaPedido);
  a.push(prompt);
  return a;
}

function comandoDeShell(cmd, args, pasta) {
  const linha = [cmd, ...args].map((x, i) => (i === 0 ? x : citar(x))).join(' ');
  return noWindows ? `Set-Location -LiteralPath ${citar(pasta)}; ${linha}` : `cd ${citar(pasta)} && ${linha}`;
}

/** Roda uma linha na shell do sistema (PowerShell no Windows, sh no resto), já com as aspas certas. */
function naShell(linha, opcoes = {}) {
  return noWindows
    ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', linha], { windowsHide: true, ...opcoes })
    : spawn('sh', ['-c', linha], opcoes);
}

function esperarFim(filho, timeoutMs) {
  return new Promise((resolve, reject) => {
    let saida = '';
    filho.stderr?.on('data', (d) => { saida += d; });
    const relogio = setTimeout(() => { filho.kill(); reject(new Error('demorou demais')); }, timeoutMs);
    filho.once('error', (e) => { clearTimeout(relogio); reject(e); });
    filho.once('close', (codigo) => { clearTimeout(relogio); codigo === 0 ? resolve() : reject(new Error(saida.trim().slice(0, 160) || `saiu com ${codigo}`)); });
  });
}

export async function abrir({ modo, pastaTrabalho, pastaPedido, prompt, sessionId, retomar, titulo, env }) {
  const cmd = env.AGENTE_CMD || 'claude';
  const args = argumentosDoClaude({ prompt, sessionId, retomar, pastaPedido, pastaTrabalho, env });

  if (modo === 'orca') {
    const orca = ['orca', 'terminal', 'create', '--worktree', env.ORCA_WORKTREE || `path:${pastaTrabalho}`, '--title', titulo, '--command', comandoDeShell(cmd, args, pastaTrabalho)]
      .map((x, i) => (i === 0 ? x : citar(x))).join(' ');
    try { await esperarFim(naShell(orca, { stdio: ['ignore', 'ignore', 'pipe'] }), 60_000); } catch (e) { throw new Error(`o Orca não abriu a aba (${e.message})`); }
    return;
  }

  if (modo === 'terminal') {
    const linha = comandoDeShell(cmd, args, pastaTrabalho);
    let filho;
    // Windows: janela nova do PowerShell com o comando codificado (sem problema de aspas em caminho com espaço)
    const codificado = Buffer.from(linha, 'utf16le').toString('base64');
    if (noWindows) filho = spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process powershell.exe -ArgumentList '-NoExit','-EncodedCommand','${codificado}'`], { detached: true, stdio: 'ignore', windowsHide: true });
    else if (process.platform === 'darwin') filho = spawn('osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(linha)}`], { detached: true, stdio: 'ignore' });
    else filho = spawn('x-terminal-emulator', ['-e', 'sh', '-c', linha], { detached: true, stdio: 'ignore' });
    await new Promise((resolve, reject) => { filho.once('error', reject); filho.once('spawn', resolve); });
    filho.unref();
    return;
  }

  // fundo: sem janela; a saída vai para sessao.log na pasta do pedido
  const log = fs.openSync(path.join(pastaPedido, 'sessao.log'), 'a');
  const filho = naShell(comandoDeShell(cmd, ['-p', ...args], pastaTrabalho), { detached: true, stdio: ['ignore', log, log] });
  await new Promise((resolve, reject) => { filho.once('error', reject); filho.once('spawn', resolve); });
  filho.unref();
}
