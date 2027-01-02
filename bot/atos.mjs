/* A tabela de advertências e as imagens, a partir dos arquivos do site da Corregedoria */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SITE = new URL('../corregedoria/', import.meta.url);
export const arquivo = (f) => readFileSync(new URL(f, SITE));
export const INFRACOES = new Function(`${arquivo('js/infracoes.js')}\nreturn INFRACOES;`)();

/* Uma imagem de cada vez, para a memória não somar */
let fila = Promise.resolve();
export function desenhar(tipo, dados) {
  const vez = fila.then(() => new Promise((ok, falha) => {
    const p = spawn(process.execPath, [fileURLToPath(new URL('imagens.mjs', import.meta.url))], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 60000, env: { PATH: process.env.PATH } });
    const partes = [];
    p.stdout.on('data', (x) => partes.push(x));
    p.on('error', falha); p.stdin.on('error', () => {});   // o 'close' conta o que houve
    p.on('close', (n) => (n === 0 && partes.length ? ok(Buffer.concat(partes)) : falha(new Error(`a imagem não saiu (${n})`))));
    p.stdin.end(JSON.stringify({ tipo, dados }));
  }));
  fila = vez.catch(() => {});
  return vez;
}
