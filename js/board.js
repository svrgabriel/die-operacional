const $ = (id) => document.getElementById(id);
const W = 1600, H = 1000;
const MIN = .2, MAX = 5;   // limites de tamanho dos itens
const CORES = { preto: '#2b2b2d', vermelho: '#b3202a', azul: '#1b84b8', branco: '#ffffff' };


const CAMPOS = [['nome', 'Nome'], ['rg', 'RG'], ['celular', 'Celular'], ['veiculos', 'Veículo(s)'], ['placas', 'Placas'], ['afiliacao', 'Afiliação'], ['descricao', 'Descrição']];
const novaFicha = (nome = '') => ({ ...Object.fromEntries(CAMPOS.map(([k]) => [k, ''])), nome });

let me = null;
let ids = [];            // ordem das investigações
let cases = {};          // id -> { id, criado, items, links }
let icons = [];          // ícones enviados: { id, nome, img }
let cur = null;          // investigação aberta
let sel = null;          // { item } ou { link }
let mode = null;         // null | 'linha' | 'reta' | 'caneta'
let from = null;         // primeiro alfinete da linha
let penColor = CORES.vermelho;
let scale = 1, zoom = 1;
let history = [];
let busy = false;        // arrastando, desenhando ou editando texto

/* ---------- utilidades ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3500);
}

/* Janela simples. fields: [{id,label,type}]. Resolve com os valores ou null. */
function ask({ title, text, corpo, fields = [], ok = 'Confirmar', nao = 'Cancelar', danger }) {
  return new Promise((done) => {
    const d = $('dlg'), f = $('dlgForm');
    f.replaceChildren(el('h3', '', title));
    if (text) f.append(el('p', '', text));
    if (corpo) f.append(corpo);
    for (const x of fields) {
      const l = el('label', '', x.label); l.htmlFor = 'f_' + x.id;
      const i = el('input'); i.id = 'f_' + x.id; i.type = x.type || 'text'; i.required = !x.optional; i.autocomplete = x.type === 'password' ? 'new-password' : 'off';
      if (x.max) i.maxLength = x.max;
      f.append(l, i);
    }
    const row = el('div', 'two');
    const no = el('button', 'btn', nao); no.type = 'button'; no.onclick = () => d.close('');
    const yes = el('button', 'btn ' + (danger ? 'danger' : 'red'), ok); yes.value = 'ok';
    row.append(no, yes); f.append(row);
    d.returnValue = '';
    d.onclose = () => done(d.returnValue === 'ok' ? Object.fromEntries(fields.map((x) => [x.id, $('f_' + x.id).value.trim()])) : null);
    d.showModal();
  });
}

/* ---------- armazenamento ---------- */
let saveTimer;
function save() { if (!cur || !Equipe.podeEditar(cur.id)) return; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); }
function flush() {
  if (!saveTimer) return;
  clearTimeout(saveTimer); saveTimer = null;
  if (cur) { Equipe.salvar('investigacoes', cur.id); renderCases(); Relatorios.quadroMudou(true); }
}
addEventListener('pagehide', flush);
addEventListener('beforeunload', (e) => {   // fechar com mudança a caminho: o navegador pergunta antes
  flush(); Relatorios.flush(); Mapas.flush();
  if (Equipe.pendente()) { Equipe.enviar(); e.preventDefault(); }
});

function snapshot() {
  history.push({ items: cur.items.map((i) => ({ ...i })), links: cur.links.map((l) => ({ ...l })) });
  if (history.length > 40) history.shift();
}
function undo() {
  const h = history.pop();
  if (!h) return;
  Object.assign(cur, h); sel = null; from = null; render(); save();
}

/* Aceita só o formato esperado: um arquivo importado pode vir de qualquer lugar. */
function clean(raw, daEquipe) {
  if (!raw || !Array.isArray(raw.items)) return null;
  const num = (v, d, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : d);
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const id = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);
  const items = [];
  let title = false;
  for (const r of raw.items) {
    if (!r || !id(r.id) || !['title', 'photo', 'note', 'art', 'icon', 'draw', 'pin'].includes(r.type)) continue;
    if (r.type === 'title') { if (title) continue; title = true; }
    const i = { id: r.id, type: r.type, x: num(r.x, W / 2, 0, W), y: num(r.y, H / 2, 0, H), s: num(r.s, 1, MIN, MAX), rot: num(r.rot, 0, -180, 180), color: hex(r.color, CORES.preto) };
    if (Number.isFinite(r.o)) i.o = r.o;
    if (r.esp && podeEspelhar(i)) i.esp = true;
    if (typeof r.text === 'string') i.text = r.text.slice(0, 2000);
    if (typeof r.img !== 'string') { /* sem imagem */ } else if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.img) || (daEquipe && Equipe.REF.test(r.img))) i.img = r.img;
    if (r.type === 'icon') { if (!i.img) continue; if (r.avulsa) i.avulsa = true; if (r.semDescricao) i.semDescricao = true; }
    if (r.type === 'art') { if (!Object.hasOwn(ART, r.art)) continue; i.art = r.art; }
    if (r.type === 'draw') { if (typeof r.d !== 'string' || !/^[MQL\d\s.,-]+$/.test(r.d)) continue; i.d = r.d; i.w = num(r.w, 10, 1, W); i.h = num(r.h, 10, 1, H); }
    if (r.type === 'photo') {
      i.vitima = !!r.vitima; i.fita = r.fita === 'c' ? 'c' : 'ab';
      for (const f of ['ficha', 'guardada']) if (r[f] && typeof r[f] === 'object') {   // guardada: ficha escondida pelo botão
        i[f] = novaFicha();
        for (const [k] of CAMPOS) if (typeof r[f][k] === 'string') i[f][k] = r[f][k].slice(0, 2000);
      }
      const a = r.av || {};
      i.av = { g: a.g === 'f' ? 'f' : 'm', pele: hex(a.pele, PELES[0]), cabelo: hex(a.cabelo, CABELOS[0]), roupa: hex(a.roupa, ROUPAS[0]) };
    }
    if (r.type === 'pin' && id(r.on)) { i.on = r.on; i.lx = num(r.lx, 0, -W, W); i.ly = num(r.ly, 0, -W, W); }
    items.push(i);
  }
  if (!title) items.unshift(make('title', W / 2, 80, { text: 'Investigação' }));
  const has = new Set(items.map((i) => i.id)), pins = new Set(items.filter((i) => i.type === 'pin').map((i) => i.id));
  for (const i of items) if (i.on && !has.has(i.on)) delete i.on;
  const links = (Array.isArray(raw.links) ? raw.links : []).filter((l) => l && id(l.id) && pins.has(l.a) && pins.has(l.b) && l.a !== l.b).map(({ id, a, b, s, o }) => ({ id, a, b, s: num(s, 1, MIN, MAX), ...(Number.isFinite(o) && { o }) }));
  return { id: id(raw.id) || uid(), items, links };
}

const make = (type, x, y, extra) => ({ id: uid(), type, x, y, s: 1, rot: 0, color: CORES.preto, ...extra });
const nameOf = (c) => c.items.find((i) => i.type === 'title')?.text.trim().replace(/\s+/g, ' ') || 'Sem título';

const newCase = (name) => ({ id: uid(), links: [], items: [make('title', W / 2, 92, { text: name })] });

/* Fotos de suspeito feitas antes da ficha existir ganham os campos; a legenda vira o Nome.
   O topo da foto e os alfinetes presos nela ficam onde estavam. */
function addFichas(c) {
  let mudou = false;
  for (const i of c.items) {
    if (i.type !== 'photo' || i.vitima || i.ficha || i.guardada) continue;
    const presos = c.items.filter((p) => p.on === i.id).map((p) => [p, pos(p, c)]);
    const alturaAntes = 283 * i.s, texto = (i.text || '').trim(), a = i.rot * Math.PI / 180;
    i.ficha = novaFicha(texto === 'Nome' ? '' : texto);
    i.s = Math.max(MIN, i.s * .9);
    const altura = 450 * i.s, d = (altura - alturaAntes) / 2;
    i.x -= Math.sin(a) * d;
    i.y = Math.max(altura / 2, Math.min(i.y + Math.cos(a) * d, H - altura / 2 - 10));
    if (altura > H) i.y = H / 2;
    for (const [p, w] of presos) Object.assign(p, toLocal(i, w.x, w.y));
    mudou = true;
  }
  return mudou;
}

/* ---------- geometria ---------- */
const byId = (id, c = cur) => c.items.find((i) => i.id === id);
function toLocal(i, x, y) {
  const a = -i.rot * Math.PI / 180, dx = (x - i.x) / i.s, dy = (y - i.y) / i.s;
  return { lx: dx * Math.cos(a) - dy * Math.sin(a), ly: dx * Math.sin(a) + dy * Math.cos(a) };
}
function pos(i, c = cur) {
  const h = i.on && byId(i.on, c);
  if (!h) return { x: i.x, y: i.y };
  const a = h.rot * Math.PI / 180;
  return { x: h.x + (i.lx * Math.cos(a) - i.ly * Math.sin(a)) * h.s, y: h.y + (i.lx * Math.sin(a) + i.ly * Math.cos(a)) * h.s };
}
function boardPoint(e) {
  const r = $('board').getBoundingClientRect();
  return { x: clamp((e.clientX - r.left) / scale, 0, W), y: clamp((e.clientY - r.top) / scale, 0, H) };
}
function attach(pin, x, y) {
  delete pin.on; delete pin.lx; delete pin.ly;
  Object.assign(pin, { x, y });
  const r = $('board').getBoundingClientRect();
  const host = document.elementsFromPoint(r.left + x * scale, r.top + y * scale)
    .map((n) => n.closest('#board .item')).find((n) => n && ['photo', 'icon', 'art'].includes(byId(n.dataset.id)?.type) && !n.classList.contains('stroke'));
  if (host) { pin.on = host.dataset.id; Object.assign(pin, toLocal(byId(pin.on), x, y)); }
}

/* ---------- desenho do quadro ---------- */
/* Espelhar inverte só a figura: ficha e descrição continuam legíveis */
const podeEspelhar = (i) => ['photo', 'icon', 'art', 'draw'].includes(i?.type);
function place(n, i, c) {
  const p = pos(i, c);
  n.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%) rotate(${i.rot}deg) scale(${i.s})`;
  n.style.setProperty('--k', 1 / i.s);   // mantém as alças do mesmo tamanho
}
const VAZIA = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';   // enquanto a imagem não chega
function picture(src) { const m = el('img'); m.src = src.startsWith('ref:') ? VAZIA : src; m.alt = ''; m.draggable = false; return m; }
/* A imagem só tem tamanho depois de carregar: guarda a medida para a moldura já nascer certa */
const medidas = new Map();
function loosePicture(i) {
  const m = picture(i.img), key = (i.avulsa ? 'a' : 'i') + i.img, d = medidas.get(key);
  if (d) { m.style.width = d[0] + 'px'; m.style.height = d[1] + 'px'; }
  else m.onload = () => { if (!m.offsetWidth || i.img.startsWith('ref:')) return; medidas.set(key, [m.offsetWidth, m.offsetHeight]); if (!busy) syncSelection(); };
  return m;
}
function fromMarkup(svg) { const t = el('template'); t.innerHTML = svg; return t.content.firstElementChild; }

function fichaNode(i) {
  const f = el('div', 'ficha');
  for (const [k, nome] of CAMPOS) {
    const row = el('div', 'campo'), v = el('div', 'txt', i.ficha[k] || '');
    row.dataset.campo = k; v.style.color = i.color;
    row.append(el('span', '', nome + ':'), v); f.append(row);
  }
  return f;
}

/* Muda o conteúdo de um item sem deixar o topo dele (nem os alfinetes presos) sair do lugar */
function keepTop(i, fn) {
  const h = () => $('board').querySelector(`.item[data-id="${i.id}"]`).offsetHeight;
  const before = h();
  fn(); render();
  const d = (h() - before) / 2, a = i.rot * Math.PI / 180;
  if (!d) return;
  i.x -= Math.sin(a) * d * i.s; i.y += Math.cos(a) * d * i.s;
  for (const p of cur.items) if (p.on === i.id) p.ly -= d;
  moveNodes();
}

function node(i, c) {
  const n = el('div', 'item ' + i.type);
  n.dataset.id = i.id;
  const txt = () => { const t = el('div', 'txt', i.text || ''); t.style.color = i.color; return t; };
  if (i.type === 'photo') {
    n.classList.add('polaroid'); n.classList.toggle('vitima', !!i.vitima);
    const ph = el('div', 'photo');
    ph.append(i.img ? picture(i.img) : fromMarkup(i.vitima ? CHALK : avatarSVG(i.av)));
    n.classList.toggle('com-ficha', !!i.ficha);
    n.append(ph, i.ficha ? fichaNode(i) : txt(), ...[...i.fita].map((f) => el('span', 'tape ' + f)));
  } else if (i.type === 'note') n.append(txt());
  else if (i.type === 'title') {
    n.append(txt(), fromMarkup('<svg viewBox="0 0 600 18" preserveAspectRatio="none"><path d="M4 13Q180 6 596 4L594 9Q240 9 5 17Z" fill="currentColor"/></svg>'));
    n.style.color = i.color;
  } else if (i.type === 'icon') { n.classList.toggle('avulsa', !!i.avulsa); n.append(loosePicture(i)); if (i.avulsa && !i.semDescricao) n.append(txt()); n.classList.toggle('sem-descricao', !!i.semDescricao); }
  else if (i.type === 'art') {
    const a = ART[i.art];
    n.classList.add(a.stroke ? 'stroke' : 'solid');
    n.style.color = i.color;
    n.append(fromMarkup(`<svg width="${a.w}" height="${a.h}" viewBox="0 0 ${a.w} ${a.h}">${a.svg}${a.hit ? `<path class="hit" d="${a.hit}"/>` : ''}</svg>`));
  } else if (i.type === 'draw') {
    n.classList.add('art', 'stroke');
    const s = svgEl('svg', { width: i.w, height: i.h, viewBox: `0 0 ${i.w} ${i.h}` });
    s.append(svgEl('path', { d: i.d, fill: 'none', stroke: i.color, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }), svgEl('path', { d: i.d, class: 'hit' }));
    n.append(s);
  }
  if (i.esp) n.querySelector('.photo>*, img, svg')?.classList.add('espelho');
  place(n, i, c);
  return n;
}

function drawStrings(svg, c) {
  svg.replaceChildren();
  const used = new Map();   // alfinete -> grossura da linha
  const line = (a, b, dx, dy, attrs) => svg.append(svgEl('line', { x1: a.x + dx, y1: a.y + dy, x2: b.x + dx, y2: b.y + dy, ...attrs }));
  for (const l of c.links) {
    const a = pos(byId(l.a, c), c), b = pos(byId(l.b, c), c), g = l.s || 1;
    for (const k of [l.a, l.b]) used.set(k, Math.max(g, used.get(k) || 0));
    line(a, b, 5, 9, { stroke: '#4d5d6655', 'stroke-width': 4 * g });
    line(a, b, 0, 0, { stroke: '#b02a33', 'stroke-width': 4.5 * g });
    line(a, b, 0, 0, { stroke: '#dc7a80', 'stroke-width': g, 'stroke-dasharray': '7 4' });
    line(a, b, 0, 0, { class: 'hit' + (sel?.link === l.id ? ' sel' : ''), 'data-link': l.id });
  }
  for (const [id, g] of used) {
    const p = pos(byId(id, c), c);
    svg.append(svgEl('path', { d: `M${p.x} ${p.y + 8}q-16 22 -4 34t2 32M${p.x + 2} ${p.y + 8}q24 14 12 30t14 28`, fill: 'none', stroke: '#b02a33', 'stroke-width': 3.5 * g, 'stroke-linecap': 'round' }));
  }
}

function paint(root, c) {
  const strings = svgEl('svg', { class: 'strings', viewBox: `0 0 ${W} ${H}` });
  drawStrings(strings, c);
  const pins = c.items.filter((i) => i.type === 'pin');
  root.replaceChildren(...c.items.filter((i) => i.type !== 'pin').map((i) => node(i, c)), strings, ...pins.map((i) => node(i, c)));
}

function render() {
  paint($('board'), cur);
  syncSelection();
}

function moveNodes() {   // atualiza posições sem recriar os elementos
  for (const n of $('board').querySelectorAll('.item')) place(n, byId(n.dataset.id), cur);
  drawStrings($('board').querySelector('.strings'), cur);
}

function boardCopy(c) {   // cópia do quadro sem nada selecionado
  const bd = el('span', 'board'), keep = sel;
  sel = null; paint(bd, c); sel = keep;
  return bd;
}
function miniBoard(c, k) {
  const m = el('span', 'mini'), bd = boardCopy(c);
  bd.style.transform = `scale(${k})`;
  m.append(bd);
  return m;
}

/* Quadro inteiro como imagem: o navegador desenha a cópia dentro de um SVG com o CSS, as fontes e a cortiça embutidos */
async function boardCanvas(c, k = 1) {   // k: 2 dobra a resolução
  const dataURL = async (url) => { const b = await (await fetch(url)).blob(); return new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }); };
  const href = document.querySelector('link[rel=stylesheet]').href;
  let css = await (await fetch(href)).text();
  for (const [all, u] of css.matchAll(/url\((\.\.\/(?:fonts|img)\/[^)]+)\)/g)) css = css.replace(all, `url(${await dataURL(new URL(u, href))})`);
  await Equipe.resolver(c);
  const bd = boardCopy(c);
  bd.style.display = 'block';
  const xml = `<svg xmlns="${NS}" width="${W * k}" height="${H * k}" viewBox="0 0 ${W} ${H}"><style><![CDATA[${css}]]></style><foreignObject width="${W}" height="${H}">${new XMLSerializer().serializeToString(bd)}</foreignObject></svg>`;
  const m = new Image();
  m.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  await m.decode();
  await new Promise((ok) => setTimeout(ok, 150));   // fontes e fotos embutidas terminam de carregar
  const t = el('canvas'); t.width = W * k; t.height = H * k;
  t.getContext('2d').drawImage(m, 0, 0, t.width, t.height);
  return t;
}

/* Parte do quadro que tem conteúdo, com uma folga em volta */
async function boardContent(c) {
  const bd = boardCopy(c), caixa = el('div');
  caixa.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden';
  bd.style.display = 'block'; caixa.append(bd); document.body.append(caixa);
  try {
    await document.fonts.ready;
    await Promise.all([...bd.querySelectorAll('img')].map((m) => m.decode().catch(() => {})));
    const o = bd.getBoundingClientRect(), comLinha = new Set(c.links.flatMap((l) => [l.a, l.b]));
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const n of bd.querySelectorAll('.item, .tape')) {
      const r = n.getBoundingClientRect(), pontas = comLinha.has(n.dataset.id) ? 70 : 0;   // fios soltos abaixo do alfinete
      x0 = Math.min(x0, r.left - o.left); y0 = Math.min(y0, r.top - o.top); x1 = Math.max(x1, r.right - o.left); y1 = Math.max(y1, r.bottom - o.top + pontas);
    }
    x0 = Math.max(0, Math.floor(x0 - 30)); y0 = Math.max(0, Math.floor(y0 - 30)); x1 = Math.min(W, Math.ceil(x1 + 30)); y1 = Math.min(H, Math.ceil(y1 + 30));
    return x1 - x0 > 50 && y1 - y0 > 50 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: W, h: H };
  } finally { caixa.remove(); }
}

/* Imagem do quadro para os relatórios: aproximada no conteúdo e com o dobro da resolução, para dar para ler */
async function boardImage(c) {
  const k = 2, a = await boardContent(c), t = await boardCanvas(c, k), r = el('canvas');
  r.width = a.w * k; r.height = a.h * k;
  r.getContext('2d').drawImage(t, -a.x * k, -a.y * k);
  return { img: r.toDataURL('image/jpeg', .9), area: [a.x, a.y, a.w, a.h] };
}

function renderCases() {
  $('cases').replaceChildren(...proprias().map((id) => {
    const c = cases[id];
    const b = el('button', 'case' + (c === cur ? ' on' : '')); b.type = 'button'; b.title = nameOf(c);
    b.setAttribute('aria-pressed', c === cur);
    b.append(miniBoard(c, .078), el('span', 'name', nameOf(c)));
    b.onclick = () => openCase(id);
    return b;
  }));
}

const proprias = () => ids.filter((id) => Equipe.espaco(id) === 'proprio');
function openCase(id) {
  flush();
  cur = cases[id]; sel = null; from = null; history = [];
  if (!fora) sessionStorage.setItem('die.aberta', id);
  setMode(null); render(); renderCases();
}

/* ---------- seleção ---------- */
const selected = () => (sel?.item ? byId(sel.item) : null);
const isFoto = (i) => i?.type === 'photo' || !!i?.avulsa;
const hasText = (i) => ['note', 'title', 'photo'].includes(i.type) || (!!i.avulsa && !i.semDescricao);
const hasColor = (i) => hasText(i) || i.type === 'draw' || (i.type === 'art' && ART[i.art].stroke);

function select(s) { sel = s; syncSelection(); }
function syncSelection() {
  const i = selected();
  if (sel?.item && !i) sel = null;
  for (const n of $('board').querySelectorAll('.item')) {
    n.classList.toggle('sel', n.dataset.id === sel?.item);
    n.classList.toggle('from', n.dataset.id === from);
  }
  // moldura por cima de tudo, para as alças nunca ficarem cobertas por outro item
  $('board').querySelector('.box')?.remove();
  if (i && !mode) {
    const n = $('board').querySelector('.item.sel'), box = el('div', 'item sel box' + (i.avulsa ? ' solta' : ''));
    box.dataset.id = i.id; box.style.width = n.offsetWidth + 'px'; box.style.height = n.offsetHeight + 'px';
    for (const k of i.type === 'pin' ? ['se'] : ['nw', 'ne', 'sw', 'se']) box.append(el('span', 'grip ' + k));
    if (isFoto(i)) { const b = el('button', 'swap', 'Trocar foto'); b.type = 'button'; b.onclick = () => swapPhoto(i.id); box.append(b); }
    place(box, i, cur); $('board').append(box);
  }
  for (const n of $('board').querySelectorAll('.strings .hit')) n.classList.toggle('sel', n.dataset.link === sel?.link);
  const free = i && i.type !== 'pin';
  const link = sel?.link && cur.links.find((l) => l.id === sel.link);
  $('size').disabled = !i && !link; $('rot').disabled = !free;
  $('size').value = ((i || link)?.s || 1) * 100;
  $('rot').value = free ? i.rot : 0;
  $('editText').disabled = !(i && hasText(i));
  $('swapPhoto').disabled = !isFoto(i);
  $('espelhar').disabled = !podeEspelhar(i); $('espelhar').setAttribute('aria-pressed', !!i?.esp);
  $('fichaBtn').disabled = !isFoto(i);
  $('fichaBtn').textContent = i?.avulsa ? (i.semDescricao ? 'Pôr descrição' : 'Tirar descrição') : i?.ficha ? 'Tirar ficha' : 'Pôr ficha';
  $('toFront').disabled = $('toBack').disabled = !free;
  $('dup').disabled = !free || i.type === 'title';
  $('del').disabled = !sel || i?.type === 'title';
  $('undo').disabled = !history.length;
  const c = mode === 'caneta' || mode === 'reta' ? penColor : i && hasColor(i) ? i.color : null;
  for (const b of $('colors').children) { b.classList.toggle('on', b.dataset.c === c); b.disabled = c == null; b.setAttribute('aria-pressed', b.dataset.c === c); }
}

function change(fn) { snapshot(); fn(); render(); save(); }

function removeSelected() {
  if (!sel || selected()?.type === 'title') return;
  change(() => {
    if (sel.link) cur.links = cur.links.filter((l) => l.id !== sel.link);
    else {
      const gone = new Set([sel.item, ...cur.items.filter((i) => i.on === sel.item).map((i) => i.id)]);
      cur.items = cur.items.filter((i) => !gone.has(i.id));
      cur.links = cur.links.filter((l) => !gone.has(l.a) && !gone.has(l.b));
    }
    sel = null;
  });
}

function duplicate() {
  const i = selected();
  if (!i || i.type === 'title' || i.type === 'pin') return;
  change(() => {
    const n = { ...i, id: uid(), x: clamp(i.x + 40, 0, W), y: clamp(i.y + 40, 0, H) };
    cur.items.push(n); sel = { item: n.id };
  });
}

/* ---------- edição de texto direto no quadro ---------- */
function editText(id, campo) {
  const i = byId(id);
  if (!i || !hasText(i)) return;
  if (i.ficha) campo ||= 'nome'; else campo = null;
  select({ item: id });
  const t = $('board').querySelector(`.item[data-id="${id}"] ${campo ? `[data-campo="${campo}"] ` : ''}.txt`);
  const next = (d) => { const k = CAMPOS[CAMPOS.findIndex(([c]) => c === campo) + d]; t.blur(); if (k) editText(id, k[0]); };
  busy = true;
  $('board').querySelector('.box')?.remove();
  t.classList.add('editing'); t.contentEditable = 'true'; t.focus({ preventScroll: true });
  getSelection().selectAllChildren(t);
  t.onpaste = (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); };
  t.onkeydown = (e) => {
    e.stopPropagation();
    if (campo && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey))) { e.preventDefault(); return next(e.key === 'Tab' && e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape' || (e.key === 'Enter' && !campo && (e.ctrlKey || (i.type !== 'note' && !e.shiftKey)))) { e.preventDefault(); t.blur(); }
  };
  t.onblur = () => {
    busy = false;
    const old = (campo ? i.ficha[campo] : i.text) || '';
    const v = t.innerText.replace(/\u00a0/g, ' ').replace(/\n+$/, '').slice(0, 2000);
    const text = v.trim() ? v : isFoto(i) ? '' : old;
    t.textContent = old;   // a altura "antes" é a do texto antigo
    if (text === old) return render();
    snapshot();
    keepTop(i, () => { if (campo) i.ficha = { ...i.ficha, [campo]: text }; else i.text = text; });
    save();
  };
}

/* ---------- modos: linha e caneta ---------- */
function setMode(m) {
  mode = m; from = null;
  $('board').classList.toggle('mode', !!m);
  for (const b of $('tools').querySelectorAll('[data-mode]')) { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-pressed', b.dataset.mode === m); }
  hint(); if (cur) syncSelection();
}
function hint() {
  const t = mode === 'linha' ? (from ? 'Clique no segundo ponto para ligar. Esc para sair.' : 'Clique no primeiro ponto ou alfinete. Esc para sair.')
    : mode === 'reta' ? 'Arraste do início até a ponta da seta. A cor é escolhida em "Item selecionado". Esc para sair.'
    : mode === 'caneta' ? 'Desenhe no quadro. A cor é escolhida em "Item selecionado". Esc para sair.' : '';
  $('modeHint').textContent = t; $('modeHint').hidden = !t;
}

function stringClick(e) {
  const p = boardPoint(e);
  let pin = byId(e.target.closest('.item')?.dataset.id);
  if (pin?.type !== 'pin') pin = null;
  if (pin && pin.id === from) { from = null; hint(); return syncSelection(); }
  if (!pin || from) snapshot();
  if (!pin) { pin = make('pin', p.x, p.y); attach(pin, p.x, p.y); cur.items.push(pin); }
  if (!from) from = pin.id;
  else {
    const a = from;
    if (!cur.links.some((l) => (l.a === a && l.b === pin.id) || (l.b === a && l.a === pin.id))) cur.links.push({ id: uid(), a, b: pin.id });
    from = null;
  }
  render(); save(); hint();
}

function penStart(e) {
  const pts = [boardPoint(e)];
  busy = true;
  const s = svgEl('svg', { class: 'strings', viewBox: `0 0 ${W} ${H}` });
  const path = svgEl('path', { fill: 'none', stroke: penColor, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  s.append(path); $('board').append(s);
  const f = (n) => Math.round(n * 10) / 10;
  const d = (ox, oy) => {
    let r = `M${f(pts[0].x - ox)} ${f(pts[0].y - oy)}`;
    for (let k = 1; k < pts.length - 1; k++) r += `Q${f(pts[k].x - ox)} ${f(pts[k].y - oy)} ${f((pts[k].x + pts[k + 1].x) / 2 - ox)} ${f((pts[k].y + pts[k + 1].y) / 2 - oy)}`;
    const z = pts[pts.length - 1];
    return r + `L${f(z.x - ox)} ${f(z.y - oy)}`;
  };
  track(e, (ev) => {
    const p = boardPoint(ev), q = pts[pts.length - 1];
    if (Math.hypot(p.x - q.x, p.y - q.y) > 4) { pts.push(p); path.setAttribute('d', d(0, 0)); }
  }, () => {
    busy = false; s.remove();
    if (pts.length < 2) return;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    change(() => cur.items.push(make('draw', x0 + w / 2, y0 + h / 2, { d: d(x0, y0), w, h, color: penColor })));
  });
}

/* Seta reta: é um traço deitado, girado para o ângulo em que foi arrastado */
const caminhoSeta = (l) => `M3 17L${l - 3} 17M${l - 27} 3L${l - 3} 17L${l - 27} 31`;
function arrowStart(e) {
  const a = boardPoint(e), s = svgEl('svg', { class: 'strings', viewBox: `0 0 ${W} ${H}` });
  const path = svgEl('path', { fill: 'none', stroke: penColor, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  let b = a;
  const medida = () => { const l = Math.hypot(b.x - a.x, b.y - a.y); return l < 12 ? [200, 0] : [Math.round(clamp(l, 40, W)), Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 1800 / Math.PI) / 10]; };   // só um clique: seta padrão para a direita
  busy = true; s.append(path); $('board').append(s);
  track(e, (ev) => {
    b = boardPoint(ev); const [l, g] = medida();
    path.setAttribute('d', caminhoSeta(l)); path.setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${g}) translate(0 -17)`);
  }, (ev) => {
    busy = false; s.remove();
    if (ev.type === 'pointercancel') return;
    const [l, rot] = medida(), r = rot * Math.PI / 180;
    const i = make('draw', clamp(a.x + Math.cos(r) * l / 2, 0, W), clamp(a.y + Math.sin(r) * l / 2, 0, H), { d: caminhoSeta(l), w: l, h: 34, rot, color: penColor });
    setMode(null); change(() => { cur.items.push(i); sel = { item: i.id }; });
  });
}

/* Acompanha um ponteiro até soltar */
function track(e, move, end) {
  const id = e.pointerId;
  const m = (ev) => { if (ev.pointerId === id) move(ev); };
  const u = (ev) => {
    if (ev.pointerId !== id) return;
    removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u);
    end(ev);
  };
  addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
}

/* Alça nos cantos: arrastar para longe do centro aumenta, para perto diminui */
function resize(e) {
  e.preventDefault();
  const i = selected(), c = pos(i), s0 = i.s;
  const dist = (ev) => { const r = $('board').getBoundingClientRect(); return Math.hypot((ev.clientX - r.left) / scale - c.x, (ev.clientY - r.top) / scale - c.y); };
  const d0 = Math.max(8, dist(e));
  let live = false;
  track(e, (ev) => {
    if (!live) { live = busy = true; snapshot(); }
    i.s = clamp(s0 * dist(ev) / d0, MIN, MAX);
    moveNodes(); $('size').value = i.s * 100;
  }, () => { if (live) { busy = false; render(); save(); } });
}

/* ---------- ponteiro no quadro ---------- */
$('board').addEventListener('pointerdown', (e) => {
  if (e.button || e.target.closest('.editing, .swap')) return;
  if (busy) { document.activeElement.blur(); if (busy) return; }
  if (mode) e.preventDefault();
  if (mode === 'linha') return stringClick(e);
  if (mode === 'caneta') return penStart(e);
  if (mode === 'reta') return arrowStart(e);

  if (e.target.closest('.grip')) return resize(e);
  const link = e.target.dataset.link;
  if (link) return select({ link });
  const n = e.target.closest('.item');
  if (!n) {
    select(null);
    if (e.pointerType !== 'mouse') return;
    const st = $('stage'), sx = st.scrollLeft, sy = st.scrollTop;   // arrasta a vista quando há zoom
    return track(e, (ev) => { st.scrollLeft = sx - (ev.clientX - e.clientX); st.scrollTop = sy - (ev.clientY - e.clientY); }, () => {});
  }
  e.preventDefault();
  document.activeElement?.blur?.();
  const i = byId(n.dataset.id), a = boardPoint(e), o = pos(i);
  select({ item: i.id });
  const campo = e.target.closest('.campo')?.dataset.campo, escrever = campo || e.target.closest('.avulsa .txt');
  let moved = false;
  track(e, (ev) => {
    if (!moved) {
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = busy = true; snapshot();
      if (i.type === 'pin') { delete i.on; delete i.lx; delete i.ly; }
    }
    const p = boardPoint(ev);
    i.x = clamp(o.x + p.x - a.x, 0, W); i.y = clamp(o.y + p.y - a.y, 0, H);
    moveNodes();
  }, () => {
    if (!moved) { if (escrever) editText(i.id, campo); return; }
    busy = false;
    if (i.type === 'pin') attach(i, i.x, i.y);
    render(); save();
  });
});
$('board').addEventListener('dblclick', (e) => {
  // um círculo, seta ou traço por cima não atrapalha: vale a foto ou texto de baixo
  const t = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.closest('#board .polaroid .photo, #board .avulsa img, #board .campo, #board .txt'));
  const n = t?.closest('.item');
  if (!n || mode || e.target.closest('.editing, .swap, .grip')) return;
  t.closest('.polaroid .photo, .avulsa img') ? swapPhoto(n.dataset.id) : editText(n.dataset.id, t.closest('.campo')?.dataset.campo);
});

/* ---------- itens da barra lateral ---------- */
const novoAvatar = (g) => ({ g, pele: pick(PELES), cabelo: pick(CABELOS), roupa: pick(ROUPAS) });
const tilt = () => Math.round(Math.random() * 8 - 4);
const AV = { m: { g: 'm', pele: PELES[0], cabelo: CABELOS[0], roupa: ROUPAS[0] }, f: { g: 'f', pele: PELES[0], cabelo: CABELOS[2], roupa: ROUPAS[2] } };
const dark = (svg) => { const s = fromMarkup(svg); s.style.background = '#333'; return s; };
const small = (d) => fromMarkup(`<svg viewBox="0 0 50 50">${d}</svg>`);
const artPic = (k) => { const a = ART[k]; const s = fromMarkup(`<svg viewBox="0 0 ${a.w} ${a.h}">${a.svg}</svg>`); s.style.color = a.cor || CORES.preto; return s; };
const artTile = (k) => ({ nome: ART[k].nome, pic: () => artPic(k), novo: () => ({ type: 'art', art: k, color: ART[k].cor || CORES.preto }) });

const TOOLS = [
  { nome: 'Suspeito', pic: () => dark(avatarSVG(AV.m)), novo: () => ({ type: 'photo', ficha: novaFicha(), s: .9, color: CORES.vermelho, fita: 'ab', rot: tilt(), av: novoAvatar('m') }) },
  { nome: 'Suspeita', pic: () => dark(avatarSVG(AV.f)), novo: () => ({ type: 'photo', ficha: novaFicha(), s: .9, color: CORES.vermelho, fita: 'ab', rot: tilt(), av: novoAvatar('f') }) },
  { nome: 'Vítima', pic: () => dark(CHALK), novo: () => ({ type: 'photo', text: 'vítima: Nome', color: CORES.azul, fita: 'c', vitima: true, rot: tilt(), av: AV.m }) },
  { nome: 'Anotação', pic: () => small('<path d="M8 14H42M8 24H36M8 34H28" stroke="#2b2b2d" stroke-width="3" stroke-linecap="round"/>'), novo: () => ({ type: 'note', text: '* anotação' }), edit: true },
  { nome: 'Alfinete', pic: () => small('<circle cx="28" cy="30" r="13" fill="#0003"/><circle cx="25" cy="24" r="13" fill="#fff"/>'), novo: () => ({ type: 'pin' }) },
  { nome: 'Linha', mode: 'linha', pic: () => small('<path d="M11 38L39 12" stroke="#b02a33" stroke-width="3"/><circle cx="11" cy="38" r="6" fill="#fff"/><circle cx="39" cy="12" r="6" fill="#fff"/>') },
  { nome: 'Seta reta', mode: 'reta', pic: () => small('<path d="M8 42L41 9M22 9H41V28" fill="none" stroke="#b3202a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>') },
  { nome: 'Caneta', mode: 'caneta', pic: () => small('<path d="M8 42L12 30L34 8L42 16L20 38Z" fill="#b3202a"/><path d="M8 42L12 30L20 38Z" fill="#2b2b2d"/>') },
  artTile('circulo'), artTile('seta'),
];

function addItem(def, p, edit) {
  // clique repetido: desloca um pouco para não empilhar tudo no mesmo ponto
  if (!p) { const k = cur.items.length % 6; p = { ...viewCenter() }; p.x = clamp(p.x + k * 34 - 85, 0, W); p.y = clamp(p.y + k * 26 - 65, 0, H); }
  const i = make(def.type, p.x, p.y, def);
  setMode(null); snapshot();
  if (i.type === 'pin') attach(i, p.x, p.y);
  cur.items.push(i); sel = { item: i.id };
  render(); save(); closeSide();
  if (edit) editText(i.id);
}
function viewCenter() {
  const s = $('stage').getBoundingClientRect();
  return boardPoint({ clientX: s.left + s.width / 2, clientY: s.top + s.height / 2 });
}
const overStage = (e) => { const r = $('stage').getBoundingClientRect(), b = $('board').getBoundingClientRect(); const x = e.clientX, y = e.clientY; return x > Math.max(r.left, b.left) && x < Math.min(r.right, b.right) && y > Math.max(r.top, b.top) && y < Math.min(r.bottom, b.bottom); };

function tile(t) {
  const b = el('button', 'tile'); b.type = 'button';
  const pic = el('span', 'pic'); pic.append(t.pic()); b.append(pic, el('span', '', t.nome));
  if (t.mode) { b.dataset.mode = t.mode; b.onclick = () => { setMode(mode === t.mode ? null : t.mode); closeSide(); }; return b; }
  let dragged = false;
  b.onclick = () => { if (dragged) { dragged = false; return; } addItem(t.novo(), null, t.edit); };
  b.addEventListener('pointerdown', (e) => {
    if (e.button || e.pointerType !== 'mouse') return;   // no toque, a barra rola: use o clique
    dragged = false;
    let g;
    track(e, (ev) => {
      if (!g) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
        g = el('div', 'ghost'); const c = pic.cloneNode(true); g.append(c); g.classList.add('tile'); document.body.append(g); dragged = true;
      }
      g.style.left = ev.clientX + 'px'; g.style.top = ev.clientY + 'px';
    }, (ev) => {
      if (!g) return;
      g.remove(); setTimeout(() => { dragged = false; });
      if (ev.type === 'pointerup' && overStage(ev)) addItem(t.novo(), boardPoint(ev), t.edit);
    });
  });
  return b;
}
function renderIcons() {
  const own = icons.filter((i) => !i.mapa).map((i) => {
    const box = el('div', 'tile-box');
    const x = el('button', 'tile-x', '×'); x.type = 'button'; x.setAttribute('aria-label', `Tirar ${i.nome} da lista`);
    x.onclick = async () => {
      if (!await ask({ title: 'Remover ícone?', text: `"${i.nome}" sai da sua lista. Quem já está no quadro continua.`, ok: 'Remover', danger: true })) return;
      try { await Equipe.excluir('icones', i.id); icons = icons.filter((k) => k.id !== i.id); renderIcons(); } catch { toast(SEM_BANCO); }
    };
    box.append(tile({ nome: i.nome, pic: () => picture(i.img), novo: () => ({ type: 'icon', img: i.img }) }), x);
    return box;
  });
  $('icons').replaceChildren(...['faca', 'pistola', 'drogas', 'celular', 'veiculo', 'local'].map((k) => tile(artTile(k))), ...own);
}

/* ---------- arquivos ---------- */
function chooseFile(accept, then) {
  const f = $('file'); f.value = ''; f.accept = accept;
  f.onchange = () => f.files[0] && then(f.files[0]);
  f.click();
}
/* Reduz a imagem para caber no localStorage (limite de uns 5 MB por navegador) */
async function shrink(file, max, type) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('Envie uma imagem PNG, JPG ou JPEG.'); return null; }
  const url = URL.createObjectURL(file);
  try {
    const m = new Image(); m.src = url; await m.decode();
    const k = Math.min(1, max / Math.max(m.naturalWidth, m.naturalHeight));
    const c = el('canvas'); c.width = Math.max(1, Math.round(m.naturalWidth * k)); c.height = Math.max(1, Math.round(m.naturalHeight * k));
    const x = c.getContext('2d');
    if (type === 'image/jpeg') { x.fillStyle = '#333'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(m, 0, 0, c.width, c.height);
    return c.toDataURL(type, .82);
  } catch { toast('Não foi possível abrir essa imagem.'); return null; }
  finally { URL.revokeObjectURL(url); }
}
async function addPhoto(file, p) {
  const img = await shrink(file, 480, 'image/jpeg');
  if (img) addItem({ type: 'photo', ficha: novaFicha(), s: .9, color: CORES.vermelho, fita: 'ab', rot: tilt(), img, av: AV.m }, p);
}
/* Foto avulsa: imagem solta no quadro, com uma descrição no lugar da ficha */
async function addAvulsa(file, p) {
  const img = await shrink(file, 640, 'image/jpeg');
  if (img) addItem({ type: 'icon', avulsa: true, img }, p);
}
const IMG = '.png,.jpg,.jpeg,.webp';
$('sendPhoto').onclick = () => chooseFile(IMG, (f) => addPhoto(f));
$('sendAvulsa').onclick = () => chooseFile(IMG, (f) => addAvulsa(f));
$('sendIcon').onclick = () => chooseFile(IMG, async (f) => {
  const img = await shrink(f, 220, 'image/png');
  if (!img) return;
  const i = { id: uid(), criado: Date.now(), nome: f.name.replace(/\.[^.]+$/, '').slice(0, 24), img };
  icons.push(i); Equipe.salvar('icones', i.id);
  renderIcons();
});
/* campos: o que muda na ficha junto com a foto, em um só Desfazer */
async function setPhoto(id, file, campos) {
  if (!byId(id)) return;
  const c = cur, img = await shrink(file, byId(id).avulsa ? 640 : 480, 'image/jpeg');
  if (!img || cur !== c || !byId(id)) return;
  const i = byId(id), trocar = () => { i.img = img; sel = { item: id }; };
  if (!campos) return change(trocar);
  snapshot();
  keepTop(i, () => { trocar(); i.ficha = { ...(i.ficha || i.guardada || novaFicha(i.text || '')), ...campos }; delete i.guardada; });
  save();
}
/* Registrados (js/registrados.js): cada um entra como foto de suspeito, com a ficha preenchida */
const falhaBanco = (e) => (e.message === 'negado' ? 'O banco recusou. Confira se as regras do Firebase estão atualizadas.' : SEM_BANCO);
const deDataUrl = async (img, max) => shrink(await (await fetch(img)).blob(), max, 'image/jpeg');
$('regQuadro').onclick = () => {
  const c = cur;
  Registrados.escolher(falhaBanco, async (rs) => {
    const fotos = [];
    for (const r of rs) fotos.push({ ...r, img: await deDataUrl(r.img, 480) });
    if (cur !== c || area !== 'quadro') return;
    const c0 = viewCenter(), n = Math.min(fotos.length, 5);   // várias de uma vez: lado a lado, até 5 por fileira
    fotos.forEach(({ ficha, img }, i) => img && addItem({ type: 'photo', ficha: { ...novaFicha(), ...ficha }, s: .9, color: CORES.vermelho, fita: 'ab', rot: tilt(), img, av: AV.m },
      fotos.length > 1 && { x: clamp(c0.x + (i % 5 - (n - 1) / 2) * 270, 130, W - 130), y: clamp(c0.y - 60 + Math.floor(i / 5) * 60, 0, H) }));
  });
};
/* Trocar foto: colar, foto dos registrados ou arquivo. Só a imagem muda, a não ser que a pessoa peça os dados do registrado */
let trocando = null;   // id da foto, com a janela aberta
function swapPhoto(id) { trocando = id; $('trocaErro').textContent = ''; $('troca').showModal(); }
function trocarPor(file) { const id = trocando; $('troca').close(); return setPhoto(id, file); }
$('trocaNao').onclick = () => $('troca').close();
$('trocaColar').onclick = async () => {
  const { img, erro } = await imagemCopiada();
  if (!$('troca').open) return;
  if (img) trocarPor(img); else $('trocaErro').textContent = erro;
};
$('trocaArquivo').onclick = () => chooseFile(IMG, trocarPor);
/* Pergunta se nome, RG, placa e modelo do registrado vão para a ficha. O que o registro não tem não apaga o que já está nela */
async function puxarFicha({ ficha, modelo }) {
  const dados = [['nome', 'Nome', ficha.nome], ['rg', 'RG', ficha.rg], ...(ficha.celular ? [['celular', 'Celular', ficha.celular]] : []), ['placas', 'Placa do veículo', ficha.placas], ['veiculos', 'Modelo do veículo', modelo]], corpo = el('dl', 'puxar');
  for (const [, t, v] of dados) corpo.append(el('dt', '', t), el('dd', '', v || 'Não consta no registro'));
  const sim = await ask({ title: 'Puxar também os dados?', text: 'Estes dados do registrado entram na ficha do suspeito, no lugar do que estiver escrito nesses campos.', corpo, ok: 'Puxar dados', nao: 'Só a foto' });
  return sim && Object.fromEntries(dados.filter(([, , v]) => v).map(([k, , v]) => [k, v]));
}
$('trocaReg').onclick = () => {
  const c = cur, id = trocando;
  $('troca').close();
  Registrados.escolher(falhaBanco, async ([r]) => {
    const f = await (await fetch(r.img)).blob(), aqui = () => cur === c && area === 'quadro' && byId(id);
    if (!aqui()) return;
    const campos = byId(id).type === 'photo' && (byId(id).ficha || !byId(id).vitima) && await puxarFicha(r);
    if (aqui()) await setPhoto(id, f, campos || null);
  }, true);
};
$('swapPhoto').onclick = () => { if (isFoto(selected())) swapPhoto(sel.item); };
$('stage').addEventListener('dragover', (e) => e.preventDefault());
$('stage').addEventListener('drop', (e) => { e.preventDefault(); 
  const f = e.dataTransfer.files[0];
  if (!f || !cur || !Equipe.podeEditar(cur.id)) return;
  // solta em cima de uma foto: troca a imagem dela; fora: cria uma foto avulsa
  const on = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest('#board .polaroid .photo, #board .avulsa')).find(Boolean);
  on ? setPhoto(on.closest('.item').dataset.id, f) : addAvulsa(f, boardPoint(e));
});

/* Área de transferência: com uma foto selecionada, troca a imagem dela; sem seleção, cria uma foto avulsa */
async function pastePhoto(file) {
  if (isFoto(selected())) return setPhoto(sel.item, file);
  await addAvulsa(file);
  select(null);   // assim o próximo Ctrl+V cria outra foto em vez de trocar esta
}
const SEM_IMAGEM = 'Não há imagem copiada. Copie uma imagem e tente de novo.';
document.addEventListener('paste', (e) => {
  if (!me || area !== 'quadro' || !Equipe.podeEditar(cur.id) || busy || $('dlg').open || $('regEscolha').open || e.target.closest?.('input, .editing')) return;
  e.preventDefault();
  const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
  if ($('troca').open) { if (f) trocarPor(f); else $('trocaErro').textContent = SEM_IMAGEM; return; }
  f ? pastePhoto(f) : toast(SEM_IMAGEM);
});
/* Para os botões de colar: { img } ou { erro } */
async function imagemCopiada() {
  let itens;
  try { itens = await navigator.clipboard.read(); }
  catch { return { erro: 'O navegador não liberou a área de transferência. Aperte Ctrl+V.' }; }
  for (const i of itens) {
    const t = i.types.find((x) => /^image\/(png|jpeg|webp)$/.test(x));
    if (t) return { img: await i.getType(t) };
  }
  return { erro: SEM_IMAGEM };
}
$('pastePhoto').onclick = async () => { const { img, erro } = await imagemCopiada(); img ? pastePhoto(img) : toast(erro); };

$('exportBtn').onclick = () => {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(cur)], { type: 'application/json' }));
  a.download = 'die-' + (slug(nameOf(cur)) || 'investigacao') + '.json';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('boardDownload').onclick = async () => {
  const b = $('boardDownload'), tipo = $('boardFormat').value, nome = slug(nameOf(cur)) || 'investigacao', antes = b.textContent;
  b.disabled = true; b.textContent = 'Gerando a imagem...';
  try {
    const t = await boardCanvas(cur, 2);
    const blob = await new Promise((ok) => t.toBlob(ok, 'image/' + tipo, .92));
    if (blob.type !== 'image/' + tipo) toast('Este navegador não gera esse formato. A imagem saiu em PNG.');
    const a = el('a'); a.href = URL.createObjectURL(blob);
    a.download = `quadro-${nome}.${{ 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type] || 'png'}`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) {
    console.error(e);
    toast(location.protocol === 'file:' ? 'Para baixar a imagem, abra o site pelo endereço online. Direto do arquivo, o navegador não permite.' : 'Não foi possível gerar a imagem do quadro.');
  }
  b.textContent = antes; b.disabled = false;
};
$('importBtn').onclick = () => chooseFile('.json', async (f) => {
  let c = null;
  try { c = clean(JSON.parse(await f.text())); } catch { /* tratado abaixo */ }
  if (!c) return toast('Esse arquivo não é uma investigação exportada por este site.');
  c.id = uid(); addFichas(c);
  addCase(c); toast('Investigação importada.');
});

/* ---------- investigações ---------- */
function addCase(c) {
  c.criado = Date.now(); cases[c.id] = c; ids.unshift(c.id);
  Equipe.salvar('investigacoes', c.id);
  if (fora) openArea('quadro'); openCase(c.id);
}
const SEM_BANCO = 'Não foi possível falar com o banco. Confira sua internet e tente de novo.';
function tirarCase(id) {
  delete cases[id]; ids = ids.filter((i) => i !== id);
  if (cur?.id !== id) return renderCases();
  clearTimeout(saveTimer); saveTimer = null; cur = null; busy = false;
  if (fora?.id === id) openArea('compartilhado'); else if (area === 'quadro') abrirPropria();
}
function abrirPropria() {
  const p = proprias(), last = sessionStorage.getItem('die.aberta');
  if (p.length) openCase(p.includes(last) ? last : p[0]); else addCase(newCase('Nova investigação'));
}
$('newCase').onclick = async () => {
  const r = await ask({ title: 'Nova investigação', fields: [{ id: 'nome', label: 'Nome da investigação', max: 40 }], ok: 'Criar' });
  if (r?.nome) { addCase(newCase(r.nome)); closeSide(); }
};
$('delCase').onclick = async () => {
  if (!podeExcluir() || !await ask({ title: 'Excluir investigação?', text: `"${nameOf(cur)}" será apagada${fora ? ' para todos que participam dela' : ''}. Isso não pode ser desfeito.`, ok: 'Excluir', danger: true })) return;
  const id = cur.id;
  clearTimeout(saveTimer); saveTimer = null;
  try { await Equipe.excluir('investigacoes', id); } catch { return toast(SEM_BANCO); }
  tirarCase(id);
};
$('clearBtn').onclick = async () => {
  if (podeExcluir() && await ask({ title: 'Limpar quadro?', text: 'Todos os itens saem do quadro, menos o título. Dá para voltar atrás em "Desfazer".', ok: 'Limpar', danger: true }))
    change(() => { cur.items = cur.items.filter((i) => i.type === 'title'); cur.links = []; sel = null; from = null; });
};

/* ---------- controles ---------- */
const sized = () => selected() || (sel?.link && cur.links.find((l) => l.id === sel.link));
for (const [id, set] of [['size', (i, v) => { i.s = v / 100; }], ['rot', (i, v) => { i.rot = +v; }]]) {
  let live = false;
  $(id).oninput = (e) => { const i = id === 'size' ? sized() : selected(); if (!i) return; if (!live) { snapshot(); live = true; } set(i, e.target.value); moveNodes(); save(); };
  $(id).onchange = () => { live = false; syncSelection(); };
}
for (const [nome, c] of Object.entries(CORES)) {
  const b = el('button', 'swatch'); b.type = 'button'; b.dataset.c = c; b.style.background = c; b.setAttribute('aria-label', 'Cor ' + nome);
  b.onclick = () => { const i = selected(); if (mode === 'caneta' || mode === 'reta') { penColor = c; syncSelection(); } else if (i) change(() => { i.color = c; }); };
  $('colors').append(b);
}
$('editText').onclick = () => { closeSide(); editText(sel.item); };
$('fichaBtn').onclick = () => {
  const i = selected();
  if (!isFoto(i)) return;
  snapshot();
  if (i.avulsa) {   // o texto fica guardado e volta quando a descrição volta
    keepTop(i, () => { if (i.semDescricao) delete i.semDescricao; else i.semDescricao = true; });
    save();
    if (!i.semDescricao && !i.text) { closeSide(); editText(i.id); }
    return;
  }
  keepTop(i, () => { if (i.ficha) { i.text = i.ficha.nome; i.guardada = i.ficha; delete i.ficha; } else i.ficha = { ...(i.guardada || novaFicha()), nome: i.text || '' }; });
  save();
};
$('espelhar').onclick = () => { const i = selected(); if (podeEspelhar(i)) change(() => { if (i.esp) delete i.esp; else i.esp = true; }); };
$('dup').onclick = duplicate;
$('del').onclick = removeSelected;
$('undo').onclick = undo;
const reorder = (front) => { const i = selected(); if (i) change(() => { cur.items = cur.items.filter((k) => k !== i); front ? cur.items.push(i) : cur.items.unshift(i); }); };
$('toFront').onclick = () => reorder(true);
$('toBack').onclick = () => reorder(false);

addEventListener('keydown', (e) => {
  if ($('app').hidden || area !== 'quadro' || !Equipe.podeEditar(cur.id) || document.querySelector('dialog[open]') || e.target.isContentEditable) return;
  if (e.key === 'Escape') { setMode(null); select(null); return closeSide(); }
  if (busy) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); }
});

function fit() {
  const s = $('stage');
  if (!s.offsetWidth) return;   // quadro escondido pela área de mapas
  scale = Math.min((s.offsetWidth - 32) / W, (s.offsetHeight - 32) / H) * zoom;
  $('board').style.transform = `scale(${scale})`;
  $('sizer').style.width = W * scale + 'px'; $('sizer').style.height = H * scale + 'px';
  $('zoomFit').textContent = Math.round(zoom * 100) + '%';
}
function setZoom(z) {
  const c = viewCenter();
  zoom = clamp(z, 1, 5); fit();
  const s = $('stage'), g = $('sizer');
  s.scrollLeft = g.offsetLeft + c.x * scale - s.clientWidth / 2; s.scrollTop = g.offsetTop + c.y * scale - s.clientHeight / 2;
}
$('zoomIn').onclick = () => setZoom(zoom * 1.25);
$('zoomOut').onclick = () => setZoom(zoom / 1.25);
$('zoomFit').onclick = () => setZoom(1);
$('stage').addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, { passive: false });
new ResizeObserver(() => { if (!$('app').hidden) fit(); }).observe($('stage'));

function closeSide() { for (const s of document.querySelectorAll('.side')) s.classList.remove('open'); $('menuBtn').setAttribute('aria-expanded', 'false'); }
$('menuBtn').onclick = () => $('menuBtn').setAttribute('aria-expanded', document.querySelector('.side:not([hidden])').classList.toggle('open'));

/* ---------- áreas ---------- */
let area = null;
let fora = null;   // documento aberto a partir do conteúdo compartilhado ou de um membro: { tipo, id, volta }
const AREAS = ['quadro', 'mapas', 'relatorios', 'registrar', 'registrados', 'compartilhado', 'contas', 'integrantes', 'inscricoes'], SO_ADMIN = ['contas', 'integrantes', 'inscricoes'];
const listaRegistrados = Registrados.montar($('regLista'), { botao: 'btn', admin: () => me.admin, editar: editarRegistro, falha: falhaBanco,
  confirmar: (r) => ask({ title: `Excluir o registro de ${r.qra}?`, text: 'Os dados e as fotos do registro são apagados. Fotos já colocadas em quadros e relatórios continuam lá.', ok: 'Excluir', danger: true }) });
const AREA_DE = { investigacoes: 'quadro', relatorios: 'relatorios', mapas: 'mapas' };
/* A edição usa o formulário de registrar-qra.html, na área Registrar QRA */
async function editarRegistro(id) {
  openArea('registrar');
  const f = $('registrar');
  if (!f.contentWindow.registroAberto) await new Promise((ok) => f.addEventListener('load', ok, { once: true }));
  f.contentWindow.registroAberto.editar(id);
}
window.voltarAosRegistrados = (salvo) => { openArea('registrados'); if (salvo) { Registrados.esquecer(salvo); toast('Registro atualizado.'); } };
const podeExcluir = () => !fora || (me.admin && Equipe.espaco(fora.id) === 'comp');
function openArea(a, aberto = null) {
  if (!AREAS.includes(a) || (SO_ADMIN.includes(a) && !me.admin) || (me.cargo === 'aluno' && !aberto && a !== 'registrar')) a = me.cargo === 'aluno' ? 'compartilhado' : AREAS.includes(a) && !SO_ADMIN.includes(a) ? a : 'quadro';
  if (busy) document.activeElement.blur();   // termina um texto em edição
  if (cur) { setMode(null); select(null); flush(); }
  Relatorios.flush(); Mapas.flush();
  area = a; fora = aberto; closeSide();
  sessionStorage.setItem('die.area', a);
  if (aberto && Equipe.espaco(aberto.id) === 'comp') sessionStorage.setItem('die.fora', JSON.stringify(aberto)); else sessionStorage.removeItem('die.fora');
  Equipe.acompanhar(aberto && Equipe.espaco(aberto.id) === 'comp' ? aberto.id : null);
  const so = !!aberto && !Equipe.podeEditar(aberto.id);
  document.body.classList.toggle('fora', !!aberto); document.body.classList.toggle('so-ver', so);
  $('side').hidden = a !== 'quadro' || so; document.querySelector('.stage-wrap').hidden = a !== 'quadro';
  $('relSide').hidden = a !== 'relatorios' || so; $('relStage').hidden = a !== 'relatorios';
  $('mapas').hidden = a !== 'mapas'; $('comp').hidden = a !== 'compartilhado'; $('registrados').hidden = a !== 'registrados'; $('registrar').hidden = a !== 'registrar'; $('contas').hidden = a !== 'contas'; $('integrantes').hidden = a !== 'integrantes'; $('inscricoes').hidden = a !== 'inscricoes';
  $('menuBtn').hidden = !['quadro', 'relatorios'].includes(a) || so;
  for (const n of document.querySelectorAll('.so-dono')) n.hidden = !podeExcluir();
  for (const n of document.querySelectorAll('.so-mover')) n.hidden = !me.admin || !!aberto;
  if (a === 'quadro') { if (aberto) openCase(aberto.id); else abrirPropria(); fit(); }
  else if (a === 'relatorios') Relatorios.abrir(aberto?.id);
  else if (a === 'mapas') Mapas.abrir(aberto?.id);
  else if (a === 'registrar') { if (!$('registrar').src) $('registrar').src = 'registrar-qra.html?v=51'; $('registrar').focus(); }
  else if (a === 'registrados') listaRegistrados.carregar();
  else if (a === 'compartilhado') Conteudo.entrar();
  else if (a === 'integrantes') Integrantes.abrir();
  else if (a === 'inscricoes') Inscricoes.abrir();
  else Contas.abrir();
  Conteudo.barra();
  const aba = aberto ? aberto.volta : a;
  for (const b of document.querySelectorAll('.tabs button')) { if (b.dataset.area === aba) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
}
for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => openArea(b.dataset.area);

/* ---------- contas e entrada ---------- */
$('accountsBtn').onclick = () => openArea('contas');
$('integrantesBtn').onclick = () => openArea('integrantes');
$('inscricoesBtn').onclick = () => openArea('inscricoes');
$('logoutBtn').onclick = async () => {
  if (busy) document.activeElement.blur();
  const reg = $('registrar').contentWindow?.registroAberto;
  if (reg) {   // registro novo fica guardado como rascunho; edição, não
    if (!await reg.guardado() && !await ask({ title: 'Sair sem salvar?', text: 'O que você preencheu em Registrar QRA será perdido.', ok: 'Sair assim mesmo', danger: true })) return;
    reg.limpar();
  }
  if (Integrantes.mudou() && !await ask({ title: 'Sair sem salvar?', text: 'As mudanças na lista de integrantes ainda não foram salvas.', ok: 'Sair assim mesmo', danger: true })) return;
  if (Inscricoes.mudou() && !await ask({ title: 'Sair sem salvar?', text: 'As mudanças no formulário de inscrição ainda não foram salvas.', ok: 'Sair assim mesmo', danger: true })) return;
  flush(); await Relatorios.flush(); Mapas.flush();
  if (Equipe.pendente()) toast('Enviando as últimas mudanças...');
  if (!await Equipe.esperar() && !await ask({ title: 'Sair sem enviar?', text: 'As últimas mudanças ainda não chegaram ao banco. Se sair agora, elas se perdem.', ok: 'Sair assim mesmo', danger: true })) return;
  Auth.logout(); for (const k of ['die.aviso', 'die.area', 'die.fora', 'die.aberta', 'die.relatorio', 'die.mapa']) sessionStorage.removeItem(k); location.reload(); };
$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('loginForm').querySelector('button');
  if (b.disabled) return;
  b.disabled = true;
  let ok = false;
  try { ok = await Auth.login($('user').value, $('pass').value.trim()); }
  catch (e) { console.error(e); $('loginError').textContent = e.message === 'rede' ? 'Sem conexão. Confira sua internet e tente de novo.' : e.message === 'muitas' ? 'Muitas tentativas seguidas. Espere alguns minutos.' : 'O login não respondeu como esperado. Tente de novo em instantes.'; return; }
  finally { b.disabled = false; }
  if (ok) { sessionStorage.removeItem('die.aviso'); $('pass').value = ''; $('loginError').textContent = ''; start(); }
  else { $('loginError').textContent = 'Usuário ou senha incorretos.'; $('pass').select(); }
};

/* ---------- dados da equipe ---------- */
Equipe.colecoes.investigacoes = {
  pegar: (id) => cases[id],
  ocupado: (id) => busy && cur?.id === id,
  escrever(c) {
    const items = Equipe.emObjeto(c.items);
    for (const i of Object.values(items)) if (i.img) i.img = Equipe.refDe(i.img);
    return { criado: c.criado, items, links: Equipe.emObjeto(c.links) };
  },
  ler(id, a) {
    const c = clean({ id, items: Equipe.emLista(a.items), links: Equipe.emLista(a.links) }, true);
    c.criado = Number.isFinite(a.criado) ? a.criado : 0;
    for (const i of c.items) if (i.img) i.img = Equipe.comImagem(i.img);
    return c;
  },
  colocar(id, c, mudancas) {
    if (!c) { const aberta = fora?.id === id, nome = nameOf(cases[id]); tirarCase(id); if (aberta && pronto) toast(`"${nome}" não está mais disponível para você.`); return; }
    if (cases[id]) {
      Object.assign(cases[id], c);
      if (cur?.id === id) {   // o Desfazer volta só o que foi feito aqui, não o que outra pessoa mudou
        for (const h of history) for (const l of ['items', 'links']) for (const [k, v] of mudancas || []) {
          const [lista, i] = k.split('/');
          if (lista !== l) continue;
          const n = h[l].findIndex((x) => x.id === i), novo = v && c[l].find((x) => x.id === i);
          if (n >= 0) h[l].splice(n, 1, ...(novo ? [{ ...novo }] : [])); else if (novo) h[l].push({ ...novo });
        }
        if (from && !byId(from)) from = null;
      }
    } else { cases[id] = c; }
    ids = Object.keys(cases).sort((a, b) => cases[b].criado - cases[a].criado);
    if (pronto) { mostrarCases(id); Relatorios.quadroMudou(false); }
    Equipe.resolver(cases[id]).then((m) => { if (m && pronto) mostrarCases(id); });
  },
};
let pendura = null;
function mostrarCases(id) {
  if (cur?.id === id) { if (busy) { clearTimeout(pendura); pendura = setTimeout(() => mostrarCases(id), 400); } else { if (sel?.item && !byId(sel.item)) sel = null; render(); } }
  if (Equipe.espaco(id) === 'proprio') renderCases(); else Conteudo.mudou();
}
Equipe.colecoes.icones = {
  pegar: (id) => icons.find((i) => i.id === id),
  ocupado: () => false,
  escrever: ({ criado, nome, img, mapa }) => ({ criado, nome, img: Equipe.refDe(img), mapa }),
  ler: (id, a) => (typeof a.nome === 'string' && Equipe.REF.test(a.img) ? { id, criado: +a.criado || 0, nome: a.nome.slice(0, 24), img: Equipe.comImagem(a.img), ...(a.mapa === true && { mapa: true }) } : null),
  colocar(id, i) {
    icons = icons.filter((k) => k.id !== id);
    if (i) { icons.push(i); Equipe.resolver(i).then((m) => { if (m && pronto) { renderIcons(); Mapas.icones(); } }); }
    icons.sort((a, b) => a.criado - b.criado);
    if (pronto) { renderIcons(); Mapas.icones(); }
  },
};

/* Aviso de "Salvo" no topo */
window.sessaoAcabou = () => mostrarSituacao('sessao');   // chamado por registrar-qra.html quando aberta aqui dentro
function mostrarSituacao(motivo) {
  if (motivo === 'sessao') { Auth.logout(); $('sinc').textContent = 'Entre de novo'; return ask({ title: 'Entre de novo', text: 'Sua sessão terminou ou o admin mudou a sua conta.', ok: 'Entrar' }).then(() => location.reload()); }
  const s = $('sinc');
  s.textContent = !Equipe.ligado() ? 'Sem conexão' : Equipe.pendente() || saveTimer || Mapas.pendente() ? 'Salvando...' : 'Salvo';
  s.classList.toggle('ruim', !Equipe.ligado());
}

let pronto = false;
/* Aviso de sigilo: aparece enquanto a equipe carrega e, a cada login, espera o "Entendi" */
const avisoLido = () => new Promise((ok) => {
  const b = $('avisoOk'), lido = sessionStorage.getItem('die.aviso') === me.user;
  b.hidden = lido;
  if (lido) return ok();
  b.onclick = () => { sessionStorage.setItem('die.aviso', me.user); b.hidden = true; ok(); };
  b.focus();
});
async function start() {
  const id = Compartilhar.idDoLink();
  if (id) return Compartilhar.telaCodigo(id);   // link de relatório: não passa pelo login
  me = Auth.current();
  $('login').hidden = !!me; $('app').hidden = true;
  if (!me) return $('user').focus();
  $('carregando').hidden = false; $('carregandoTxt').textContent = 'Carregando os dados da equipe...'; $('carregandoSair').hidden = true;
  const lido = avisoLido();
  try {
    const c = await Equipe.entrar(mostrarSituacao, () => { if (pronto) Conteudo.mudou(); });
    if (!c) { Auth.logout(); return location.reload(); }
    if (c.cargo === 'militar') return location.replace('registrar-qra.html');   // militar não entra no Operacional
    Object.assign(me, c);
    await Equipe.ligar();
  } catch (e) {
    console.error(e);
    if (e.message === 'sessao') { Auth.logout(); return location.reload(); }
    $('carregandoTxt').textContent = e.message === 'espera' ? 'O site mudou de formato. O admin precisa entrar uma vez para liberar as contas.' : e.message === 'negado' ? 'O banco recusou o acesso. O admin precisa conferir as regras no Firebase.' : 'Não foi possível carregar os dados. Confira sua internet e atualize a página.';
    $('avisoOk').hidden = true; $('carregandoSair').hidden = false; return;
  }
  if (!$('avisoOk').hidden) $('carregandoTxt').textContent = '';
  await lido;
  $('carregando').hidden = true; $('app').hidden = false;
  $('whoName').textContent = me.user + (me.cargo === 'aluno' ? ' (aluno)' : '');
  for (const n of document.querySelectorAll('.admin-only')) n.hidden = !me.admin;
  for (const n of document.querySelectorAll('.nao-aluno')) n.hidden = me.cargo === 'aluno';
  pronto = true;
  $('tools').replaceChildren(...TOOLS.map(tile));
  renderIcons(); Conteudo.iniciar(); Contas.iniciar(); Integrantes.iniciar(); Inscricoes.iniciar();
  let aberto = null;
  try { aberto = JSON.parse(sessionStorage.getItem('die.fora')); } catch { /* sem documento aberto */ }
  if (aberto && Equipe.comp(aberto.id)) openArea(AREA_DE[Equipe.comp(aberto.id).tipo], { tipo: Equipe.comp(aberto.id).tipo, id: aberto.id, volta: 'compartilhado' });
  else openArea(sessionStorage.getItem('die.area') || 'quadro');
  Relatorios.abrirPeloLink(); Relatorios.quadroMudou(false);   // o que mudou com o site fechado entra agora nos relatórios e nos links
  mostrarSituacao();
}
$('carregandoSair').onclick = () => { Auth.logout(); location.reload(); };

addEventListener('hashchange', () => { if (pronto) Relatorios.abrirPeloLink(); });
start();
