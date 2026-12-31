/* Monta o PDF do relatório (A4, em milímetros) com a biblioteca jsPDF, carregada só na hora de baixar */
const RelatorioPDF = (() => {
  const M = 16, LARG = 210 - 2 * M, TOPO = 16, FIM = 297 - 18, VAO = 5;
  const PRETO = [26, 26, 28], CINZA = [85, 88, 92], VERMELHO = [196, 0, 0];

  let lib;
  const biblioteca = () => (lib ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/jspdf.umd.min.js'; s.onload = () => ok(window.jspdf.jsPDF); s.onerror = () => { lib = null; s.remove(); no(new Error('jsPDF')); };
    document.head.append(s);
  }));

  // as fontes padrão do PDF não têm emoji nem alguns símbolos
  const TROCAS = { '\u2192': '->', '\u2190': '<-', '\u2713': 'x', '\u2714': 'x', '\t': '    ' };
  const limpo = (t) => (t || '').normalize('NFC').replace(/[\u2192\u2190\u2713\u2714\t]/g, (c) => TROCAS[c])
    .replace(/[^\n\x20-\x7e\xa0-\xff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/g, '');

  const abrirImagem = (src, cors) => new Promise((ok, no) => {
    const i = new Image(), t = setTimeout(() => no(new Error('tempo')), 6000);
    if (cors) i.crossOrigin = 'anonymous';
    i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); no(new Error('imagem')); };
    i.src = src;
  });
  function tela(i, w, h, redonda) {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = w; c.height = h;
    if (redonda) { x.beginPath(); x.arc(w / 2, h / 2, w / 2, 0, 7); x.clip(); }
    const k = Math.max(w / i.naturalWidth, h / i.naturalHeight);
    x.drawImage(i, (w - i.naturalWidth * k) / 2, (h - i.naturalHeight * k) / 2, i.naturalWidth * k, i.naturalHeight * k);
    return c.toDataURL(redonda ? 'image/png' : 'image/jpeg', .85);
  }

  async function recortada(b) {
    const i = await abrirImagem(b.img), c = b.corte;
    if (!c) return { dados: b.img, r: i.naturalWidth / i.naturalHeight };
    const t = document.createElement('canvas'), W = i.naturalWidth, H = i.naturalHeight;
    t.width = Math.max(1, Math.round(c.w * W)); t.height = Math.max(1, Math.round(c.h * H));
    t.getContext('2d').drawImage(i, c.x * W, c.y * H, c.w * W, c.h * H, 0, 0, t.width, t.height);
    return { dados: t.toDataURL('image/jpeg', .92), r: t.width / t.height };
  }

  /* info: { titulo, tipo, dados: [[nome, valor]], blocos, capaDe(url), quadroDe(bloco) } */
  async function gerar(info) {
    const JsPDF = await biblioteca();
    const p = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
    let y = TOPO;
    const fonte = (tam, estilo = 'normal', cor = PRETO) => { p.setFont('helvetica', estilo); p.setFontSize(tam); p.setTextColor(...cor); };
    const altura = (tam) => tam * .3528 * 1.4;
    const linhas = (t, larg) => (limpo(t).trim() ? p.splitTextToSize(limpo(t), larg) : []);
    const pagina = () => { p.addPage('a4', 'p'); y = TOPO; };
    const deitadas = new Set();   // páginas em paisagem
    const cabe = (h) => { if (y + h > FIM && y > TOPO) pagina(); };
    const texto = (ls, tam, x = M) => { for (const l of ls) { cabe(altura(tam)); p.text(l, x, y + tam * .3528); y += altura(tam); } };

    // cabeçalho
    try { p.addImage(tela(await abrirImagem('img/emblema.png'), 384, 384, true), 'PNG', M, y, 17, 17); } catch { /* aberto direto do arquivo: segue sem o emblema */ }
    fonte(14, 'bold'); p.text('BOPE - DIE', M + 22, y + 7.5);
    fonte(11, 'normal', CINZA); p.text(info.tipo, M + 22, y + 13.5);
    y += 22; p.setDrawColor(...VERMELHO); p.setLineWidth(.8); p.line(M, y, M + LARG, y); y += 7;

    fonte(20, 'bold'); texto(linhas(info.titulo || 'Sem título', LARG), 20); y += 3;

    const dados = info.dados.filter(([, v]) => limpo(v).trim()), meia = (LARG - 8) / 2;
    for (let n = 0; n < dados.length; n += 2) {
      const par = dados.slice(n, n + 2).map(([nome, v]) => { fonte(10.5); return [nome, linhas(v, meia)]; });
      const h = 5 + Math.max(...par.map(([, l]) => l.length)) * altura(10.5) + 3;
      cabe(h);
      par.forEach(([nome, ls], k) => {
        const x = M + k * (meia + 8);
        fonte(8.5, 'normal', CINZA); p.text(nome, x, y + 3);
        fonte(10.5); ls.forEach((l, j) => p.text(l, x, y + 8 + j * altura(10.5)));
      });
      y += h;
    }
    y += 4;

    // imagens e vídeos lado a lado, conforme o tamanho
    const larguras = { p: (LARG - 2 * VAO) / 3, m: (LARG - VAO) / 2, g: LARG };
    let fila = [];
    const soltar = () => {
      if (!fila.length) return;
      cabe(Math.min(Math.max(...fila.map((c) => c.h)), FIM - TOPO));
      const y0 = y;
      let x = M, abaixo = y0;
      for (const c of fila) { abaixo = Math.max(abaixo, c.pintar(x, y0)); x += c.w + VAO; }
      y = abaixo + VAO; fila = [];
    };
    const empilhar = (c) => {
      if (fila.reduce((s, f) => s + f.w + VAO, 0) + c.w > LARG + .1) soltar();
      fila.push(c);
    };

    const linkQuadro = (url, x, yy) => { fonte(10, 'bold', [160, 18, 18]); p.textWithLink('Abrir quadro em tamanho grande', x, yy, { url }); };
    const formato = (dados) => /^data:image\/(\w+)/.exec(dados)[1].toUpperCase();
    /* Imagem numa página só dela, em pé ou deitada: vale a posição em que ela fica maior no A4 */
    const paginaInteira = (b, img, titulo) => {
      soltar();
      const larg = (l, a) => Math.min(l - 20, (a - 30) * img.r);
      const deitada = larg(297, 210) > larg(210, 297), PL = deitada ? 297 : 210, PA = deitada ? 210 : 297, m = 10;
      p.addPage('a4', deitada ? 'l' : 'p');
      if (deitada) deitadas.add(p.getNumberOfPages());
      fonte(13, 'bold'); const tituloPag = linhas(titulo || '', PL - 2 * m); const topo = m + (tituloPag.length ? tituloPag.length * altura(13) + 2 : 0);
      tituloPag.forEach((l, j) => p.text(l, m, m + 13 * .3528 + j * altura(13)));
      fonte(9.5, 'normal', [60, 63, 67]);
      const leg = linhas(b.legenda, PL - 2 * m).slice(0, 8), url = info.quadroDe(b), hu = url ? 6 : 0, hl = hu + (leg.length ? 2 + leg.length * altura(9.5) : 0);
      const w = Math.min(PL - 2 * m, (PA - topo - 15 - hl) * img.r), h = w / img.r, x = (PL - w) / 2;
      p.addImage(img.dados, formato(img.dados), x, topo, w, h, undefined, 'FAST');
      p.setDrawColor(207, 209, 211); p.setLineWidth(.2); p.rect(x, topo, w, h);
      if (url) linkQuadro(url, x, topo + h + 5);
      fonte(9.5, 'normal', [60, 63, 67]);
      leg.forEach((l, j) => p.text(l, x, topo + h + hu + 5 + j * altura(9.5)));
      y = FIM + 1;   // o que vier depois começa em página nova
    };

    let tituloSolto = '';   // título sem texto logo antes de uma página inteira: vai junto com a imagem
    for (const [n, b] of info.blocos.entries()) {
      if (b.tipo === 'secao') {
        soltar();
        fonte(13, 'bold'); const t = linhas(b.titulo, LARG);
        fonte(11); const corpo = linhas(b.texto, LARG);
        // seção sem texto só entra se for o título de imagens ou vídeos logo abaixo
        if (!corpo.length && (!t.length || (info.blocos[n + 1]?.tipo ?? 'secao') === 'secao')) continue;
        if (!corpo.length && info.blocos[n + 1].tipo === 'imagem' && info.blocos[n + 1].tam === 'f') { tituloSolto = b.titulo; continue; }
        cabe(t.length * altura(13) + Math.min(2, corpo.length) * altura(11));   // título nunca fica sozinho no fim da página
        fonte(13, 'bold'); texto(t, 13); if (t.length) y += 1;
        fonte(11); texto(corpo, 11); y += 5;
        continue;
      }
      let w = larguras[b.tam] || LARG, h, img = null, capa = null;
      fonte(9.5); const leg = linhas(b.legenda, w).slice(0, 40);
      const hLeg = leg.length ? 2 + leg.length * altura(9.5) : 0;
      if (b.tipo === 'imagem') {
        img = await recortada(b);
        if (b.tam === 'f') { paginaInteira(b, img, tituloSolto); tituloSolto = ''; continue; }
        h = w / img.r;
      } else {
        h = w * 9 / 16;
        const url = info.capaDe(b.url);
        if (url) try { capa = tela(await abrirImagem(url, true), 960, 540); } catch { /* sem internet ou bloqueado: fica o fundo escuro */ }
      }
      const quadro = info.quadroDe(b), hLink = b.tipo === 'video' || quadro ? 5 : 0, max = FIM - TOPO - hLeg - hLink;
      const wi = h > max ? w * max / h : w; h = Math.min(h, max);
      empilhar({ w, h: h + hLeg + hLink, pintar: (x, y0) => {
        if (img) {
          p.addImage(img.dados, formato(img.dados), x, y0, wi, h, undefined, 'FAST');
          p.setDrawColor(207, 209, 211); p.setLineWidth(.2); p.rect(x, y0, wi, h);
        } else {
          p.setFillColor(23, 24, 26); p.rect(x, y0, wi, h, 'F');
          if (capa) p.addImage(capa, 'JPEG', x, y0, wi, h, undefined, 'FAST');
          const cx = x + wi / 2, cy = y0 + h / 2;
          p.setFillColor(...VERMELHO); p.roundedRect(cx - 7, cy - 5, 14, 10, 2, 2, 'F');
          p.setFillColor(255, 255, 255); p.triangle(cx - 2, cy - 2.6, cx - 2, cy + 2.6, cx + 3, cy, 'F');
          p.link(x, y0, wi, h, { url: b.url });
        }
        let yy = y0 + h;
        if (quadro) { linkQuadro(quadro, x, yy + 4.5); yy += hLink; } else if (hLink) {
          fonte(8.5, 'normal', [160, 18, 18]);
          let t = limpo(b.url);
          if (p.getTextWidth(t) > w) { while (t && p.getTextWidth(t + '...') > w) t = t.slice(0, -1); t += '...'; }
          p.textWithLink(t, x, yy + 4, { url: b.url }); yy += hLink;
        }
        if (leg.length) { fonte(9.5, 'normal', [60, 63, 67]); leg.forEach((l, j) => p.text(l, x, yy + 5 + j * altura(9.5))); yy += hLeg; }
        return yy;
      } });
    }
    soltar();

    const total = p.getNumberOfPages();
    for (let n = 1; n <= total; n++) { p.setPage(n); fonte(8.5, 'normal', CINZA); p.text(`Página ${n} de ${total}`, deitadas.has(n) ? 287 : M + LARG, (deitadas.has(n) ? 210 : 297) - 7, { align: 'right' }); }
    p.setProperties({ title: info.titulo || info.tipo });
    return p.output('blob');
  }

  return { gerar };
})();
