/* Registrar QRA. Qualquer conta registra uma apreensão ou um indivíduo; quem consulta está em CONSULTA e, de verdade, nas regras do banco.
   Cada registro fica em die/registros/<id>; as fotos ficam à parte, em die/registrosFotos/<id>, e só são baixadas ao abrir. */
const CONSULTA = ['admin', 'membro'];
const TIPOS = {
  apreensao: { titulo: 'Registrar apreensão', feito: 'Apreensão registrada' },
  individuo: { titulo: 'Registrar indivíduo', feito: 'Indivíduo registrado' },   // sem artigos e sem foto do bolso
};
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const { simples } = Registrados;
const mensagem = (e) => ({ rede: 'Sem conexão com o banco. Confira sua internet e tente de novo.', negado: 'O banco recusou. Avise o admin para conferir as regras do Firebase.', muitas: 'Muitas tentativas seguidas. Espere alguns minutos.' }[e.message] || 'Algo não respondeu como esperado. Tente de novo em instantes.');
let me = null, tipo = null;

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

/* ---------- artigos e itens: campos com sugestões, em que dá para escolher vários ---------- */
/* livre: aceita também o que não está nas sugestões */
function campoLista(id, opcoes, livre, max) {
  const campo = $(id), sug = $(id + 'Sugestoes'), ul = $(id + 'Escolhidos');
  let escolhidos = [], vistos = [], marcado = -1;
  const tem = (a) => escolhidos.some((k) => simples(k) === simples(a));
  function filtrar() {
    const texto = campo.value.trim().replace(/\s+/g, ' ').slice(0, 60), ps = simples(texto).split(' ').filter(Boolean);
    vistos = opcoes.filter((a) => !tem(a) && ps.every((p) => simples(a).includes(p)));
    const novo = livre && texto && !tem(texto) && !vistos.some((a) => simples(a) === simples(texto));
    if (novo) vistos.unshift(texto);   // o que foi escrito vem primeiro: Enter adiciona exatamente isso
    marcado = ps.length && vistos.length ? 0 : -1;
    sug.replaceChildren(...(vistos.length ? vistos.map((a, i) => {
      const li = el('li', '', novo && !i ? `Adicionar "${a}"` : a); li.id = id + 'Sug' + i; li.setAttribute('role', 'option');
      li.onmousedown = (e) => { e.preventDefault(); escolher(a); };
      return li;
    }) : [el('li', 'nada', livre ? 'Esse item já foi adicionado' : 'Nenhum artigo encontrado')]));
    sug.hidden = false; campo.setAttribute('aria-expanded', 'true'); marcar();
  }
  function marcar() {
    [...sug.children].forEach((li, i) => { if (vistos.length) li.setAttribute('aria-selected', i === marcado); });
    if (marcado >= 0) { campo.setAttribute('aria-activedescendant', id + 'Sug' + marcado); $(id + 'Sug' + marcado).scrollIntoView({ block: 'nearest' }); } else campo.removeAttribute('aria-activedescendant');
  }
  function fechar() { sug.hidden = true; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); }
  function escolher(a) {
    if (escolhidos.length >= max) return erro(id, `São no máximo ${max}.`);
    escolhidos.push(a); campo.value = ''; erro(id, ''); pintar(); fechar();
  }
  function pintar() {
    ul.replaceChildren(...escolhidos.map((a) => {
      const li = el('li', '', a), x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remover ' + a);
      x.onclick = () => { escolhidos = escolhidos.filter((k) => k !== a); pintar(); campo.focus(); };
      li.append(x); return li;
    }));
  }
  /* Separa por vírgula o que ficou escrito sem Enter, para não se perder */
  function soltos() { if (livre) for (const a of campo.value.split(/[,;]/)) { const x = a.trim().replace(/\s+/g, ' ').slice(0, 60); if (x && !tem(x) && escolhidos.length < max) escolhidos.push(x); } if (livre) campo.value = ''; pintar(); }
  campo.oninput = () => { if (livre && /[,;]/.test(campo.value)) { soltos(); erro(id, ''); } filtrar(); };
  campo.onfocus = campo.onclick = filtrar;
  campo.onblur = () => { if (livre && campo.value.trim()) soltos(); fechar(); };
  campo.onkeydown = (e) => {
    if (e.key === 'Escape') return fechar();
    if (e.key === 'Enter') { e.preventDefault(); if (!sug.hidden && marcado >= 0) escolher(vistos[marcado]); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (sug.hidden) filtrar();
    if (vistos.length) { marcado = e.key === 'ArrowDown' ? (marcado + 1) % vistos.length : (marcado <= 0 ? vistos.length : marcado) - 1; marcar(); }
  };
  return { valores: () => { soltos(); return escolhidos; }, tem: () => escolhidos.length > 0 || (livre && !!campo.value.trim()), limpar: () => { escolhidos = []; campo.value = ''; pintar(); } };
}
const artigos = campoLista('artigo', ARTIGOS, false, 100), itens = campoLista('item', ITENS, true, 50);

/* ---------- registrar ---------- */
$('rg').oninput = () => { $('rg').value = $('rg').value.replace(/\D/g, '').slice(0, 8); };
$('placa').oninput = () => { $('placa').value = simples($('placa').value).replace(/[^a-z0-9]/g, '').slice(0, 8).toUpperCase(); };
const TEXTOS = ['qra', 'rg', 'afTipo', 'afiliacao', 'placa', 'modelo', 'cor'];
const temAlgo = () => TEXTOS.some((k) => $(k).value.trim()) || artigos.tem() || itens.tem() || fotos.rosto.length + fotos.bolso.length > 0;
function erro(campo, texto) { $('e_' + campo).textContent = texto; const alvo = $(campo) || $('z_' + campo); if (alvo.matches('input')) alvo.setAttribute('aria-invalid', !!texto); }
for (const k of ['qra', 'rg']) $(k).addEventListener('input', () => { if ($(k).value.trim()) erro(k, ''); });
function limpar() {
  for (const k of TEXTOS) $(k).value = '';
  artigos.limpar(); itens.limpar(); fotos.rosto = []; fotos.bolso = [];
  pintarFotos('rosto'); pintarFotos('bolso'); ativar('rosto');
}
$('novo').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('enviar');
  if (b.disabled) return;
  const v = Object.fromEntries(TEXTOS.map((k) => [k, $(k).value.trim()]));
  const faltas = { qra: v.qra ? '' : 'Preencha o QRA.', rg: v.rg ? '' : 'Preencha o RG.', rosto: fotos.rosto.length ? '' : 'Coloque a foto do rosto.', bolso: fotos.bolso.length || tipo === 'individuo' ? '' : 'Coloque a foto do bolso ou da mochila.',
    artigo: !artigos.valores().length && tipo !== 'individuo' ? 'Escolha pelo menos um artigo da lista.' : '' };
  for (const k in faltas) erro(k, faltas[k]);
  $('novoErro').textContent = '';
  const falta = Object.keys(faltas).find((k) => faltas[k]);
  if (falta) return ($(falta) || $('z_' + falta)).focus();
  b.disabled = true; b.textContent = 'Registrando...';
  const id = Date.now().toString(36) + hex(crypto.getRandomValues(new Uint8Array(6)));
  const dados = { criado: { '.sv': 'timestamp' }, por: me.mid, usuario: me.user, tipo, qra: v.qra, rg: v.rg };
  const imagens = { rosto: fotos.rosto[0] };
  if (tipo === 'apreensao') { dados.artigos = artigos.valores(); imagens.bolso = fotos.bolso; }
  if (itens.valores().length) dados.itens = itens.valores();
  for (const k of ['afTipo', 'afiliacao', 'placa', 'modelo', 'cor']) if (v[k]) dados[k] = v[k];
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
window.registroAberto = { temAlgo, limpar };   // o Operacional confere antes de sair
addEventListener('beforeunload', (e) => { if (temAlgo()) e.preventDefault(); });

/* ---------- telas ---------- */
function escolherTipo(t) {   // trocar o tipo mantém o que já foi preenchido
  tipo = t; $('novo').className = t; $('novoTit').textContent = TIPOS[t].titulo;
  for (const k of ['qra', 'rg', 'rosto', 'bolso', 'artigo', 'item']) erro(k, '');
  $('novoErro').textContent = ''; ativar('rosto'); aba('novo'); $('novoTit').focus();
}
for (const b of document.querySelectorAll('[data-tipo]')) b.onclick = () => escolherTipo(b.dataset.tipo);
$('voltar').onclick = () => { tipo = null; aba('novo'); };

/* ---------- registrados ---------- */
const lista = Registrados.montar($('regLista'), { botao: 'simples', admin: () => me.admin, confirmar: (r) => confirm(`Excluir o registro de ${r.qra}? Não dá para desfazer.`),
  falha: (e) => { if (e.message === 'sessao') pedirLogin('Sua sessão terminou. Entre de novo.'); return mensagem(e); } });
function aba(a) {
  for (const b of document.querySelectorAll('[data-aba]')) b.setAttribute('aria-pressed', b.dataset.aba === a);
  $('escolha').hidden = a !== 'novo' || !!tipo; $('novo').hidden = a !== 'novo' || !tipo; $('feito').hidden = true; $('lista').hidden = a !== 'lista';
  if (a === 'lista') lista.carregar(); else ativar(ativa);
}
for (const b of document.querySelectorAll('[data-aba]')) b.onclick = () => aba(b.dataset.aba);
$('outra').onclick = () => aba('novo');

ativar('rosto');
iniciar();
