/* Apaga os registros de blacklist, bate-ponto, ausências, reuniões, advertências e pedidos de tag da Corregedoria, a pedido do dono. Uso único: sai do repositório depois.
   ACAO: "ver" só conta; "apagar" copia, confere a cópia e apaga só o que copiou; "restaurar" devolve a última cópia.
   Contas e configurações ficam. bot/punidos também: por ele, o bot tira o cargo de quem teve a advertência apagada.
   A cópia fica em /copiasCorregedoria, fora das regras do banco: só a chave do Firebase lê. O log é público, então aqui só saem números. */
import { isDeepStrictEqual } from 'node:util';
import { parar, pedirToken } from './chave.mjs';

const BANCO = process.env.BANCO_TESTE || 'https://die-bope-default-rtdb.firebaseio.com', SUFIXO = process.env.BANCO_TESTE ? '?ns=demo-bope-default-rtdb' : '';
const token = process.env.BANCO_TESTE ? 'owner' : await pedirToken('https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email');
async function pedir(metodo, onde, corpo) {
  const r = await fetch(`${BANCO}/${onde}.json${SUFIXO}`, { method: metodo, headers: { Authorization: `Bearer ${token}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  if (!r.ok) parar(`O banco recusou ${metodo} (${r.status}).`);
  return r.json();
}
const ACAO = process.env.ACAO, C = 'corregedoria/', COPIAS = 'copiasCorregedoria';
// Profundidade: 1 = lugar/<id>; 2 = lugar/<conta>/<id>
const LUGARES = { blacklist: 1, pontos: 2, pontosArquivo: 1, emServico: 1, ultimo: 1, ausencias: 2, advertencias: 2, tags: 1, 'bot/tags': 1, 'bot/reunioes': 1, 'bot/ausencias': 1, 'bot/servico': 1, 'bot/zerado': 1 };
const planos = (lugar, v) => Object.entries(v || {}).flatMap(([a, x]) => (LUGARES[lugar] === 1 ? [[`${lugar}/${a}`, x]] : Object.entries(x).map(([b, y]) => [`${lugar}/${a}/${b}`, y])));
async function lerTudo() {
  const t = {};
  for (const lugar of Object.keys(LUGARES)) t[lugar] = planos(lugar, await pedir('GET', C + lugar));
  return t;
}
const contar = (t) => { for (const [lugar, l] of Object.entries(t)) console.log(`${lugar}: ${l.length}`); };

if (ACAO === 'ver') {
  const t = await lerTudo(), agora = Date.now(); contar(t);
  const q = (l, fn) => t[l].filter(([, v]) => fn(v)).length;
  console.log(`pontos abertos: ${q('pontos', (p) => !p.fim)}\nausências em análise: ${q('ausencias', (a) => a.situacao === 'analise')}\nausências com volta no futuro: ${q('ausencias', (a) => a.situacao === 'aprovada' && a.retorno > agora)}\nreuniões que ainda vão acontecer: ${q('bot/reunioes', (r) => r.quando > agora)}`);
  const horas = (l, campo) => { const h = {}; for (const [, x] of t[l]) { const d = new Date(x[campo] - 3 * 3600000).toISOString().slice(5, 13); h[d] = (h[d] || 0) + 1; } return JSON.stringify(h); };
  console.log('Por hora (Brasília)'); for (const [l, campo] of [['pontos', 'inicio'], ['advertencias', 'criado'], ['tags', 'criado'], ['ausencias', 'criado'], ['blacklist', 'criado']]) console.log(`${l}: ${horas(l, campo)}`);
  const contas = Object.values(await pedir('GET', C + 'contas') || {}), desde = Object.values(await pedir('GET', C + 'bot/desde') || {}).filter(Boolean);
  console.log(`tags em análise: ${q('tags', (x) => x.situacao === 'analise')}\npessoas com cargo de advertência dado pelo bot: ${Object.keys(await pedir('GET', C + 'bot/punidos') || {}).length}\ncontas: ${contas.length}, sem senha: ${contas.filter((c) => !c.uid && !c.excluida).length}`);
  console.log(`primeiro militar visto neste servidor: ${desde.length ? new Date(Math.min(...desde) - 3 * 3600000).toISOString().slice(5, 16) : 'nenhum'}`);
} else if (ACAO === 'apagar') {
  const t = await lerTudo(), todos = Object.values(t).flat(), id = String(Date.now()); contar(t);
  if (!todos.length) { console.log('::notice::Não há nada para apagar.'); process.exit(0); }
  // Caminhos viram chave trocando "/" por "|", que não aparece nos ids
  const copia = Object.fromEntries(todos.map(([k, v]) => [k.replaceAll('/', '|'), v]));
  await pedir('PUT', `${COPIAS}/${id}`, copia);
  if (!isDeepStrictEqual(await pedir('GET', `${COPIAS}/${id}`), copia)) parar('A cópia não ficou igual. Nada foi apagado.');
  await pedir('PATCH', C.slice(0, -1), Object.fromEntries(todos.map(([k]) => [k, null])));
  console.log(`::notice::${todos.length} itens copiados e apagados. O que sobrou:`); contar(await lerTudo());
} else if (ACAO === 'restaurar') {
  const id = Object.keys(await pedir('GET', COPIAS) || {}).sort().at(-1); if (!id) parar('Não há cópia.');
  const copia = await pedir('GET', `${COPIAS}/${id}`);
  await pedir('PATCH', C.slice(0, -1), Object.fromEntries(Object.entries(copia).map(([k, v]) => [k.replaceAll('|', '/'), v])));
  console.log(`::notice::${Object.keys(copia).length} itens devolvidos.`);
} else parar('Escolha ver, apagar ou restaurar.');
