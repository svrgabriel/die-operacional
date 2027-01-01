/* Registrar QRA. Qualquer conta registra uma apreensão ou um alvo de interesse (no código e no banco, 'individuo'); quem consulta está em CONSULTA e, de verdade, nas regras do banco.
   Cada registro fica em die/registros/<id>; as fotos ficam à parte, em die/registrosFotos/<id>, e só são baixadas ao abrir. */
const CONSULTA = ['admin', 'membro'];
const TIPOS = {
  apreensao: { titulo: 'Registrar apreensão', editar: 'Editar apreensão', feito: 'Apreensão registrada' },
  individuo: { titulo: 'Registrar alvo de interesse', editar: 'Editar alvo de interesse', feito: 'Alvo de interesse registrado' },   // sem artigos e sem foto do bolso
};
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const { simples } = Registrados;
const mensagem = (e) => ({ rede: 'Sem conexão com o banco. Confira sua internet e tente de novo.', negado: 'O banco recusou. Avise o admin para conferir as regras do Firebase.', muitas: 'Muitas tentativas seguidas. Espere alguns minutos.' }[e.message] || 'Algo não respondeu como esperado. Tente de novo em instantes.');
let me = null, tipo = null, dono = null;

/* ---------- entrada ---------- */
function mostrar(tela) { for (const t of ['carregando', 'login', 'area']) $(t).hidden = t !== tela; }
function pedirLogin(aviso = '') {
  if (parent !== window && parent.sessaoAcabou) return parent.sessaoAcabou();   // dentro do Operacional, é ele que pede o login
  Auth.logout(); me = null; mostrar('login'); $('loginErro').textContent = aviso; $('user').focus();
}
async function iniciar() {
  const s = Auth.current();
  if (!s) return pedirLogin();
  try {
    const c = await Equipe.conta();
    if (!c) return pedirLogin('Esta conta não existe mais.');
    if (dono && dono !== c.mid) { limpar(); tipo = null; }   // outra conta entrou nesta mesma tela
    me = { ...s, ...c }; dono = c.mid;
  } catch (e) { console.error(e); return pedirLogin(e.message === 'sessao' ? 'Sua sessão terminou. Entre de novo.' : mensagem(e)); }
  $('quem').textContent = me.user; $('abas').hidden = !CONSULTA.includes(me.cargo);
  mostrar('area');
  if (!temAlgo() || $('abas').hidden) aba('novo');
}
$('login').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('login').querySelector('button');
  if (b.disabled) return;
  b.disabled = true; $('loginErro').textContent = '';
  try {
    if (await Auth.login($('user').value, $('pass').value.trim())) { $('pass').value = ''; await iniciar(); }
    else { $('loginErro').textContent = 'Usuário ou senha incorretos.'; $('pass').select(); }
  } catch (x) { console.error(x); $('loginErro').textContent = mensagem(x); }
  b.disabled = false;
};
$('sair').onclick = async () => { if (!await guardado() && !confirm('Sair sem salvar? O que você preencheu será perdido.')) return; limpar(); Auth.logout(); location.reload(); };

/* ---------- fotos ---------- */
const ZONAS = { rosto: { max: 1, lado: 1100 }, bolso: { max: 4, lado: 1600 } };
const fotos = { rosto: [], bolso: [] };
let ativa = 'rosto';
function ativar(z) { ativa = z; for (const k in ZONAS) $('z_' + k).classList.toggle('ativa', k === z); }
function pintarFotos(z) {
  $('z_' + z).querySelector('.fotos').replaceChildren(...fotos[z].map((src, i) => {
    const f = el('figure', 'foto'), img = el('img'), x = el('button', 'simples', 'Remover');
    img.src = src; img.alt = `${z === 'rosto' ? 'Rosto' : 'Bolso ou mochila'}, foto ${i + 1}`; x.type = 'button';
    x.onclick = () => { fotos[z].splice(i, 1); pintarFotos(z); ativar(z); };
    f.append(img, x); return f;
  }));
  mudou();
}
async function reduzir(file, lado) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Envie uma imagem PNG, JPG ou WEBP.');
  const url = URL.createObjectURL(file);
  try {
    const m = new Image(); m.src = url; await m.decode();
    const k = Math.min(1, lado / Math.max(m.naturalWidth, m.naturalHeight)), c = el('canvas');
    c.width = Math.max(1, Math.round(m.naturalWidth * k)); c.height = Math.max(1, Math.round(m.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(m, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85);
  } catch { throw new Error('Não foi possível abrir essa imagem.'); }
  finally { URL.revokeObjectURL(url); }
}
async function porFoto(z, file) {
  const { max, lado } = ZONAS[z];
  let img;
  try { img = await reduzir(file, lado); } catch (e) { return erro(z, e.message); }
  if (max > 1 && fotos[z].length >= max) return erro(z, `São no máximo ${max} fotos. Remova uma para trocar.`);
  if (max === 1) fotos[z] = [img]; else fotos[z].push(img);
  erro(z, ''); pintarFotos(z);
  ativar(z === 'rosto' && tipo === 'apreensao' && !fotos.bolso.length ? 'bolso' : z);   // a próxima foto colada costuma ser a do inventário
}
const SEM_IMAGEM = 'Não há imagem copiada. Copie uma imagem e tente de novo.';
for (const z in ZONAS) {
  const cx = $('z_' + z);
  cx.addEventListener('focusin', () => ativar(z)); cx.addEventListener('click', () => ativar(z));
  cx.addEventListener('dragover', (e) => e.preventDefault());
  cx.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) porFoto(z, f); });
  cx.querySelector('.arquivo').onclick = () => { const f = $('arquivo'); f.value = ''; f.onchange = () => f.files[0] && porFoto(z, f.files[0]); f.click(); };
  cx.querySelector('.colar').onclick = async () => {
    let itens;
    try { itens = await navigator.clipboard.read(); } catch { return erro(z, 'O navegador não liberou a área de transferência. Use Ctrl+V.'); }
    for (const i of itens) { const t = i.types.find((x) => /^image\/(png|jpeg|webp)$/.test(x)); if (t) return porFoto(z, await i.getType(t)); }
    erro(z, SEM_IMAGEM);
  };
}
document.addEventListener('paste', (e) => {
  if (!me || $('novo').hidden || $('area').hidden) return;
  const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); porFoto(ativa, f); }
  else if (!e.target.closest?.('input')) erro(ativa, SEM_IMAGEM);
});
// soltar uma imagem fora dos quadros abriria o arquivo e apagaria o formulário
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => e.preventDefault());

/* ---------- artigos: campo com sugestões, em que dá para escolher vários ---------- */
/* mudou(escolhidos): chamado a cada mudança; devolve a lista que vale */
function campoLista(id, opcoes, mudou) {
  const campo = $(id), sug = $(id + 'Sugestoes'), ul = $(id + 'Escolhidos');
  let escolhidos = [], vistos = [], marcado = -1;
  function filtrar() {
    const texto = campo.value, ps = simples(texto).split(/\s+/).filter(Boolean);
    vistos = opcoes.filter((a) => !escolhidos.includes(a) && ps.every((p) => simples(a).includes(p)));
    marcado = ps.length && vistos.length ? 0 : -1;
    sug.replaceChildren(...(vistos.length ? vistos.map((a, i) => {
      const li = el('li', '', a); li.id = id + 'Sug' + i; li.setAttribute('role', 'option');
      li.onmousedown = (e) => { e.preventDefault(); escolher(a); };
      return li;
    }) : [el('li', 'nada', 'Nenhum artigo encontrado')]));
    sug.hidden = false; campo.setAttribute('aria-expanded', 'true'); marcar();
  }
  function marcar() {
    [...sug.children].forEach((li, i) => { if (vistos.length) li.setAttribute('aria-selected', i === marcado); });
    if (marcado >= 0) { campo.setAttribute('aria-activedescendant', id + 'Sug' + marcado); $(id + 'Sug' + marcado).scrollIntoView({ block: 'nearest' }); } else campo.removeAttribute('aria-activedescendant');
  }
  function fechar() { sug.hidden = true; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); }
  const focar = () => { campo.focus(); fechar(); };   // sem abrir as sugestões, que cobririam os avisos
  function escolher(a) { escolhidos.push(a); campo.value = ''; erro(id, ''); pintar(); fechar(); }
  function pintar() {
    escolhidos = mudou(escolhidos);
    ul.replaceChildren(...escolhidos.map((a) => {
      const li = el('li', '', a), x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remover ' + a);
      x.onclick = () => { escolhidos = escolhidos.filter((k) => k !== a); pintar(); focar(); };
      li.append(x); return li;
    }));
  }
  campo.oninput = campo.onfocus = campo.onclick = filtrar; campo.onblur = fechar;
  campo.onkeydown = (e) => {
    if (e.key === 'Escape') return fechar();
    if (e.key === 'Enter') { e.preventDefault(); if (!sug.hidden && marcado >= 0) escolher(vistos[marcado]); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (sug.hidden) filtrar();
    if (vistos.length) { marcado = e.key === 'ArrowDown' ? (marcado + 1) % vistos.length : (marcado <= 0 ? vistos.length : marcado) - 1; marcar(); }
  };
  return { valores: () => escolhidos, tem: () => escolhidos.length > 0, definir: (l) => { escolhidos = [...l]; pintar(); }, pintar, focar, tirar: (a) => { escolhidos = escolhidos.filter((k) => k !== a); pintar(); }, limpar: () => { escolhidos = []; campo.value = ''; pintar(); } };
}

/* Regras de soma (NAO_SOMAM em js/artigos.js), em qualquer ordem de escolha: o que nunca soma com o roubo sai da lista, com aviso;
   o que depende de limite fica esperando a confirmação */
const numero = (a) => a.split(' - ')[0];
const somaConfirmada = new Set();   // "roubo+artigo" que passou do limite
let somaPendente = false;
function regrasDeSoma(escolhidos) {
  const avisos = [];
  const pares = () => NAO_SOMAM.flatMap((g) => (escolhidos.some((a) => numero(a) === g.roubo) ? escolhidos.filter((a) => numero(a) in g.artigos).map((a) => ({ g, a, limite: g.artigos[numero(a)], chave: g.roubo + '+' + numero(a) })) : []));
  for (const { g, a } of pares().filter((p) => !p.limite)) {
    if (!escolhidos.includes(a)) continue;
    escolhidos = escolhidos.filter((k) => k !== a);
    avisos.push(el('p', '', `${a} não entra: não pode ser somado com ${g.nome} (${g.roubo}).`));
  }
  const comLimite = pares(), valem = new Set(comLimite.map((p) => p.chave));
  for (const c of somaConfirmada) if (!valem.has(c)) somaConfirmada.delete(c);
  const perguntas = comLimite.filter((p) => !somaConfirmada.has(p.chave)).map(({ g, a, limite, chave }) => {
    const cx = el('div'), acoes = el('div', 'zona-acoes'), sim = el('button', 'simples', 'Sim, somar'), nao = el('button', 'simples', 'Não, retirar');
    sim.type = nao.type = 'button';
    sim.onclick = () => { somaConfirmada.add(chave); artigos.pintar(); artigos.focar(); };
    nao.onclick = () => { artigos.tirar(a); artigos.focar(); };
    acoes.append(sim, nao);
    cx.append(el('p', '', `${a} não soma com ${g.nome} (${g.roubo}) quando é apenas ${limite}. Foi mais que isso ou de outro tipo?`), acoes);
    return cx;
  });
  somaPendente = perguntas.length > 0;
  if (!somaPendente) erro('artigo', '');
  $('regrasArtigos').replaceChildren(...avisos, ...perguntas);
  mudou();
  return escolhidos;
}
const artigos = campoLista('artigo', ARTIGOS, regrasDeSoma);

/* ---------- itens ilícitos: texto e quantidade, um por linha ---------- */
/* No banco cada item é um texto só, com a quantidade na frente: "2x AK-47" */
const itens = (() => {
  const cx = $('itens'), MAX = 50;
  function linha() {
    const l = el('div', 'item'), t = el('input'), q = el('input'), x = el('button', 'simples', '×');
    t.maxLength = 50; t.placeholder = 'Arma, C4, droga...'; t.setAttribute('aria-label', 'Item ilícito');
    q.inputMode = 'numeric'; q.placeholder = 'Quantidade'; q.setAttribute('aria-label', 'Quantidade');
    q.oninput = () => { q.value = q.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 5); };
    x.type = 'button'; x.setAttribute('aria-label', 'Remover item');
    x.onclick = () => { l.remove(); if (!cx.children.length) linha(); $('maisItem').hidden = false; if (!itens.semNome()) erro('itens', ''); cx.lastChild.querySelector('input').focus(); mudou(); };
    t.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); q.focus(); } };
    q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); mais(); } };
    l.append(t, q, x); cx.append(l); $('maisItem').hidden = cx.children.length >= MAX;
    return t;
  }
  const ler = () => [...cx.children].map((l) => [...l.querySelectorAll('input')].map((i) => i.value.trim().replace(/\s+/g, ' ')));
  /* Se já há uma linha sem nome, vai para ela em vez de criar outra */
  function mais() { const vazia = [...cx.children].find((l) => !l.firstChild.value.trim()); (vazia ? vazia.firstChild : cx.children.length < MAX ? linha() : $('maisItem')).focus(); }
  $('maisItem').onclick = mais;
  cx.addEventListener('input', () => { if (!itens.semNome()) erro('itens', ''); });
  const limpar = () => { cx.replaceChildren(); linha(); };
  limpar();
  function definir(lista) {
    cx.replaceChildren();
    for (const item of lista) { const t = linha(), [, q, nome] = item.match(/^(?:(\d{1,5})x )?(.*)$/); t.value = nome; t.nextSibling.value = q || ''; }
    if (!lista.length) linha();
  }
  const texto = ([t, q]) => (q ? `${q}x ${t}` : t);
  return { limpar, definir, linhas: () => ler().filter(([t, q]) => t || q).map(texto), valores: () => ler().filter(([t]) => t).map(texto), tem: () => ler().some(([t, q]) => t || q),
    semNome: () => ler().some(([t, q]) => !t && q) };
})();

/* ---------- registrar ---------- */
$('rg').oninput = () => { $('rg').value = $('rg').value.replace(/\D/g, '').slice(0, 8); };
$('placa').oninput = () => { $('placa').value = simples($('placa').value).replace(/[^a-z0-9]/g, '').slice(0, 8).toUpperCase(); };
$('telefone').oninput = () => {
  const n = $('telefone').value.replace(/\D/g, '').slice(0, 6);
  $('telefone').value = n.length > 3 ? n.slice(0, 3) + '-' + n.slice(3) : n;
  if (!n || n.length === 6) erro('telefone', '');
};
/* Só no alvo de interesse: o obrigatório que falta vira N/A, ou uma imagem com interrogação, para alguém completar depois */
const { NA } = Registrados;
function fotoVazia() {
  const c = el('canvas'), x = c.getContext('2d'); c.width = c.height = 600;
  x.fillStyle = '#000'; x.fillRect(0, 0, 600, 600);
  x.fillStyle = '#d00000'; x.font = '700 380px Arial, Helvetica, sans-serif'; x.textAlign = 'center';
  const m = x.measureText('?'); x.fillText('?', 300, 300 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  return c.toDataURL('image/jpeg', .85);
}
$('completar').onclick = () => {
  const feitos = [];
  for (const [k, nome] of [['qra', 'QRA'], ['rg', 'RG']]) if (!$(k).value.trim()) { $(k).value = NA; erro(k, ''); feitos.push(nome); }
  if (!$('data').value) { dataTrocada = false; porHoje(); erro('data', ''); feitos.push('data de hoje'); }
  if (!fotos.rosto.length) { fotos.rosto = [fotoVazia()]; erro('rosto', ''); pintarFotos('rosto'); feitos.push('foto do rosto'); }
  $('completarInfo').textContent = feitos.length ? `Completado: ${feitos.join(', ')}. Confira e clique em ${editando ? 'Salvar mudanças' : 'Registrar'}.` : 'Os campos obrigatórios já estão preenchidos.';
  mudou();
};
for (const k of ['qra', 'rg']) $(k).addEventListener('focus', () => { if ($(k).value === NA) $(k).select(); });
/* A observação só aparece quando alguém pede ou quando já há uma escrita */
function mostrarObs(sim) { $('campoObs').hidden = !sim; $('maisObs').hidden = sim; }
$('maisObs').onclick = () => { mostrarObs(true); $('observacao').focus(); };
const TEXTOS = ['qra', 'rg', 'telefone', 'afiliacao', 'placa', 'modelo', 'cor', 'observacao'];
/* A data é sempre a de hoje, até alguém trocar */
const diaDe = (ms) => { const d = new Date(ms); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const hoje = () => diaDe(Date.now());
let dataTrocada = false;
function porHoje() { $('data').max = hoje(); if (!dataTrocada) $('data').value = hoje(); }
$('data').oninput = () => { dataTrocada = true; if ($('data').checkValidity()) erro('data', ''); };
/* Edição, só do admin: { id, r (como está no banco), rosto, bolso, antes (o formulário ao abrir) } */
let editando = null;
const estado = () => JSON.stringify([TEXTOS.map((k) => $(k).value.trim()), $('data').value, artigos.valores(), itens.valores(), fotos]);
const temAlgo = () => (editando ? estado() !== editando.antes : temNovo());
const temNovo = () => TEXTOS.some((k) => $(k).value.trim()) || artigos.tem() || itens.tem() || fotos.rosto.length + fotos.bolso.length > 0;
function erro(campo, texto) { $('e_' + campo).textContent = texto; const alvo = $(campo) || $('z_' + campo); if (alvo.matches('input')) alvo.setAttribute('aria-invalid', !!texto); }
for (const k of ['qra', 'rg']) $(k).addEventListener('input', () => { if ($(k).value.trim()) erro(k, ''); });
function limpar() {
  for (const k of TEXTOS) $(k).value = '';
  mostrarObs(false);
  editando = null; dataTrocada = false; porHoje(); erro('data', '');
  artigos.limpar(); itens.limpar(); fotos.rosto = []; fotos.bolso = [];
  pintarFotos('rosto'); pintarFotos('bolso'); ativar('rosto');
  clearTimeout(espera); versao++; porSalvar = false; rascunhoId = rascunhoTipo = null; $('rascunhoInfo').textContent = '';   // o rascunho guardado continua lá
}

/* ---------- rascunho ----------
   O registro novo que ainda não foi enviado fica guardado neste navegador (IndexedDB, por causa das fotos), um por conta.
   Fica fora do banco porque a mesma conta pode estar em uso por várias pessoas. */
const Rascunho = (() => {
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let banco = null;
  function abrir() {
    if (!banco) { banco = (async () => { const r = indexedDB.open('die-rascunhos', 1); r.onupgradeneeded = () => r.result.createObjectStore('registro'); return req(r); })(); banco.catch(() => { banco = null; }); }
    return banco;
  }
  const loja = async (modo) => (await abrir()).transaction('registro', modo).objectStore('registro');
  return {
    ler: async (conta) => { try { return await req((await loja('readonly')).get(conta)); } catch (e) { console.error(e); return null; } },
    async guardar(conta, r) { const l = await loja('readwrite'); l.put(r, conta); await new Promise((ok, no) => { l.transaction.oncomplete = ok; l.transaction.onerror = l.transaction.onabort = () => no(l.transaction.error); }); },
    /* Só apaga se ainda for o mesmo: outra aba pode ter guardado outro */
    async apagar(conta, id) { try { const l = await loja('readwrite'), r = await req(l.get(conta)); if (r?.id === id) await req(l.delete(conta)); } catch (e) { console.error(e); } },
  };
})();
let rascunhoId = null, rascunhoTipo = null, porSalvar = false, versao = 0, espera = null;
const retrato = () => ({ id: rascunhoId ||= hex(crypto.getRandomValues(new Uint8Array(8))), salvo: Date.now(), tipo: rascunhoTipo, textos: Object.fromEntries(TEXTOS.map((k) => [k, $(k).value])),
  data: dataTrocada ? $('data').value : '', artigos: artigos.valores(), somas: [...somaConfirmada], itens: itens.linhas(), rosto: [...fotos.rosto], bolso: [...fotos.bolso] });
function mudou() {
  if (!me || editando || !rascunhoTipo) return;
  porSalvar = true; versao++; clearTimeout(espera); espera = setTimeout(salvarRascunho, 300);
}
/* true: o que está na tela está guardado */
async function salvarRascunho() {
  clearTimeout(espera);
  if (!porSalvar) return true;
  const v = versao;
  try {
    if (temNovo()) await Rascunho.guardar(dono, retrato()); else if (rascunhoId) await Rascunho.apagar(dono, rascunhoId);
    if (v === versao) { porSalvar = false; $('rascunhoInfo').textContent = temNovo() ? 'Rascunho salvo neste navegador.' : ''; }
    return true;
  } catch (e) {
    console.error(e);
    if (v === versao) $('rascunhoInfo').textContent = 'Este navegador não guardou o rascunho. Se sair daqui, o que você preencheu será perdido.';
    return false;
  }
}
const guardado = async () => !temAlgo() || (!editando && await salvarRascunho());
$('novo').addEventListener('input', mudou);
addEventListener('pagehide', salvarRascunho);
document.addEventListener('visibilitychange', () => { if (document.hidden) salvarRascunho(); });

const nomeDe = (r) => `${r.tipo === 'individuo' ? 'Alvo de interesse' : 'Apreensão'}: ${r.textos.qra.trim() || 'sem QRA'}${r.textos.rg ? ', RG ' + r.textos.rg : ''}`;
const naTelaOuGuardado = async () => (temNovo() ? retrato() : Rascunho.ler(me.mid));
async function pintarRascunho() {
  const r = await naTelaOuGuardado(), cx = $('rascunho');
  if (!r) { cx.hidden = true; return; }
  $('rascunhoFoto').hidden = !r.rosto.length; if (r.rosto.length) $('rascunhoFoto').src = r.rosto[0]; else $('rascunhoFoto').removeAttribute('src');
  $('rascunhoNome').textContent = nomeDe(r);
  $('rascunhoQuando').textContent = 'Última mudança em ' + new Date(r.salvo).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '.';
  cx.hidden = false;
}
$('rascunhoAbrir').onclick = async () => {
  const r = await naTelaOuGuardado();
  if (!r) return pintarRascunho();
  limpar();
  for (const c of r.somas) somaConfirmada.add(c);
  artigos.definir(r.artigos.filter((a) => ARTIGOS.includes(a))); itens.definir(r.itens);
  for (const k of TEXTOS) $(k).value = r.textos[k] || '';
  if (r.data) { dataTrocada = true; $('data').value = r.data; }
  fotos.rosto = [...r.rosto]; fotos.bolso = [...r.bolso]; pintarFotos('rosto'); pintarFotos('bolso');
  rascunhoId = r.id;
  escolherTipo(r.tipo);
};
$('rascunhoFora').onclick = async () => {
  const r = await naTelaOuGuardado();
  if (r) { if (!confirm(`Descartar o rascunho (${nomeDe(r)})? Não dá para desfazer.`)) return; limpar(); await Rascunho.apagar(me.mid, r.id); }
  pintarRascunho();
};
$('novo').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('enviar');
  if (b.disabled) return;
  porHoje();
  const data = $('data').value, v = Object.fromEntries(TEXTOS.map((k) => [k, $(k).value.trim()]));
  const faltas = { qra: v.qra ? '' : tipo === 'individuo' ? 'Preencha o QRA ou o apelido.' : 'Preencha o QRA.', rg: v.rg ? '' : 'Preencha o RG.', data: !data ? 'Preencha a data.' : $('data').checkValidity() ? '' : 'Confira a data: ela não pode ser no futuro.', rosto: fotos.rosto.length ? '' : 'Coloque a foto do rosto.', bolso: fotos.bolso.length || tipo === 'individuo' ? '' : 'Coloque a foto do bolso ou da mochila.',
    artigo: !artigos.valores().length && tipo !== 'individuo' ? 'Escolha pelo menos um artigo da lista.' : tipo === 'apreensao' && somaPendente ? 'Responda à pergunta abaixo.' : '' };
  faltas.telefone = tipo === 'individuo' && v.telefone && v.telefone.length < 7 ? 'O telefone tem 6 números: 000-000.' : '';
  faltas.itens = itens.semNome() ? 'Escreva o nome do item que está só com a quantidade.' : '';
  for (const k in faltas) erro(k, faltas[k]);
  $('novoErro').textContent = '';
  const falta = Object.keys(faltas).find((k) => faltas[k]);
  if (falta) return (falta === 'itens' ? $('maisItem') : $(falta) || $('z_' + falta))[falta === 'itens' ? 'click' : 'focus']();
  b.disabled = true; b.textContent = editando ? 'Salvando...' : 'Registrando...';
  const ed = editando, id = ed ? ed.id : Date.now().toString(36) + hex(crypto.getRandomValues(new Uint8Array(6)));
  const dados = { criado: { '.sv': 'timestamp' }, por: me.mid, usuario: me.user, tipo, qra: v.qra, rg: v.rg };
  if (ed) Object.assign(dados, { criado: ed.r.criado, por: ed.r.por, usuario: ed.r.usuario, editado: { '.sv': 'timestamp' } });
  if (data !== (ed ? diaDe(ed.r.criado) : hoje())) dados.data = data;   // sem data gravada, vale o dia em que foi registrado
  const imagens = { rosto: fotos.rosto[0] };
  if (tipo === 'apreensao') { dados.artigos = artigos.valores(); imagens.bolso = fotos.bolso; }
  if (itens.valores().length) dados.itens = itens.valores();
  for (const k of ['afiliacao', 'placa', 'modelo', 'cor', 'observacao', ...(tipo === 'individuo' ? ['telefone'] : [])]) if (v[k]) dados[k] = v[k];
  try {
    const mudancas = { ['registros/' + id]: dados };
    if (!ed || JSON.stringify([imagens.rosto, imagens.bolso || []]) !== JSON.stringify([ed.rosto, ed.bolso])) mudancas['registrosFotos/' + id] = imagens;
    await Equipe.pedir('PATCH', 'die', mudancas, '&print=silent');
    Registrados.esquecer(id);
    if (ed) { limpar(); tipo = null; return voltarParaLista(id); }
    clearTimeout(espera); if (rascunhoId) Rascunho.apagar(dono, rascunhoId);
    $('feitoTxt').textContent = `${v.qra}, RG ${v.rg}.`;
    $('feitoTit').textContent = TIPOS[tipo].feito;
    limpar(); tipo = null; $('novo').hidden = true; $('feito').hidden = false; $('feitoTit').focus();
  } catch (x) {
    console.error(x);
    if (x.message === 'sessao') pedirLogin('Sua sessão terminou. Entre de novo; o que você preencheu continua aqui.');
    else $('novoErro').textContent = mensagem(x) + ' O que você preencheu continua aqui.';
  } finally { b.disabled = false; b.textContent = editando ? 'Salvar mudanças' : 'Registrar'; }
};
window.registroAberto = { guardado, limpar, editar };   // o Operacional confere antes de sair
addEventListener('beforeunload', (e) => { if (temAlgo() && (editando || porSalvar)) e.preventDefault(); });

/* ---------- editar ---------- */
/* Volta para a lista: a desta página ou a aba do Operacional. salvo: id do registro que mudou */
function voltarParaLista(salvo) {
  if (parent !== window && parent.voltarAosRegistrados) { aba('novo'); parent.voltarAosRegistrados(salvo); } else aba('lista');
}
async function editar(id) {
  await entrada;
  if (!me?.admin) return;
  if (!await guardado() && !confirm('Editar outro registro? O que você preencheu e não salvou será perdido.')) return;
  let r, f;
  try { [r, f] = await Promise.all([Equipe.pedir('GET', 'die/registros/' + id), Equipe.pedir('GET', 'die/registrosFotos/' + id)]); }
  catch (e) { console.error(e); return alert(mensagem(e)); }
  if (!r || !f) return alert('Esse registro não existe mais.');
  limpar();
  const as = Object.values(r.artigos || {});
  for (const g of NAO_SOMAM) for (const n in g.artigos) if (g.artigos[n]) somaConfirmada.add(g.roubo + '+' + n);   // o que já foi registrado não pergunta de novo
  artigos.definir(as); itens.definir(Object.values(r.itens || {}));
  for (const k of TEXTOS) $(k).value = r[k] || '';
  dataTrocada = true; $('data').value = r.data || diaDe(r.criado);
  fotos.rosto = [f.rosto]; fotos.bolso = Object.values(f.bolso || {}); pintarFotos('rosto'); pintarFotos('bolso');
  editando = { id, r, rosto: f.rosto, bolso: [...fotos.bolso] };
  escolherTipo(r.tipo);
  editando.antes = estado();
}

/* ---------- telas ---------- */
function escolherTipo(t) {   // trocar o tipo mantém o que já foi preenchido
  tipo = t; $('novo').className = t; $('qraNome').textContent = t === 'individuo' ? 'QRA ou Apelido' : 'QRA'; $('novoTit').textContent = editando ? TIPOS[t].editar : TIPOS[t].titulo; $('enviar').textContent = editando ? 'Salvar mudanças' : 'Registrar';
  for (const k of ['qra', 'rg', 'data', 'rosto', 'bolso', 'artigo', 'itens', 'telefone']) erro(k, '');
  if (!editando) { rascunhoTipo = t; mudou(); }
  mostrarObs(!!$('observacao').value); $('completarInfo').textContent = ''; $('limparCampos').hidden = !!editando;
  $('novoErro').textContent = ''; porHoje(); ativar('rosto'); aba('novo'); $('novoTit').focus();
}
for (const b of document.querySelectorAll('[data-tipo]')) b.onclick = async () => {
  const r = temNovo() ? null : await Rascunho.ler(me.mid);
  if (r) {
    if (!confirm(`Começar outro registro? O rascunho (${nomeDe(r)}) será apagado.`)) return;
    await Rascunho.apagar(me.mid, r.id);
  }
  escolherTipo(b.dataset.tipo);
};
$('voltar').onclick = () => {
  if (!editando) { tipo = null; return aba('novo'); }
  if (temAlgo() && !confirm('Voltar sem salvar? As mudanças serão perdidas.')) return;
  limpar(); tipo = null; voltarParaLista();
};

/* ---------- registrados ---------- */
const lista = Registrados.montar($('regLista'), { botao: 'simples', admin: () => me.admin, editar, confirmar: (r) => confirm(`Excluir o registro de ${r.qra}? Não dá para desfazer.`),
  falha: (e) => { if (e.message === 'sessao') pedirLogin('Sua sessão terminou. Entre de novo.'); return mensagem(e); } });
function aba(a) {
  for (const b of document.querySelectorAll('[data-aba]')) b.setAttribute('aria-pressed', b.dataset.aba === a);
  $('escolha').hidden = a !== 'novo' || !!tipo; $('novo').hidden = a !== 'novo' || !tipo; $('feito').hidden = true; $('lista').hidden = a !== 'lista';
  if (a === 'lista') lista.carregar(); else ativar(ativa);
  if (a === 'novo' && !tipo && me) pintarRascunho();
}
for (const b of document.querySelectorAll('[data-aba]')) b.onclick = () => aba(b.dataset.aba);
$('outra').onclick = () => aba('novo');
$('ajudaAbrir').onclick = () => { $('ajuda').showModal(); $('ajuda').querySelector('.ajuda-corpo').scrollTop = 0; };
$('limparCampos').onclick = () => $('limparPop').showModal();
$('limparSim').onclick = () => {
  const id = rascunhoId;
  $('limparPop').close(); limpar();
  if (id) Rascunho.apagar(dono, id);
  escolherTipo(tipo);
};
$('completarAjuda').onclick = () => $('completarPop').showModal();
for (const d of document.querySelectorAll('dialog.ajuda')) {
  d.onclick = (e) => { if (e.target === d) d.close(); };   // clique fora da janela
  for (const b of d.querySelectorAll('.ajuda-fechar')) b.onclick = () => d.close();
}

ativar('rosto'); porHoje();
const entrada = iniciar();
