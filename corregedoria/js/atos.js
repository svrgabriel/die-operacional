/* Desenha as imagens: inclusão em lista restritiva (blacklist) e advertência. O bot pode usar os mesmos textos. */
const Atos = (() => {
  const SERIFA = '"Times New Roman","Liberation Serif",Tinos,Times,serif', TIT = '"Barlow Condensed"';
  let pronto;
  const preparar = () => (pronto ||= (async () => {
    const img = new Image(); img.src = 'img/emblema.webp';
    await Promise.all([img.decode(), document.fonts.load(`600 40px ${TIT}`), document.fonts.load('60px "Mao"')]);
    return img;
  })());
  function tela(w, h) { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2); return [c, x]; }
  const linha = (x, x1, y1, x2, y2, larg = 2, cor = '#111') => { x.strokeStyle = cor; x.lineWidth = larg; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); };
  function ajustar(x, t, max, tam, fonte) { do { x.font = fonte(tam); } while (x.measureText(t).width > max && --tam > 10); }
  /* Parágrafo com trechos em **negrito**. Devolve o y final; com desenhar=false, só mede. */
  function paragrafo(x, texto, px, py, larg, tam, { familia = SERIFA, entre = 1.3, justo = true, desenhar = true, normal = '', forte = 'bold' } = {}) {
    const palavras = [];
    texto.split('**').forEach((p, i) => p.split(/(\s+)/).forEach((t) => { if (!t) return; if (/^\s+$/.test(t)) palavras.push(null); else palavras.push({ t, n: i % 2 === 1 }); }));
    const fonte = (n) => `${n ? forte : normal} ${tam}px ${familia}`, mede = (w) => { x.font = fonte(w.n); return x.measureText(w.t).width; };
    // junta pedaços sem espaço entre eles ("**DJ**,") em um grupo só
    const grupos = []; let novo = true;
    for (const w of palavras) { if (!w) { novo = true; continue; }
      let resto = w.t;
      while (resto) { let n = resto.length; while (n > 1 && mede({ t: resto.slice(0, n), n: w.n }) > larg) n--;
        const q = { t: resto.slice(0, n), n: w.n }; q.w = mede(q); resto = resto.slice(n);
        if (novo || (grupos.at(-1).w + q.w > larg)) grupos.push({ ps: [q], w: q.w }); else { grupos.at(-1).ps.push(q); grupos.at(-1).w += q.w; }
        novo = !!resto; } }
    x.font = fonte(false); const esp = x.measureText(' ').width, linhas = [[]]; let soma = 0;
    for (const g of grupos) { const l = linhas.at(-1); if (l.length && soma + esp + g.w > larg) { linhas.push([g]); soma = g.w; } else { soma += (l.length ? esp : 0) + g.w; l.push(g); } }
    linhas.forEach((l, i) => {
      py += tam * entre;
      if (!desenhar) return;
      const cheio = l.reduce((s, g) => s + g.w, 0), vao = justo && i < linhas.length - 1 && l.length > 1 ? (larg - cheio) / (l.length - 1) : esp;
      let cx = px;
      for (const g of l) { for (const p of g.ps) { x.font = fonte(p.n); x.fillText(p.t, cx, py); cx += p.w; } cx += vao; }
    });
    return py;
  }
  function louros(x, cx, cy, r, cor) {
    x.fillStyle = cor;
    for (const s of [-1, 1]) for (let i = 0; i < 8; i++) for (const f of [-1, 1]) {
      const a = Math.PI / 2 - s * (0.35 + i * 0.27), lx = cx + Math.cos(a) * (r + f * r * .13), ly = cy + Math.sin(a) * (r + f * r * .13);
      x.beginPath(); x.ellipse(lx, ly, r * .2, r * .075, a + s * (-Math.PI / 2 + f * s * .6) , 0, 7); x.fill();
    }
  }
  function punhal(x, cx, y, h, cor) {
    const w = h * .07; x.fillStyle = cor; x.beginPath(); x.moveTo(cx, y); x.lineTo(cx + w, y + h * .14); x.lineTo(cx + w, y + h * .62); x.lineTo(cx - w, y + h * .62); x.lineTo(cx - w, y + h * .14); x.fill();
    x.fillRect(cx - w * 2.6, y + h * .62, w * 5.2, h * .045); x.fillRect(cx - w * .7, y + h * .66, w * 1.4, h * .27); x.beginPath(); x.arc(cx, y + h * .95, w, 0, 7); x.fill();
  }
  function escudo(x, l, t, w, h) {
    const forma = (m) => { x.beginPath(); x.moveTo(l + m, t + m); x.lineTo(l + w - m, t + m); x.lineTo(l + w - m, t + h * .6); x.quadraticCurveTo(l + w - m, t + h * .88, l + w / 2, t + h - m); x.quadraticCurveTo(l + m, t + h * .88, l + m, t + h * .6); x.closePath(); };
    x.strokeStyle = '#111'; x.lineWidth = 4; forma(0); x.stroke(); x.lineWidth = 1.5; forma(6); x.stroke();
    x.fillStyle = '#111'; x.fillRect(l, t, w, 35); x.fillStyle = '#eee'; x.textAlign = 'center'; x.font = `bold 23px ${SERIFA}`; x.fillText('PMERJ', l + w / 2, t + 26);
    louros(x, l + w / 2, t + 88, 40, '#111'); x.fillStyle = '#111'; x.font = `bold 12px ${SERIFA}`; x.fillText('C.R.P', l + w / 2, t + 84); x.font = `bold 21px ${SERIFA}`; x.fillText('1809', l + w / 2, t + 105);
  }
  function blacklistTextos(d) {
    return [
      `Eu, **${d.assina.toUpperCase()}, ${d.assinaPosto.toUpperCase()}** do BOPE, no uso de minhas atribuições administrativas, resolvo:`,
      `**INCLUIR EM LISTA RESTRITIVA**, o ${d.posto.toLowerCase() === 'rct' ? 'recruta' : d.posto} **${d.nome}**, portador do **RG ${d.rg}** e até então integrante da corporação.`,
      `**Motivo: ${d.motivo.replace(/[.\s]+$/, '')}.**`,
      'A partir deste ato administrativo, o membro deixa de exercer qualquer função, autoridade ou responsabilidade vinculada à corporação.',
      `O desligamento fica devidamente registrado pelo **${d.assinaPosto} ${d.assina}.**`,
    ].map((t) => t.replace(/\*{3,}/g, '**'));
  }
  async function blacklist(d) {
    const emblema = await preparar(), W = 832, H = 1247, [c, x] = tela(W, H);
    x.fillStyle = '#d2d0ce'; x.fillRect(0, 0, W, H);
    // papel: granulado leve, sempre igual
    let s = 7; const ale = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26000; i++) { x.fillStyle = ale() > .5 ? '#ffffff22' : '#00000012'; x.fillRect(ale() * W, ale() * H, 1 + ale() * 2, 1 + ale()); }
    const canto = (...ps) => { x.beginPath(); ps.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.fill(); };
    x.strokeStyle = '#111'; x.lineWidth = 3; x.strokeRect(11, 11, W - 22, H - 22);
    x.fillStyle = '#b30f0f'; canto([11, 11], [96, 11], [11, 98]); x.fillStyle = '#eee'; canto([11, 11], [82, 11], [11, 84]); x.fillStyle = '#0b0b0b'; canto([11, 11], [72, 11], [11, 74]);
    x.fillStyle = '#b30f0f'; canto([W - 11, H - 11], [W - 11, H - 172], [W - 170, H - 11]); x.fillStyle = '#eee'; canto([W - 11, H - 11], [W - 11, H - 148], [W - 146, H - 11]); x.fillStyle = '#0b0b0b'; canto([W - 11, H - 11], [W - 11, H - 134], [W - 132, H - 11]);
    x.drawImage(emblema, 42, 62, 166, 166); escudo(x, 650, 74, 124, 158);
    x.textAlign = 'center'; x.fillStyle = '#111';
    ajustar(x, 'POLÍCIA MILITAR DO ESTADO DO RIO DE JANEIRO', 404, 19, (t) => `${t}px ${SERIFA}`); x.fillText('POLÍCIA MILITAR DO ESTADO DO RIO DE JANEIRO', 427, 77);
    x.font = `600 96px ${TIT}`; x.letterSpacing = '6px'; x.fillText('BOPE', 430, 157); x.letterSpacing = '0px';
    x.font = `600 23px ${TIT}`; x.fillText('BATALHÃO DE OPERAÇÕES ESPECIAIS', 427, 187); linha(x, 219, 211, 618, 211);
    x.font = `14px ${SERIFA}`; x.letterSpacing = '2px'; x.fillText('DISCIPLINA   |   CONDUTA   |   POSTURA', 420, 231); x.letterSpacing = '0px';
    x.font = `bold 39px ${SERIFA}`; x.fillText('ATO ADMINISTRATIVO', 416, 325); linha(x, 37, 310, 176, 310); linha(x, 656, 310, 794, 310);
    ajustar(x, 'INCLUSÃO EM LISTA RESTRITIVA', 738, 46, (t) => `bold ${t}px ${SERIFA}`); x.fillText('INCLUSÃO EM LISTA RESTRITIVA', 416, 384); linha(x, 229, 406, 604, 406, 4);
    x.textAlign = 'left';
    const ts = blacklistTextos(d); let tam = 24;
    const corpo = (desenhar) => { let y = 420; ts.forEach((t, i) => { y = paragrafo(x, t, 67, y, 706, i === 2 ? tam + 2 : tam, { desenhar }) + tam * 1.05; }); return y; };
    while (corpo(false) > 885 && tam > 13) tam -= .5;
    corpo(true);
    x.textAlign = 'right'; x.font = `24px ${SERIFA}`; x.fillText(dia(d.criado), 776, 900);
    x.textAlign = 'center'; ajustar(x, d.assina, 360, 92, (t) => `${t}px "Mao"`); x.save(); x.translate(416, 956); x.rotate(-.05); x.fillText(d.assina, 0, 0); x.restore();
    linha(x, 206, 969, 626, 969, 3);
    ajustar(x, d.assina, 500, 27, (t) => `bold ${t}px ${SERIFA}`); x.fillText(d.assina, 416, 999); ajustar(x, d.assinaPosto, 500, 25, (t) => `bold ${t}px ${SERIFA}`); x.fillText(d.assinaPosto, 416, 1026);
    louros(x, 416, 1112, 42, '#111'); punhal(x, 416, 1060, 104, '#111'); linha(x, 91, 1122, 348, 1122); linha(x, 484, 1122, 740, 1122);
    x.font = `20px ${SERIFA}`; x.letterSpacing = '1.5px'; x.fillText('BOPE • CORREGEDORIA', 416, 1191); x.letterSpacing = '0px';
    return c;
  }
  async function advertencia(d) {
    const emblema = await preparar(), g = INFRACOES[d.grau], W = 1000, L = 60, SANS = '"Segoe UI",Roboto,Arial,sans-serif';
    const [, m] = tela(10, 10), op = { familia: SANS, justo: false, entre: 1.4, forte: '600' };
    const infr = `**${d.item}.** ${d.infracao}`, obs = d.observacao ? `**Observação:** ${d.observacao}` : '';
    const h1 = paragrafo(m, infr, 0, 0, W - 2 * L - 48, 27, { ...op, desenhar: false }), h2 = obs ? paragrafo(m, obs, 0, 0, W - 2 * L, 22, { ...op, desenhar: false }) + 30 : 0;
    const H = 480 + h1 + h2 + (d.exoneracao ? 76 : 0), [c, x] = tela(W, H);
    x.fillStyle = '#0b0b0b'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#333'; x.lineWidth = 2; x.strokeRect(14, 14, W - 28, H - 28); x.fillStyle = '#c40000'; x.fillRect(14, 14, W - 28, 6);
    x.drawImage(emblema, L, 46, 150, 150);
    x.fillStyle = '#b8b8b8'; x.font = `600 27px ${TIT}`; x.letterSpacing = '2px'; x.fillText('CORREGEDORIA DO BOPE', 238, 92); x.letterSpacing = '1px';
    x.fillStyle = g.cor; x.font = `600 76px ${TIT}`; x.fillText(`ADVERTÊNCIA ${g.nome.toUpperCase()}`, 236, 164); x.letterSpacing = '0px';
    const campo = (r, v, px, y, max) => { x.fillStyle = '#9a9a9a'; x.font = `18px ${SANS}`; x.fillText(r, px, y); x.fillStyle = '#fff'; ajustar(x, v, max, 28, (t) => `600 ${t}px ${SANS}`); x.fillText(v, px, y + 34); };
    campo('Militar', d.nome, L, 246, 400); campo('Posto', d.posto, 480, 246, 230); campo('RG', d.rg, 740, 246, 200);
    let y = 316; x.fillStyle = '#161616'; x.fillRect(L, y, W - 2 * L, h1 + 40); x.strokeStyle = g.cor; x.strokeRect(L, y, W - 2 * L, h1 + 40);
    x.fillStyle = '#fff'; y = paragrafo(x, infr, L + 24, y + 12, W - 2 * L - 48, 27, op) + 28;
    if (obs) { x.fillStyle = '#ddd'; y = paragrafo(x, obs, L, y + 14, W - 2 * L, 22, op) + 16; }
    if (d.exoneracao) { x.fillStyle = '#4a0808'; x.fillRect(L, y + 20, W - 2 * L, 50); x.fillStyle = '#fff'; x.font = `600 27px ${TIT}`; x.fillText('EXONERAÇÃO IMEDIATA', L + 20, y + 54); }
    campo('Aplicada por', `${d.assinaPosto} ${d.assina}`, L, H - 92, 600); campo('Data', dia(d.criado), 740, H - 92, 200);
    return c;
  }
  return { blacklist, advertencia };
})();
