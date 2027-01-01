/* Inscrição, página do candidato: sem conta. Mostra o formulário feito pelo admin (js/inscricoes.js) enquanto o prazo está
   aberto, envia as respostas e mostra o protocolo. Quem decide se está aberta é o banco: fora do prazo ele não entrega o
   formulário nem aceita envio. O candidato só consegue ler a situação de uma inscrição, e só com o protocolo dela. */
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const quando = (ms) => { const o = { timeZone: 'America/Sao_Paulo' }, d = new Date(ms); return `${d.toLocaleDateString('pt-BR', o)} às ${d.toLocaleTimeString('pt-BR', { ...o, hour: '2-digit', minute: '2-digit' })}`; };
const formatar = (n) => n.replace(/(\d{4})(?=\d)/g, '$1-');
const SEM_BANCO = 'Não foi possível falar com o banco. Confira sua internet e tente de novo.';
const GUARDADO = 'die.protocolo';   // só o número; as respostas não ficam no navegador
const guardado = () => { try { return localStorage.getItem(GUARDADO) || ''; } catch { return ''; } };

async function ler(onde) {
  let r;
  try { r = await fetch(`${BANCO}/die/${onde}.json`, { cache: 'no-store' }); } catch { throw new Error('rede'); }
  if (r.status === 401 || r.status === 403) throw new Error('negado');
  if (!r.ok) throw new Error('rede');
  return r.json();
}
/* O formulário aberto agora, ou null se o prazo acabou */
async function aberta() { try { return await ler('inscricao'); } catch (e) { if (e.message === 'negado') return null; throw e; } }

/* ---------- formulário ---------- */
let atual = null, campos = [], envio = null, enviando = false;
const versao = (i) => JSON.stringify(i.form);

function montar(i) {
  const antes = new Map(campos.map((c) => [c.p.texto, c.valores()]));   // se o admin mudou o formulário no meio, o que já foi escrito continua
  atual = i;
  $('titulo').textContent = i.form.titulo; $('texto').textContent = i.form.texto || '';
  $('prazo').textContent = `Inscrições abertas até ${quando(i.fecha)}, horário de Brasília.`;
  campos = [];
  $('perguntas').replaceChildren(...Object.values(i.form.perguntas).map((p, n) => {
    if (p.tipo === 'bloco') return el('h2', 'bloco-tit', p.texto);
    const c = campo(p, n, antes.get(p.texto) || []); campos.push(c); return c.caixa;
  }));
}
function campo(p, n, antes) {
  const id = 'p' + n, escolha = p.tipo === 'uma' || p.tipo === 'varias';
  const caixa = el(escolha ? 'fieldset' : 'div', 'pergunta'), nome = el(escolha ? 'legend' : 'label', '', p.texto), erro = el('p', 'erro');
  if (!p.obrigatoria) nome.append(' ', el('span', '', '(opcional)'));
  erro.id = 'e_' + id; caixa.append(nome);
  let entradas;
  if (escolha) {
    entradas = Object.values(p.opcoes).map((o) => {
      const l = el('label', 'opcao'), i = el('input'); i.type = p.tipo === 'uma' ? 'radio' : 'checkbox'; i.name = id; i.value = o; i.checked = antes.includes(o);
      i.setAttribute('aria-describedby', erro.id); l.append(i, el('span', '', o)); caixa.append(l); return i;
    });
  } else {
    const i = el(p.tipo === 'longa' ? 'textarea' : 'input'); i.id = nome.htmlFor = id; i.maxLength = p.tipo === 'longa' ? 2000 : 200;
    if (p.tipo === 'longa') i.rows = 5;
    i.value = antes[0] || ''; i.setAttribute('aria-describedby', erro.id); caixa.append(i); entradas = [i];
  }
  caixa.append(erro);
  const valores = () => (escolha ? entradas.filter((i) => i.checked).map((i) => i.value) : [entradas[0].value.trim()].filter(Boolean));
  const conferir = () => {
    const falta = p.obrigatoria && !valores().length;
    erro.textContent = !falta ? '' : escolha ? 'Escolha uma opção.' : 'Responda esta pergunta.';
    for (const i of entradas) i.setAttribute('aria-invalid', falta);
    return !falta;
  };
  caixa.oninput = () => { if (erro.textContent) conferir(); };
  return { p, caixa, valores, conferir, focar: () => entradas[0].focus() };
}

const sorteio = (n, base) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => (x % base).toString(base)).join('');
$('ficha').onsubmit = async (e) => {
  e.preventDefault();
  if (enviando) return;
  const erro = (t) => { $('fichaErro').textContent = t; }, b = $('enviar');
  erro('');
  const ruins = campos.filter((c) => !c.conferir());
  if (ruins.length) { erro(ruins.length === 1 ? 'Falta responder 1 pergunta.' : `Falta responder ${ruins.length} perguntas.`); return ruins[0].focar(); }
  enviando = b.disabled = true; b.textContent = 'Enviando...';
  try {
    const agora = await aberta();
    if (!agora) return erro('As inscrições foram encerradas. A sua não foi enviada.');
    if (versao(agora) !== versao(atual)) { montar(agora); return erro('O formulário mudou enquanto você preenchia. Suas respostas foram mantidas: confira as perguntas e envie de novo.'); }
    // o mesmo protocolo e a mesma chave em uma nova tentativa: se a primeira chegou e só a resposta se perdeu, não vira outra inscrição
    envio ||= { protocolo: sorteio(12, 10), chave: sorteio(24, 16) };
    const corpo = { enviado: { '.sv': 'timestamp' }, chave: envio.chave, situacao: 'analise', respostas: campos.map((c) => ({ p: c.p.texto, r: c.valores().join('; ') })) };
    let r;
    try { r = await fetch(`${BANCO}/die/inscricoes/${envio.protocolo}.json?print=silent`, { method: 'PUT', body: JSON.stringify(corpo) }); } catch { throw new Error('rede'); }
    if (!r.ok) { if (r.status === 401 || r.status === 403) envio = null; throw new Error(r.status === 401 || r.status === 403 ? 'negado' : 'rede'); }
    concluir(envio.protocolo);
  } catch (x) {
    console.error(x); erro(x.message === 'negado' ? 'O banco não aceitou a inscrição. Tente enviar de novo.' : `${SEM_BANCO} Suas respostas continuam aqui.`);
  } finally { enviando = b.disabled = false; b.textContent = 'Enviar inscrição'; }
};
function concluir(n) {
  try { localStorage.setItem(GUARDADO, n); } catch {}
  campos = []; envio = null;
  $('protocolo').textContent = formatar(n); $('copiar').textContent = 'Copiar número';
  mostrar('feita'); $('consulta').hidden = true;
  scrollTo(0, 0); $('feitaTit').focus();
}
$('copiar').onclick = async () => {
  try { await navigator.clipboard.writeText($('protocolo').textContent); $('copiar').textContent = 'Copiado'; }
  catch { getSelection().selectAllChildren($('protocolo')); $('copiar').textContent = 'Aperte Ctrl+C para copiar'; }
};
addEventListener('beforeunload', (e) => { if (campos.some((c) => c.valores().length)) e.preventDefault(); });

/* ---------- consulta pelo protocolo ---------- */
const SITUACOES = {
  analise: ['Em análise', 'Sua inscrição foi recebida e ainda não tem resultado. Volte aqui depois.'],
  aprovada: ['Aprovada', 'Envie o seu número de protocolo no privado do Discord dos responsáveis:'],
  reprovada: ['Reprovada', 'Sua inscrição não foi aprovada desta vez.'],
};
/* A mesma lista da página de inscrição concluída */
const contatos = () => [...$('responsaveis').children].map((r) => { const c = el('span', 'contato'); c.append(...r.cloneNode(true).childNodes); return c; });
$('consultaForm').onsubmit = async (e) => {
  e.preventDefault();
  const n = $('consultaNum').value.replace(/\D/g, ''), b = $('consultaOk'), res = (...x) => $('consultaRes').replaceChildren(...x);
  if (b.disabled) return;
  if (n.length !== 12) return res('O protocolo tem 12 números. Confira e digite de novo.');
  b.disabled = true; res('Consultando...');
  try {
    const s = SITUACOES[await ler(`inscricoes/${n}/situacao`)];
    if (s) res(el('strong', '', s[0]), s[1], ...(s === SITUACOES.aprovada ? contatos() : []));
    else res('Nenhuma inscrição com esse protocolo. Confira o número.', el('span', 'duvida', 'Em caso de dúvidas, entre em contato com os responsáveis pela DIE no Discord:'), ...contatos());
  } catch (x) { console.error(x); res(SEM_BANCO); }
  b.disabled = false;
};

/* ---------- entrada ---------- */
function mostrar(qual) { for (const s of ['carregando', 'fechada', 'ficha', 'feita']) $(s).hidden = s !== qual; $('consulta').hidden = false; }
(async () => {
  if (guardado()) $('consultaNum').value = formatar(guardado());
  try {
    const i = await aberta();
    if (i) { montar(i); return mostrar('ficha'); }
    const fim = await ler('inscricao/fecha');
    $('fechadaTxt').textContent = fim ? `As inscrições foram encerradas em ${quando(fim)}, horário de Brasília.` : 'As inscrições não estão abertas no momento.';
    mostrar('fechada');
  } catch (e) { console.error(e); $('carregando').textContent = 'Não foi possível carregar a inscrição. Confira sua internet e atualize a página.'; }
})();
