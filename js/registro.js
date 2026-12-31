/* Registrar QRA. Qualquer conta registra uma apreensão ou um indivíduo; quem consulta está em CONSULTA e, de verdade, nas regras do banco.
   Cada registro fica em die/registros/<id>; as fotos ficam à parte, em die/registrosFotos/<id>, e só são baixadas ao abrir. */
const CONSULTA = ['admin', 'membro'];
const TIPOS = {
  apreensao: { nome: 'Apreensão', titulo: 'Registrar apreensão', feito: 'Apreensão registrada' },
  individuo: { nome: 'Indivíduo', titulo: 'Registrar indivíduo', feito: 'Indivíduo registrado' },   // sem artigos e sem foto do bolso
};
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const simples = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const mensagem = (e) => ({ rede: 'Sem conexão com o banco. Confira sua internet e tente de novo.', negado: 'O banco recusou. Avise o admin para conferir as regras do Firebase.', muitas: 'Muitas tentativas seguidas. Espere alguns minutos.' }[e.message] || 'Algo não respondeu como esperado. Tente de novo em instantes.');
let me = null, tipo = null;

/* ---------- entrada ---------- */
function mostrar(tela) { for (const t of ['carregando', 'login', 'area']) $(t).hidden = t !== tela; }
function pedirLogin(aviso = '') { Auth.logout(); me = null; mostrar('login'); $('loginErro').textContent = aviso; $('user').focus(); }
async function iniciar() {
  const s = Auth.current();
  if (!s) return pedirLogin();
  try {
    const c = await Equipe.conta();
    if (!c) return pedirLogin('Esta conta não existe mais.');
    me = { ...s, ...c };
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
$('sair').onclick = () => { if (temAlgo() && !confirm('Sair sem registrar? O que você preencheu será perdido.')) return; limpar(); Auth.logout(); location.reload(); };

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

/* ---------- artigos ---------- */
let escolhidos = [], vistos = [], marcado = -1;
function filtrar() {
  const ps = simples($('artigo').value).split(/\s+/).filter(Boolean);
  vistos = ARTIGOS.filter((a) => !escolhidos.includes(a) && ps.every((p) => simples(a).includes(p)));
  marcado = ps.length && vistos.length ? 0 : -1;
  $('sugestoes').replaceChildren(...(vistos.length ? vistos.map((a, i) => {
    const li = el('li', '', a); li.id = 'sug' + i; li.setAttribute('role', 'option');
    li.onmousedown = (e) => { e.preventDefault(); escolher(a); };
    return li;
  }) : [el('li', 'nada', 'Nenhum artigo encontrado')]));
  $('sugestoes').hidden = false; $('artigo').setAttribute('aria-expanded', 'true'); marcar();
}
function marcar() {
  [...$('sugestoes').children].forEach((li, i) => { if (vistos.length) li.setAttribute('aria-selected', i === marcado); });
  if (marcado >= 0) { $('artigo').setAttribute('aria-activedescendant', 'sug' + marcado); $('sug' + marcado).scrollIntoView({ block: 'nearest' }); } else $('artigo').removeAttribute('aria-activedescendant');
}
function fechar() { $('sugestoes').hidden = true; $('artigo').setAttribute('aria-expanded', 'false'); $('artigo').removeAttribute('aria-activedescendant'); }
function escolher(a) { escolhidos.push(a); $('artigo').value = ''; erro('artigo', ''); pintarArtigos(); fechar(); }
function pintarArtigos() {
  $('escolhidos').replaceChildren(...escolhidos.map((a) => {
    const li = el('li', '', a), x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remover ' + a);
    x.onclick = () => { escolhidos = escolhidos.filter((k) => k !== a); pintarArtigos(); $('artigo').focus(); };
    li.append(x); return li;
  }));
}
$('artigo').oninput = $('artigo').onfocus = $('artigo').onclick = filtrar;
$('artigo').onblur = fechar;
$('artigo').onkeydown = (e) => {
  if (e.key === 'Escape') return fechar();
  if (e.key === 'Enter') { e.preventDefault(); if (!$('sugestoes').hidden && marcado >= 0) escolher(vistos[marcado]); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  if ($('sugestoes').hidden) filtrar();
  if (vistos.length) { marcado = e.key === 'ArrowDown' ? (marcado + 1) % vistos.length : (marcado <= 0 ? vistos.length : marcado) - 1; marcar(); }
};

/* ---------- registrar ---------- */
$('rg').oninput = () => { $('rg').value = $('rg').value.replace(/\D/g, '').slice(0, 8); };
$('placa').oninput = () => { $('placa').value = simples($('placa').value).replace(/[^a-z0-9]/g, '').slice(0, 8).toUpperCase(); };
const TEXTOS = ['qra', 'rg', 'placa', 'modelo', 'cor'];
const temAlgo = () => TEXTOS.some((k) => $(k).value.trim()) || escolhidos.length > 0 || fotos.rosto.length + fotos.bolso.length > 0;
function erro(campo, texto) { $('e_' + campo).textContent = texto; const alvo = $(campo) || $('z_' + campo); if (alvo.matches('input')) alvo.setAttribute('aria-invalid', !!texto); }
for (const k of ['qra', 'rg']) $(k).addEventListener('input', () => { if ($(k).value.trim()) erro(k, ''); });
function limpar() {
  for (const k of [...TEXTOS, 'artigo']) $(k).value = '';
  escolhidos = []; fotos.rosto = []; fotos.bolso = [];
  pintarArtigos(); pintarFotos('rosto'); pintarFotos('bolso'); ativar('rosto');
}
$('novo').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('enviar');
  if (b.disabled) return;
  const v = Object.fromEntries(TEXTOS.map((k) => [k, $(k).value.trim()]));
  const faltas = { qra: v.qra ? '' : 'Preencha o QRA.', rg: v.rg ? '' : 'Preencha o RG.', rosto: fotos.rosto.length ? '' : 'Coloque a foto do rosto.', bolso: fotos.bolso.length || tipo === 'individuo' ? '' : 'Coloque a foto do bolso ou da mochila.',
    artigo: !escolhidos.length && tipo !== 'individuo' ? 'Escolha pelo menos um artigo da lista.' : '' };
  for (const k in faltas) erro(k, faltas[k]);
  $('novoErro').textContent = '';
  const falta = Object.keys(faltas).find((k) => faltas[k]);
  if (falta) return ($(falta) || $('z_' + falta)).focus();
  b.disabled = true; b.textContent = 'Registrando...';
  const id = Date.now().toString(36) + hex(crypto.getRandomValues(new Uint8Array(6)));
  const dados = { criado: { '.sv': 'timestamp' }, por: me.mid, usuario: me.user, tipo, qra: v.qra, rg: v.rg };
  const imagens = { rosto: fotos.rosto[0] };
  if (tipo === 'apreensao') { dados.artigos = escolhidos; imagens.bolso = fotos.bolso; }
  for (const k of ['placa', 'modelo', 'cor']) if (v[k]) dados[k] = v[k];
  try {
    await Equipe.pedir('PATCH', 'die', { ['registros/' + id]: dados, ['registrosFotos/' + id]: imagens }, '&print=silent');
    $('feitoTxt').textContent = `${v.qra}, RG ${v.rg}.`;
    $('feitoTit').textContent = TIPOS[tipo].feito;
    limpar(); tipo = null; $('novo').hidden = true; $('feito').hidden = false; $('feitoTit').focus();
  } catch (x) {
    console.error(x);
    if (x.message === 'sessao') pedirLogin('Sua sessão terminou. Entre de novo; o que você preencheu continua aqui.');
    else $('novoErro').textContent = mensagem(x) + ' O que você preencheu continua aqui.';
  }
  b.disabled = false; b.textContent = 'Registrar';
};
addEventListener('beforeunload', (e) => { if (temAlgo()) e.preventDefault(); });

/* ---------- telas ---------- */
function escolherTipo(t) {   // trocar o tipo mantém o que já foi preenchido
  tipo = t; $('novo').className = t; $('novoTit').textContent = TIPOS[t].titulo;
  for (const k of ['qra', 'rg', 'rosto', 'bolso', 'artigo']) erro(k, '');
  $('novoErro').textContent = ''; ativar('rosto'); aba('novo'); $('novoTit').focus();
}
for (const b of document.querySelectorAll('[data-tipo]')) b.onclick = () => escolherTipo(b.dataset.tipo);
$('voltar').onclick = () => { tipo = null; aba('novo'); };

/* ---------- registrados ---------- */
let registros = [], filtro = '';
function aba(a) {
  for (const b of document.querySelectorAll('[data-aba]')) b.setAttribute('aria-pressed', b.dataset.aba === a);
  $('escolha').hidden = a !== 'novo' || !!tipo; $('novo').hidden = a !== 'novo' || !tipo; $('feito').hidden = true; $('lista').hidden = a !== 'lista';
  if (a === 'lista') carregar(); else ativar(ativa);
}
for (const b of document.querySelectorAll('[data-aba]')) b.onclick = () => aba(b.dataset.aba);
$('outra').onclick = () => aba('novo');
for (const b of document.querySelectorAll('[data-filtro]')) b.onclick = () => { filtro = b.dataset.filtro; for (const x of document.querySelectorAll('[data-filtro]')) x.setAttribute('aria-pressed', x === b); pintarLista(); };
async function carregar() {
  $('listaTxt').textContent = 'Carregando...'; $('itens').replaceChildren();
  try { registros = Object.entries(await Equipe.pedir('GET', 'die/registros') || {}).map(([id, r]) => ({ id, ...r, artigos: Object.values(r.artigos || {}) })).sort((a, b) => b.criado - a.criado); }
  catch (e) { console.error(e); if (e.message === 'sessao') return pedirLogin('Sua sessão terminou. Entre de novo.'); $('listaTxt').textContent = mensagem(e); return; }
  pintarLista();
}
function pintarLista() {
  const ps = simples($('busca').value).split(/\s+/).filter(Boolean);
  const rs = registros.filter((r) => { const t = simples([r.qra, r.rg, r.placa, r.modelo, r.cor, r.usuario, ...r.artigos].join(' ')); return (!filtro || r.tipo === filtro) && ps.every((p) => t.includes(p)); });
  $('listaTxt').textContent = !registros.length ? 'Nenhum registro ainda.' : !rs.length ? 'Nada encontrado com essa busca.' : rs.length === 1 ? '1 registro' : rs.length + ' registros';
  $('itens').replaceChildren(...rs.map(linha));
}
$('busca').oninput = pintarLista;
function linha(r) {
  const d = el('details', 'registro'), s = el('summary'), quando = new Date(r.criado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  s.append(el('strong', '', r.qra), el('span', '', TIPOS[r.tipo].nome), el('span', '', 'RG ' + r.rg), el('span', '', r.artigos.join('; ')), el('span', '', quando));
  const dl = el('dl');
  for (const [t, x] of [['Artigo(s)', r.artigos.join('; ')], ['Placa', r.placa], ['Modelo', r.modelo], ['Cor', r.cor], ['Registrado por', r.usuario]]) if (x) dl.append(el('dt', '', t), el('dd', '', x));
  const fs = el('div', 'registro-fotos'); d.append(s, dl, fs);
  if (me.admin) {
    const x = el('button', 'simples', 'Excluir registro'); x.type = 'button'; d.append(x);
    x.onclick = async () => {
      if (!confirm(`Excluir o registro de ${r.qra}? Não dá para desfazer.`)) return;
      x.disabled = true;
      try { await Equipe.pedir('PATCH', 'die', { ['registros/' + r.id]: null, ['registrosFotos/' + r.id]: null }, '&print=silent'); registros = registros.filter((k) => k !== r); pintarLista(); }
      catch (e) { console.error(e); x.disabled = false; $('listaTxt').textContent = mensagem(e); }
    };
  }
  let baixou = false;
  d.ontoggle = async () => {
    if (!d.open || baixou) return;
    baixou = true; fs.textContent = 'Carregando as fotos...';
    try {
      const f = await Equipe.pedir('GET', 'die/registrosFotos/' + r.id) || {};
      fs.replaceChildren(...[[f.rosto, 'Rosto'], ...Object.values(f.bolso || {}).map((x) => [x, 'Bolso ou mochila'])].filter(([x]) => x).map(([src, t]) => { const g = el('figure'), i = el('img'); i.src = src; i.alt = `${t} de ${r.qra}`; g.append(i, el('figcaption', '', t)); return g; }));
    } catch (e) { console.error(e); baixou = false; fs.textContent = mensagem(e); }
  };
  return d;
}

ativar('rosto');
iniciar();
