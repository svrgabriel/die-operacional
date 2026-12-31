/* Publica firebase-regras.json no Realtime Database.
   Usa a chave da conta de serviço que está no secret FIREBASE_CHAVE do GitHub.
   Sem dependências, para a chave não passar por código de terceiros. */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const PROJETO = 'die-bope';
const BANCO = process.env.BANCO_TESTE || 'https://die-bope-default-rtdb.firebaseio.com';
const ENDERECO = `${BANCO}/.settings/rules.json`;

function parar(texto) {
  console.log(`::error::${texto}`);
  process.exit(1);
}

function lerChave() {
  const texto = (process.env.FIREBASE_CHAVE || '').trim();
  if (!texto) parar('Falta o secret FIREBASE_CHAVE em Settings > Secrets and variables > Actions.');
  let chave;
  // O erro do JSON.parse repete parte do texto; não pode ir para o log, que é público.
  try { chave = JSON.parse(texto); } catch { parar('O secret FIREBASE_CHAVE está incompleto. Cole o conteúdo inteiro do arquivo .json, da primeira { até a última }.'); }
  if (chave?.type !== 'service_account' || !chave.private_key || !chave.client_email) {
    parar('O secret FIREBASE_CHAVE não é uma chave de conta de serviço do Firebase.');
  }
  if (chave.project_id !== PROJETO) parar(`A chave é de outro projeto do Firebase. Gere a chave no projeto ${PROJETO}.`);
  return chave;
}

async function pedirToken(chave) {
  const parte = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const corpo = parte({ alg: 'RS256', typ: 'JWT' }) + '.' + parte({
    iss: chave.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud: chave.token_uri,
    iat: agora,
    exp: agora + 600,
  });
  let assinatura;
  try { assinatura = createSign('RSA-SHA256').update(corpo).sign(chave.private_key, 'base64url'); } catch { parar('O secret FIREBASE_CHAVE está com a chave cortada. Cole o conteúdo inteiro do arquivo .json de novo.'); }
  const r = await fetch(chave.token_uri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${corpo}.${assinatura}` }),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok || !dados.access_token) parar(`O Google recusou a chave (${r.status} ${dados.error || ''}). Se ela foi apagada no Firebase, gere outra e troque o secret.`);
  return dados.access_token;
}

async function lerRegras(cabecalho) {
  const r = await fetch(ENDERECO, { headers: cabecalho });
  if (!r.ok) parar(`Não consegui ler as regras em uso (${r.status}). ${await r.text()}`);
  const texto = await r.text();
  // As regras podem ter comentários, e aí não são JSON puro.
  try { return { texto, valor: JSON.parse(texto) }; } catch { return { texto, valor: null }; }
}

const novas = readFileSync(new URL('../firebase-regras.json', import.meta.url), 'utf8');
let valorNovo;
try { valorNovo = JSON.parse(novas); } catch (e) { parar(`firebase-regras.json não é um JSON válido: ${e.message}`); }

const cabecalho = { Authorization: `Bearer ${await pedirToken(lerChave())}` };
const antes = await lerRegras(cabecalho);
if (isDeepStrictEqual(antes.valor, valorNovo)) {
  console.log('::notice::As regras do banco já são iguais às do repositório. Nada a mudar.');
  process.exit(0);
}

console.log('Regras que estavam em uso, caso seja preciso voltar:');
console.log(antes.texto);
const r = await fetch(ENDERECO, { method: 'PUT', headers: cabecalho, body: novas });
if (!r.ok) parar(`O Firebase recusou as regras (${r.status}), e as anteriores continuam valendo. ${(await r.text()).replace(/\s+/g, ' ')}`);

const depois = await lerRegras(cabecalho);
if (!isDeepStrictEqual(depois.valor, valorNovo)) parar('O Firebase aceitou, mas as regras em uso não são as do repositório.');
console.log('::notice::Regras publicadas no Firebase e conferidas.');
