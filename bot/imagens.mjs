/* Desenha a blacklist e a advertência com o mesmo código do site da Corregedoria (js/atos.js), para saírem iguais nos dois.
   Roda em um processo à parte, que fecha depois de cada imagem: o desenho ocupa muita memória, e no plano grátis ela é contada.
   Recebe { tipo, dados } na entrada e devolve o PNG na saída. Quem chama é desenhar(), em atos.mjs. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createCanvas, GlobalFonts, Image } from '@napi-rs/canvas';
import { arquivo } from './atos.mjs';
import { dia } from './regras.mjs';

GlobalFonts.register(arquivo('fonts/barlow-condensed-600.woff2'), 'Barlow Condensed');
GlobalFonts.register(arquivo('fonts/reenie-beanie.woff2'), 'Mao');
// Tinos e Arimo têm as mesmas medidas da Times New Roman e da Arial. Esta biblioteca não separa normal e negrito
// de uma mesma fonte, então o negrito entra com outro nome, e comNegrito() escolhe qual usar.
const pacote = createRequire(import.meta.url);
for (const nome of ['Tinos', 'Arimo']) for (const [peso, fim] of [[400, ''], [700, ' Negrito']]) {
  const f = nome.toLowerCase();
  GlobalFonts.register(readFileSync(pacote.resolve(`@fontsource/${f}/files/${f}-latin-${peso}-normal.woff2`)), nome + fim);
}
function comNegrito(tela) {
  const x = tela.getContext('2d'), { get, set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(x), 'font');
  Object.defineProperty(x, 'font', { get, set(f) { set.call(x, /^(bold|600)/.test(f) ? f.replace(/Tinos|Arimo/, '"$& Negrito"') : f); } });
  tela.getContext = () => x;
  return tela;
}

class Imagem extends Image { set src(f) { super.src = arquivo(f); } get src() { return super.src; } }
const documento = { createElement: () => comNegrito(createCanvas(1, 1)), fonts: { load: async () => {} } };
// No site, a advertência sai na fonte do computador de quem abre; aqui, sempre na Arimo.
const codigo = `${arquivo('js/infracoes.js')}\n${arquivo('js/atos.js')}`.replaceAll('"Times New Roman"', 'Tinos').replaceAll('"Segoe UI"', 'Arimo');
const Atos = new Function('document', 'Image', 'dia', `${codigo}\nreturn Atos;`)(documento, Imagem, dia);

const { tipo, dados } = JSON.parse(readFileSync(0, 'utf8'));
process.stdout.write(await (await Atos[tipo](dados)).encode('png'));
