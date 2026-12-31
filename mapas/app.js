const $ = (id) => document.getElementById(id);
const stage = $('stage'), mapImg = $('map');

/* Os mapas ficam no banco: quem guarda e sincroniza é js/mapas.js, na página de fora */
const M = parent.Mapas;
const PRONTOS = [
  ['lombada', 'Lombada'], ['caveirao-bope', 'Caveirão do BOPE'], ['helicoptero', 'Helicóptero'],
  ['moto-rocam', 'Moto ROCAM'], ['vw-jetta', 'VW Jetta'], ['soldado-bope', 'Soldado do BOPE'],
].map(([f, name]) => ({ fig: { icone: f }, name }));
const mostra = (img) => (img.startsWith('ref:') ? M.VAZIA() : img);   // imagem que ainda não chegou
/* Seta reta: size é o comprimento, em % da largura do mapa; a grossura não muda */
const svgSeta = ({ seta, size }) => { const l = size * 10, p = Math.min(26, l / 2); return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${l * 2}" height="72" viewBox="0 0 ${l} 36"><path d="M4 18H${l - 5}M${l - p} 5L${l - 5} 18L${l - p} 31" fill="none" stroke="${seta}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`); };
const figDe = (m) => (m.seta ? { seta: m.seta } : m.icone ? { icone: m.icone } : { img: m.img });
const srcDe = (m) => (m.seta ? svgSeta(m) : m.icone ? `assets/icons/${m.icone}.png` : mostra(m.img));

let currentMap = null;
let selected = null;
let mexendo = false;
let desenhando = false;   // próxima ação no mapa desenha uma seta
let corSeta = '#c40000';
const markers = () => currentMap?.items || [];
const pode = () => !!currentMap && M.podeEditar();
const mudou = () => { if (pode()) M.salvar(currentMap.id); };

function renderMaps() {
  $('maps').replaceChildren(...M.proprios().map((m) => {
    const b = document.createElement('button');
    b.title = m.nome;
    b.className = m === currentMap ? 'active' : '';
    const img = document.createElement('img');
    img.src = mostra(m.img);
    img.alt = m.nome;
    b.append(img);
    b.onclick = () => M.escolher(m.id);
    return b;
  }));
}

function abrirMapa() {
  const antes = currentMap;
  currentMap = M.atual();
  if (antes !== currentMap) { selected = null; modoSeta(false); }
  document.body.classList.toggle('so-ver', !M.podeEditar());
  document.body.classList.toggle('fora', M.ehFora());
  mostrarMapa();
}
function mostrarMapa() {
  $('board').hidden = $('mapaAtual').hidden = $('download').disabled = !currentMap;
  $('empty').hidden = !!currentMap;
  $('download').disabled = !currentMap;
  $('excluir').hidden = !M.podeExcluir(); $('compartilhar').hidden = !M.podeMover();
  if (currentMap) {
    const src = mostra(currentMap.img);
    if (mapImg.getAttribute('src') !== src) mapImg.src = src;
    if (document.activeElement !== caption) caption.value = currentMap.texto;
    if (document.activeElement !== $('nome')) $('nome').value = currentMap.nome;
    caption.readOnly = !pode(); caption.hidden = !pode() && !currentMap.texto;
    fitCaption();
  }
  if (selected) selected = markers().find((m) => m.id === selected.id) || null;
  renderMaps();
  renderMarkers();
}

function renderIcons() {
  const meus = M.meusIcones().map((i) => ({ fig: { img: i.img }, name: i.nome, id: i.id }));
  $('icons').replaceChildren(...[...PRONTOS, ...meus].map(({ fig, name, id }) => {
    const b = document.createElement('button');
    b.title = name;
    const img = document.createElement('img');
    img.src = srcDe(fig);
    img.alt = name;
    const label = document.createElement('span');
    label.textContent = name;
    b.append(img, label);
    b.addEventListener('pointerdown', (e) => startPaletteDrag(e, fig));
    if (!id) return b;
    const cx = document.createElement('div'), x = document.createElement('button');
    cx.className = 'cx'; x.className = 'tirar'; x.textContent = '×'; x.setAttribute('aria-label', 'Tirar ' + name + ' da lista');
    x.onclick = () => M.tirarIcone(id);
    cx.append(b, x);
    return cx;
  }));
}

function startPaletteDrag(e, fig) {
  e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY;
  let ghost = null;
  const move = (ev) => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) {
      ghost = document.createElement('img');
      ghost.src = srcDe(fig);
      ghost.className = 'ghost';
      document.body.append(ghost);
    }
    if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
  };
  const up = (ev) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (!ghost) return addMarker(fig, 0.5, 0.5);
    ghost.remove();
    if (!currentMap) return;
    const r = stage.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) addMarker(fig, x, y);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function addMarker(fig, x, y, size = 8, rot = 0, esp = false) {
  if (!currentMap) return M.avisar('Envie um mapa primeiro.');
  if (!pode()) return;
  const m = { id: M.novoId(), ...fig, x, y, size, rot, ...(esp && { esp }) };
  markers().push(m);
  selected = m;
  renderMarkers(); mudou();
}

function applyStyle(el, m) {
  el.style.left = m.x * 100 + '%';
  el.style.top = m.y * 100 + '%';
  el.style.width = m.size + '%';
  el.style.transform = `translate(-50%, -50%) rotate(${m.rot}deg)${m.esp ? ' scaleX(-1)' : ''}`;
  el.classList.toggle('selected', m === selected);
}

const elementos = new Map();
function renderMarkers() {
  elementos.clear();
  stage.querySelectorAll('.marker').forEach((n) => n.remove());
  for (const m of markers()) {
    const el = document.createElement('img');
    el.src = srcDe(m);
    el.className = 'marker';
    el.draggable = false;
    applyStyle(el, m);
    el.addEventListener('pointerdown', (e) => {
      if (!pode() || desenhando) return;
      e.preventDefault();
      e.stopPropagation();
      mexendo = true;
      selected = m;
      stage.querySelectorAll('.marker').forEach((n) => n.classList.toggle('selected', n === el));
      updatePanel();
      el.setPointerCapture(e.pointerId);
      const r = stage.getBoundingClientRect();
      const dx = e.clientX - (r.left + m.x * r.width), dy = e.clientY - (r.top + m.y * r.height);
      const move = (ev) => {
        m.x = Math.min(1, Math.max(0, (ev.clientX - dx - r.left) / r.width));
        m.y = Math.min(1, Math.max(0, (ev.clientY - dy - r.top) / r.height));
        applyStyle(el, m);
      };
      const up = () => { mexendo = false; for (const [n, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) el.removeEventListener(n, f); mudou(); };
      for (const [n, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) el.addEventListener(n, f);
    });
    elementos.set(m.id, el);
    stage.append(el);
  }
  updatePanel();
}

function updatePanel() {
  $('selPanel').hidden = !selected;
  if (!selected) return;
  $('tamanhoTxt').textContent = selected.seta ? 'Comprimento' : 'Tamanho';
  $('size').min = selected.seta ? 3 : 0.5; $('size').max = selected.seta ? 120 : 40;
  $('size').value = selected.size; $('rot').value = selected.rot;
  $('espelhar').setAttribute('aria-pressed', !!selected.esp);
  $('cores').hidden = !selected.seta;
  for (const b of $('cores').children) b.setAttribute('aria-pressed', b.dataset.cor === selected.seta);
}

function removeSelected() {
  if (!selected) return;
  const list = markers();
  list.splice(list.indexOf(selected), 1);
  selected = null;
  renderMarkers(); mudou();
}

$('size').oninput = (e) => { selected.size = +e.target.value; if (selected.seta) elementos.get(selected.id).src = srcDe(selected); applyStyle(elementos.get(selected.id), selected); mudou(); };
$('rot').oninput = (e) => { selected.rot = +e.target.value; applyStyle(elementos.get(selected.id), selected); mudou(); };
$('del').onclick = removeSelected;
$('dup').onclick = () => {
  const s = selected;
  addMarker(figDe(s), Math.min(1, s.x + 0.03), Math.min(1, s.y + 0.03), s.size, s.rot, s.esp);
};
$('espelhar').onclick = () => { if (!selected || !pode()) return; if (selected.esp) delete selected.esp; else selected.esp = true; renderMarkers(); mudou(); };
for (const [nome, cor] of [['vermelho', '#c40000'], ['preto', '#111111'], ['azul', '#1b84b8'], ['branco', '#ffffff']]) {
  const b = document.createElement('button');
  b.dataset.cor = cor; b.style.background = cor; b.setAttribute('aria-label', 'Cor ' + nome);
  b.onclick = () => { if (!selected?.seta || !pode()) return; selected.seta = corSeta = cor; renderMarkers(); mudou(); };
  $('cores').append(b);
}

/* Seta reta: arrastar no mapa do início até a ponta */
function modoSeta(liga) {
  desenhando = liga;
  document.body.classList.toggle('desenhando', liga);
  $('setaReta').setAttribute('aria-pressed', liga);
  $('setaReta').textContent = liga ? 'Arraste no mapa (Esc cancela)' : 'Desenhar seta reta';
}
$('setaReta').onclick = () => { if (!currentMap) return M.avisar('Envie um mapa primeiro.'); if (pode()) modoSeta(!desenhando); };
function desenharSeta(e) {
  e.preventDefault();
  const r = stage.getBoundingClientRect(), x0 = e.clientX - r.left, y0 = e.clientY - r.top;
  const previa = document.createElement('img');
  let m = null;
  const medir = (ev) => {
    const x = Math.min(r.width, Math.max(0, ev.clientX - r.left)), y = Math.min(r.height, Math.max(0, ev.clientY - r.top)), l = Math.hypot(x - x0, y - y0);
    if (l < 8) return { seta: corSeta, x: Math.min(1, x0 / r.width + 0.06), y: y0 / r.height, size: 12, rot: 0 };   // só um clique: seta padrão para a direita
    return { seta: corSeta, x: (x0 + x) / 2 / r.width, y: (y0 + y) / 2 / r.height, size: Math.min(150, Math.max(3, Math.round(l / r.width * 1000) / 10)), rot: Math.round(Math.atan2(y - y0, x - x0) * 1800 / Math.PI) / 10 };
  };
  const move = (ev) => { if (ev.pointerId !== e.pointerId) return; m = medir(ev); previa.src = srcDe(m); applyStyle(previa, m); };
  const fim = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', fim); window.removeEventListener('pointercancel', fim);
    mexendo = false; previa.remove(); modoSeta(false);
    if (ev.type === 'pointercancel') return;
    m = medir(ev); addMarker({ seta: m.seta }, m.x, m.y, m.size, m.rot);
  };
  mexendo = true; previa.className = 'marker'; stage.append(previa); move(e);
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', fim); window.addEventListener('pointercancel', fim);
}
$('clear').onclick = () => { if (!pode()) return; markers().length = 0; selected = null; renderMarkers(); mudou(); };
$('nome').oninput = () => { currentMap.nome = $('nome').value.trim() || 'Mapa'; mudou(); };
$('excluir').onclick = () => M.excluir();
$('compartilhar').onclick = () => M.mover();
stage.addEventListener('pointerdown', (e) => { if (desenhando) return desenharSeta(e); selected = null; renderMarkers(); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && desenhando && !mexendo) return modoSeta(false);
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !/INPUT|TEXTAREA/.test(e.target.tagName)) removeSelected();
});

function readFiles(input, cb) {
  input.onchange = async () => { const fs = [...input.files]; input.value = ''; for (const f of fs) await cb(f); };
}
readFiles($('mapUpload'), M.novo);
readFiles($('iconUpload'), M.novoIcone);
$('mapColar').onclick = () => M.colar();
document.addEventListener('paste', M.aoColar);

const caption = $('caption');
const FONT_K = 0.024;
const fitCaption = () => {
  caption.style.fontSize = stage.clientWidth * FONT_K + 'px';
  caption.style.height = 'auto';
  caption.style.height = caption.scrollHeight + 'px';
};
caption.addEventListener('input', () => { if (pode()) { currentMap.texto = caption.value; mudou(); } fitCaption(); });
new ResizeObserver(fitCaption).observe(stage);

function wrapText(ctx, text, maxW) {
  const lines = [];
  for (const par of text.split('\n')) {
    let line = '';
    for (const word of par.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = word; } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

const loadImage = (src) => new Promise((res, rej) => {
  const i = new Image();
  i.onload = () => res(i);
  i.onerror = rej;
  i.src = src;
});

/* Desenha o mapa com os ícones e a faixa de texto */
async function compose(map) {
  const base = await loadImage(mostra(map.img));
  const W = base.naturalWidth || 1600, H = base.naturalHeight || 1000;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const text = (map.texto || '').trim();
  const fs = W * FONT_K, font = `600 ${fs}px Arial, Helvetica, sans-serif`;
  ctx.font = font;
  const lines = text ? wrapText(ctx, text, W - 1.6 * fs) : [];
  const band = lines.length ? Math.ceil(lines.length * fs * 1.3 + fs) : 0;
  c.width = W; c.height = H + band;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(base, 0, 0, W, H);
  for (const m of map.items) {
    const img = await loadImage(srcDe(m));
    const w = (m.size / 100) * W;
    const h = w * (img.naturalHeight / img.naturalWidth || 1);
    ctx.save();
    ctx.translate(m.x * W, m.y * H);
    ctx.rotate((m.rot * Math.PI) / 180);
    if (m.esp) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  if (band) {
    ctx.fillStyle = '#d92b2b';
    ctx.fillRect(0, H, W, band);
    ctx.fillStyle = '#000';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, 0.8 * fs, H + 0.5 * fs + (i + 0.5) * fs * 1.3));
  }
  return c;
}
const toBlob = (c, type) => new Promise((ok) => c.toBlob(ok, type, 0.92));

$('download').onclick = async () => {
  const fmt = $('format').value, map = currentMap;
  let blob;
  try { blob = await toBlob(await compose(map), 'image/' + fmt); } catch (e) {
    if (e.name !== 'SecurityError') throw e;   // aberto direto do arquivo, o navegador bloqueia o download
    return M.avisar('Para baixar a imagem, abra o site pelo endereço online. Direto do arquivo, o navegador não permite.');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mapa-${map.nome.replace(/[\\/:*?"<>|]+/g, '-')}.${fmt === 'jpeg' ? 'jpg' : fmt}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* Usado pela página de fora */
window.MapasDIE = {
  abrir: abrirMapa, atualizar: () => { currentMap = M.atual(); mostrarMapa(); }, listar: renderMaps, icones: renderIcons,
  ocupado: () => mexendo || [caption, $('nome'), $('size'), $('rot')].includes(document.activeElement) && document.hasFocus(),
  imagem: async (m) => toBlob(await compose(m), 'image/png'),
};

renderIcons();
