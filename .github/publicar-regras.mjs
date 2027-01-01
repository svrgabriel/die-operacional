/* Publica firebase-regras.json no Realtime Database.
   Usa a chave da conta de serviço que está no secret FIREBASE_CHAVE do GitHub (chave.mjs). */
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { parar, pedirToken } from './chave.mjs';

const BANCO = process.env.BANCO_TESTE || 'https://die-bope-default-rtdb.firebaseio.com';
const ESCOPO = 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email';
const ENDERECO = `${BANCO}/.settings/rules.json`;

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

const cabecalho = { Authorization: `Bearer ${await pedirToken(ESCOPO)}` };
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
