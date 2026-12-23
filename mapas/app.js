const $ = (id) => document.getElementById(id);
const stage = $('stage'), mapImg = $('map');

const maps = [];
const icons = [
  ['lombada', 'Lombada'], ['caveirao-bope', 'Caveirão do BOPE'], ['helicoptero', 'Helicóptero'],
  ['moto-rocam', 'Moto ROCAM'], ['vw-jetta', 'VW Jetta'], ['soldado-bope', 'Soldado do BOPE'],
].map(([f, name]) => ({ src: `assets/icons/${f}.png`, name }));

let currentMap = null;
let selected = null;
let nextId = 1;
const markersByMap = new Map();
const markers = () => markersByMap.get(currentMap) || [];

function renderMaps() {
  $('maps').replaceChildren(...maps.map((m) => {
    const b = document.createElement('button');
    b.title = m.name;
    b.className = m === currentMap ? 'active' : '';
    const img = document.createElement('img');
    img.src = m.src;
    img.alt = m.name;
    b.append(img);
    b.onclick = () => selectMap(m);
    return b;
  }));
}

function selectMap(m) {
  currentMap = m;
  if (!markersByMap.has(m)) markersByMap.set(m, []);
  selected = null;
  mapImg.src = m.src;
  $('board').hidden = false;
  caption.value = m.text || '';
  $('empty').hidden = true;
  $('download').disabled = false;
  renderMaps();
  renderMarkers();
}

function renderIcons() {
  $('icons').replaceChildren(...icons.map(({ src, name }) => {
    const b = document.createElement('button');
    b.title = name;
    const img = document.createElement('img');
    img.src = src;
    img.alt = name;
    const label = document.createElement('span');
    label.textContent = name;
    b.append(img, label);
    b.addEventListener('pointerdown', (e) => startPaletteDrag(e, src));
    return b;
  }));
}

function startPaletteDrag(e, src) {
  e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY;
  let ghost = null;
  const move = (ev) => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) {
      ghost = document.createElement('img');
      ghost.src = src;
      ghost.className = 'ghost';
      document.body.append(ghost);
    }
    if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; }
  };
  const up = (ev) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (!ghost) return addMarker(src, 0.5, 0.5);
    ghost.remove();
    if (!currentMap) return;
    const r = stage.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) addMarker(src, x, y);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function addMarker(src, x, y, size = 8, rot = 0) {
  if (!currentMap) return alert('Envie um mapa primeiro.');
  const m = { id: nextId++, src, x, y, size, rot };
  markers().push(m);
  selected = m;
  renderMarkers();
}

function applyStyle(el, m) {
  el.style.left = m.x * 100 + '%';
  el.style.top = m.y * 100 + '%';
  el.style.width = m.size + '%';
  el.style.transform = `translate(-50%, -50%) rotate(${m.rot}deg)`;
  el.classList.toggle('selected', m === selected);
}

function renderMarkers() {
  stage.querySelectorAll('.marker').forEach((n) => n.remove());
  for (const m of markers()) {
    const el = document.createElement('img');
    el.src = m.src;
    el.className = 'marker';
    el.draggable = false;
    applyStyle(el, m);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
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
      const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });
    m.el = el;
    stage.append(el);
  }
  updatePanel();
}

function updatePanel() {
  $('selPanel').hidden = !selected;
  if (selected) { $('size').value = selected.size; $('rot').value = selected.rot; }
}

function removeSelected() {
  if (!selected) return;
  const list = markers();
  list.splice(list.indexOf(selected), 1);
  selected = null;
  renderMarkers();
}

$('size').oninput = (e) => { selected.size = +e.target.value; applyStyle(selected.el, selected); };
$('rot').oninput = (e) => { selected.rot = +e.target.value; applyStyle(selected.el, selected); };
$('del').onclick = removeSelected;
$('dup').onclick = () => {
  const s = selected;
  addMarker(s.src, Math.min(1, s.x + 0.03), Math.min(1, s.y + 0.03), s.size, s.rot);
};
$('clear').onclick = () => { markers().length = 0; selected = null; renderMarkers(); };
stage.addEventListener('pointerdown', () => { selected = null; renderMarkers(); });
window.addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !/INPUT|TEXTAREA/.test(e.target.tagName)) removeSelected();
});

function readFiles(input, cb) {
  input.onchange = () => {
    for (const f of input.files) {
      const fr = new FileReader();
      fr.onload = () => cb(fr.result, f.name);
      fr.readAsDataURL(f);
    }
    input.value = '';
  };
}
readFiles($('mapUpload'), (src, name) => {
  if (!/^data:image\/(png|jpeg)/.test(src)) return alert('Envie o mapa em png, jpg ou jpeg.');
  const m = { src, name }; maps.push(m); selectMap(m); });
readFiles($('iconUpload'), (src, name) => { icons.push({ src, name: name.replace(/\.[^.]+$/, '') }); renderIcons(); });

const caption = $('caption');
const FONT_K = 0.024;
const fitCaption = () => {
  caption.style.fontSize = stage.clientWidth * FONT_K + 'px';
  caption.style.height = 'auto';
  caption.style.height = caption.scrollHeight + 'px';
};
caption.addEventListener('input', () => { if (currentMap) currentMap.text = caption.value; fitCaption(); });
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
  const base = await loadImage(map.src);
  const W = base.naturalWidth || 1600, H = base.naturalHeight || 1000;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const text = (map.text || '').trim();
  const fs = W * FONT_K, font = `600 ${fs}px Arial, Helvetica, sans-serif`;
  ctx.font = font;
  const lines = text ? wrapText(ctx, text, W - 1.6 * fs) : [];
  const band = lines.length ? Math.ceil(lines.length * fs * 1.3 + fs) : 0;
  c.width = W; c.height = H + band;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(base, 0, 0, W, H);
  for (const m of markersByMap.get(map) || []) {
    const img = await loadImage(m.src);
    const w = (m.size / 100) * W;
    const h = w * (img.naturalHeight / img.naturalWidth || 1);
    ctx.save();
    ctx.translate(m.x * W, m.y * H);
    ctx.rotate((m.rot * Math.PI) / 180);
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
    return alert('Para baixar a imagem, abra o site pelo endereço online. Direto do arquivo, o navegador não permite.');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mapa-${map.name.replace(/\.[^.]+$/, '')}.${fmt === 'jpeg' ? 'jpg' : fmt}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/* Usado pela aba Relatórios para pegar os mapas já marcados */
window.MapasDIE = {
  lista: () => maps.map((m, n) => ({ n, nome: m.name, texto: m.text || '', src: m.src })),
  imagem: async (n) => toBlob(await compose(maps[n]), 'image/png'),
};

renderIcons();
