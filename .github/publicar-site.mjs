/* Publica os dois sites no Firebase Hosting: o da DIE (https://die-bope.web.app), com a raiz do repositório,
   e o da Corregedoria (https://corregedoria-bope.web.app), com a pasta corregedoria/.
   O bot do Discord (bot/) não vai para nenhum dos dois.
   Usa a chave da conta de serviço que está no secret FIREBASE_CHAVE do GitHub (chave.mjs).
   A troca da versão no ar é o último passo: se algo falhar antes, a anterior continua valendo. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { PROJETO, parar, pedirToken } from './chave.mjs';

const API = process.env.API_TESTE || 'https://firebasehosting.googleapis.com/v1beta1';
const FORA = ['README.md', 'firebase-regras.json', 'Dockerfile'];   // não fazem parte do site; os que começam com ponto também não

const raiz = new URL('../', import.meta.url);
const todos = execFileSync('git', ['ls-files', '-z'], { cwd: raiz, encoding: 'utf8' }).split('\0')
  .filter((f) => f && !FORA.includes(f) && !f.startsWith('bot/') && !f.split('/').some((p) => p.startsWith('.')));
const PASTA = 'corregedoria/';

const autorizacao = { Authorization: `Bearer ${await pedirToken('https://www.googleapis.com/auth/firebase')}` };

async function chamar(passo, metodo, caminho, corpo) {
  const r = await fetch(`${API}/${caminho}`, {
    method: metodo,
    headers: { ...autorizacao, 'Content-Type': 'application/json' },
    body: corpo && JSON.stringify(corpo),
  });
  const texto = await r.text();
  if (!r.ok) parar(`${passo}: o Firebase recusou (${r.status}). ${texto.replace(/\s+/g, ' ')}`);
  return JSON.parse(texto);
}

const { sites = [] } = await chamar('Procurar os endereços', 'GET', `projects/${PROJETO}/sites`);

async function publicar(id, site, pasta, lista, teste) {
  if (!lista.includes(pasta + 'index.html')) parar(`Não achei o index.html de ${id}.`);
  site ||= await chamar(`Criar o endereço ${id}`, 'POST', `projects/${PROJETO}/sites?siteId=${id}`, {});   // só na primeira vez
  id = site.name.split('/').pop();
  const conteudo = new Map();   // hash do arquivo comprimido -> arquivo comprimido
  const files = {};
  for (const f of lista) {
    const gz = gzipSync(readFileSync(new URL(f.split('/').map(encodeURIComponent).join('/'), raiz)), { level: 9 });
    const hash = createHash('sha256').update(gz).digest('hex');
    conteudo.set(hash, gz);
    files['/' + f.slice(pasta.length)] = hash;
  }

  const versao = await chamar('Criar a versão', 'POST', `sites/${id}/versions`, {
    config: { headers: [{ glob: '**', headers: { 'Cache-Control': 'max-age=600' } }] },   // 10 minutos, como no GitHub Pages
  });
  const envio = await chamar('Listar os arquivos', 'POST', `${versao.name}:populateFiles`, { files });
  for (const hash of envio.uploadRequiredHashes || []) {
    const r = await fetch(`${envio.uploadUrl}/${hash}`, {
      method: 'POST',
      headers: { ...autorizacao, 'Content-Type': 'application/octet-stream' },
      body: conteudo.get(hash),
    });
    if (!r.ok) parar(`Enviar os arquivos: o Firebase recusou (${r.status}). ${(await r.text()).replace(/\s+/g, ' ')}`);
  }
  await chamar('Fechar a versão', 'PATCH', `${versao.name}?updateMask=status`, { status: 'FINALIZED' });
  await chamar('Pôr no ar', 'POST', `sites/${id}/releases?versionName=${encodeURIComponent(versao.name)}`);

  // Confere pelo endereço público. A troca pode levar alguns segundos para chegar.
  const endereco = teste || site.defaultUrl;
  const esperado = readFileSync(new URL(pasta + 'index.html', raiz), 'utf8');
  let confere = false;
  for (let i = 0; i < 6 && !confere; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, 5000));
    const r = await fetch(`${endereco}/?conferir=${Date.now()}`).catch(() => null);
    confere = !!r?.ok && await r.text() === esperado;
  }
  if (!confere) parar(`A versão foi publicada, mas ${endereco} ainda não mostra a página nova.`);
  console.log(`::notice::Site publicado em ${endereco} (${lista.length} arquivos, ${(envio.uploadRequiredHashes || []).length} enviados).`);
}

// A DIE vem primeiro: um problema no endereço da Corregedoria não segura o site dela.
await publicar(PROJETO, sites.find((s) => s.type === 'DEFAULT_SITE'), '', todos.filter((f) => !f.startsWith(PASTA)), process.env.SITE_TESTE);
const CORREGEDORIA = 'corregedoria-bope';
await publicar(CORREGEDORIA, sites.find((s) => s.name.endsWith('/' + CORREGEDORIA)), PASTA, todos.filter((f) => f.startsWith(PASTA)), process.env.SITE_TESTE_COR);
