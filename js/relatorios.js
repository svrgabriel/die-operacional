/* Área "Relatórios": operações, investigações e planos.
   Ficam no banco da equipe (js/equipe.js), iguais em todos os computadores. */
const Relatorios = (() => {
  const TIPOS = {
    operacao: { nome: 'Operação', titulo: 'Relatório de operação', secoes: ['Objetivo', 'Desenvolvimento', 'Resultado', 'Observações'] },
    investigacao: { nome: 'Investigação', titulo: 'Relatório de investigação', secoes: ['Resumo do caso', 'Suspeitos', 'Provas', 'Conclusão'] },
    plano: { nome: 'Plano', titulo: 'Plano de operação', secoes: ['Objetivo', 'Alvo e local', 'Etapas do plano', 'Riscos e plano B'] },
  };
  const CAMPOS_REL = [['data', 'Data'], ['local', 'Local'], ['responsavel', 'Responsável'], ['equipe', 'Equipe']];
  const TAMANHOS = [['p', 'P', 'Pequeno'], ['m', 'M', 'Médio'], ['g', 'G', 'Grande'], ['f', 'Página', 'Página inteira']];

  let lista = [], rel = null, ativo = null, removidos = [], timer = null, pronto = false, leitura = false;

  /* ---------- armazenamento ---------- */
  const proprios = () => lista.filter((r) => Equipe.espaco(r.id) === 'proprio');
  const partilhaValida = (p) => p && /^[a-f0-9]{24}$/.test(p.id) && typeof p.codigo === 'string' && Array.isArray(p.segredos);
  const gravar = (r) => { vigiarLinks(); return Equipe.salvar('relatorios', r.id); };

  Equipe.colecoes.relatorios = {
    pegar: (id) => lista.find((r) => r.id === id),
    // escrevendo na folha ou com uma janela aberta: espera para não tirar o cursor do lugar
    ocupado: (id) => rel?.id === id && (!!document.activeElement?.closest('#folha .edita') || $('recorte').open || $('partilha').open || $('picker').open || $('regEscolha').open),
    escrever(r) {
      const { id, blocos, partilha, ...campos } = r, ordem = Equipe.emObjeto(blocos);
      for (const b of Object.values(ordem)) if (b.img) b.img = Equipe.refDe(b.img);
      return { ...campos, blocos: ordem };
    },
    ler(id, a) {
      const r = limpar({ ...a, blocos: Equipe.emLista(a.blocos) }, true);
      if (!r) return null;
      r.id = id; r.criado = +a.criado || 0; r.mudou = +a.mudou || 0;
      if (partilhaValida(Equipe.link(id))) r.partilha = Equipe.link(id);
      for (const b of r.blocos) if (b.img) b.img = Equipe.comImagem(b.img);
      return r;
    },
    ligar(id, p) { const r = lista.find((x) => x.id === id); if (r) { if (partilhaValida(p)) r.partilha = p; else delete r.partilha; } },   // link público criado em outro computador
    colocar(id, r) {
      const n = lista.findIndex((x) => x.id === id), aberto = rel?.id === id;
      if (!r) {
        if (n < 0) return;
        lista.splice(n, 1);
        if (!aberto) { if (pronto) renderLista(); return; }
        clearTimeout(timer); timer = null; rel = null;
        if (fora?.id === id) { openArea('compartilhado'); toast('Este relatório não está mais disponível para você.'); } else abrirRel(proprios()[0] || null);
        return;
      }
      if (n < 0) lista.push(r);
      else { if (!r.partilha) delete lista[n].partilha; Object.assign(lista[n], r); }
      if (Equipe.espaco(id) !== 'proprio') Conteudo.mudou();
      vigiarLinks();
      if (!pronto) return;
      renderLista();
      if (aberto) { removidos = []; renderFolha(); completar(rel); } else if (!rel && !fora && area === 'relatorios' && Equipe.espaco(id) === 'proprio') abrirRel(r);
    },
  };
  /* As imagens de um relatório só são baixadas quando ele é aberto */
  async function completar(r) {
    if (await Equipe.resolver(r) && rel === r && !document.activeElement?.closest('#folha .edita')) renderFolha();
    if (await vivificar(r) && rel === r) trocarQuadros();
  }

  /* ---------- quadro sempre atualizado ----------
     O bloco guarda, além da primeira imagem, o conteúdo do quadro (quadro.corpo). A imagem que aparece é desenhada
     na hora: da própria investigação, se a pessoa tem acesso a ela, ou do conteúdo guardado no bloco. Quem edita
     a investigação e o relatório leva a mudança de um para o outro. */
  const vivos = new Map();   // bloco -> { fonte, img, area }
  const vivo = (b) => typeof b.quadro === 'object' && !!b.quadro;
  function corpoDe(c) {
    const a = Equipe.colecoes.investigacoes.escrever(c);
    for (const i of Object.values(a.items)) { delete i.guardada; if (i.semDescricao) delete i.text; }   // o que está escondido no quadro não vai para o relatório
    const t = Equipe.estavel(a);
    return t.includes('"img":"nova"') ? null : t;   // foto que ainda está sendo enviada: fica para a próxima
  }
  const fonteDe = (b) => (cases[b.quadro.id] && corpoDe(cases[b.quadro.id])) || b.quadro.corpo;
  let vezQuadro = Promise.resolve();
  /* Desenha os quadros que mudaram. true: algum mudou */
  function vivificar(r) {
    const faz = async () => {
      let mudou = false;
      for (const b of r.blocos.filter(vivo)) {
        const fonte = fonteDe(b);
        if (vivos.get(b.id)?.fonte === fonte) continue;
        try {
          const c = Equipe.colecoes.investigacoes.ler('quadro', JSON.parse(fonte));
          await Equipe.resolver(c);
          vivos.set(b.id, { ...await boardImage(c), fonte: c.items.some((i) => i.img?.startsWith('ref:')) ? null : fonte });
          mudou = true;
        } catch (e) { console.warn('quadro do relatório', e); }   // fica a última imagem que deu certo
      }
      return mudou;
    };
    return (vezQuadro = vezQuadro.then(faz, faz));
  }
  /* O recorte vale para o mesmo pedaço do quadro, mesmo que a imagem tenha crescido */
  function corteEm(c, area) {
    if (!c?.a) return c;
    const [X, Y, L, A] = c.a, x0 = clamp((X + c.x * L - area[0]) / area[2], 0, 1), y0 = clamp((Y + c.y * A - area[1]) / area[3], 0, 1);
    const x1 = clamp((X + (c.x + c.w) * L - area[0]) / area[2], 0, 1), y1 = clamp((Y + (c.y + c.h) * A - area[1]) / area[3], 0, 1);
    return corteValido({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: area[2] / area[3], a: area });
  }
  function atual(b) { const v = vivo(b) && vivos.get(b.id); return v ? { ...b, img: v.img, corte: corteEm(b.corte, v.area) } : b; }
  /* Cópia para sair do site (link, arquivo, PDF): os quadros viram imagem */
  const semPartilha = ({ partilha, ...r }) => r;
  const paraFora = (r) => ({ ...semPartilha(r), blocos: r.blocos.map((b) => { const x = { ...atual(b) }; if (x.quadro) x.quadro = true; return x; }) });
  function trocarQuadros() {
    for (const b of rel.blocos.filter(vivo)) $('folha').querySelector(`[data-id="${b.id}"] .foto`)?.replaceWith(foto(b));
  }

  let timerQuadro = null;
  function quadroMudou(aqui) { clearTimeout(timerQuadro); timerQuadro = setTimeout(levarQuadros, aqui ? 1200 : 3000); }
  function levarQuadros() {
    for (const r of lista) {
      if (Equipe.espaco(r.id) === 'outro' || !Equipe.podeEditar(r.id)) continue;
      let mudou = false;
      for (const b of r.blocos) {
        if (b.tipo !== 'imagem') continue;
        if (!vivo(b)) {   // quadro colocado antes de existir a atualização automática: reconhece pelo nome, se só houver um igual
          const nome = /^Quadro: (.+)/.exec(b.legenda)?.[1].trim(), iguais = nome ? Object.values(cases).filter((c) => Equipe.espaco(c.id) !== 'outro' && nameOf(c) === nome) : [];
          const corpo = iguais.length === 1 && corpoDe(iguais[0]);
          if (corpo) { b.quadro = { id: iguais[0].id, corpo }; mudou = true; }
          continue;
        }
        const c = cases[b.quadro.id], corpo = c && corpoDe(c);
        if (corpo && corpo !== b.quadro.corpo) { b.quadro = { id: c.id, corpo }; mudou = true; }
      }
      if (mudou) gravar(r);
    }
    if (rel && area === 'relatorios') completar(rel);
    vigiarLinks();
  }

  /* ---------- link público sempre atualizado ----------
     Só o navegador de quem criou o link consegue publicar, então a versão nova sai enquanto essa conta estiver com o site aberto. */
  let timerLinks = null, publicando = false, ultimaVez = 0, errosLink = 0;
  const avisados = new Set();
  const trancar = (id, fn) => (navigator.locks ? navigator.locks.request('die-link-' + id, fn) : fn());
  async function versaoDe(r) {
    const { mudou, ...x } = Equipe.colecoes.relatorios.escrever(r);
    for (const b of r.blocos) if (vivo(b)) { const y = x.blocos[b.id]; y.quadro = fonteDe(b); delete y.img; }
    const t = Equipe.estavel(x);
    if (t.includes('"img":"nova"')) return null;
    return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).slice(0, 40);
  }
  function vigiarLinks(ms = 5000) {
    if (!lista.some((r) => r.partilha)) return;
    clearTimeout(timerLinks); timerLinks = setTimeout(publicarLinks, Math.max(ms, ultimaVez + 15000 - Date.now()));
  }
  async function publicarLinks() {
    if (publicando) return vigiarLinks();
    publicando = true;
    let denovo = false;
    try {
      for (const r of lista.filter((x) => x.partilha)) {
        const v = await versaoDe(r);
        if (!v) { denovo = true; continue; }
        if (r.partilha?.v === v || avisados.has(r.id + v)) continue;
        try { await trancar(r.id, () => publicar(r)); ultimaVez = Date.now(); errosLink = 0; }
        catch (e) {
          console.warn('link do relatório', e);
          if (!['grande', 'negado'].includes(e.message)) { denovo = true; errosLink++; } else {
            avisados.add(r.id + v);
            toast(e.message === 'grande' ? `"${r.titulo || 'Sem título'}" tem imagens demais, e o link compartilhado ficou na versão anterior.` : `O link compartilhado de "${r.titulo || 'Sem título'}" não pôde ser atualizado.`);
          }
        }
      }
    } finally { publicando = false; }
    if (denovo) vigiarLinks(Math.min(300000, 10000 * 2 ** errosLink));
  }
  async function publicar(r) {
    // outro computador com a mesma conta pode ter publicado: vale o que está no banco
    let p;
    try { p = await Equipe.lerLink(r.id); } catch { throw new Error('rede'); }
    if (!partilhaValida(p)) return;
    r.partilha = p;
    const v = await versaoDe(r);
    if (!v || p.v === v) return;
    await prontoParaSair(r);
    const novo = await Compartilhar.atualizar({ ...paraFora(r), partilha: p }, (x) => { r.partilha = x; return guardarPartilha(r); });
    r.partilha = { ...novo, v }; await guardarPartilha(r);
  }
  async function prontoParaSair(r) {
    await Equipe.resolver(r); await vivificar(r);
    if (r.blocos.some((b) => atual(b).img?.startsWith('ref:'))) throw new Error('rede');
  }

  function salvar() { rel.mudou = Date.now(); clearTimeout(timer); timer = setTimeout(flush, 300); }
  async function flush() {
    if (!timer) return;
    clearTimeout(timer); timer = null;
    if (rel) { const r = rel; renderLista(); await gravar(r); }
  }

  /* Só aceita o formato esperado: o arquivo importado pode vir de qualquer lugar */
  function limpar(raw, daEquipe) {
    if (!raw || !Object.hasOwn(TIPOS, raw.tipo) || !Array.isArray(raw.blocos)) return null;
    const t = (v, n = 20000) => (typeof v === 'string' ? v.slice(0, n) : '');
    const r = { id: uid(), tipo: raw.tipo, titulo: t(raw.titulo, 1000), mudou: Date.now(), blocos: [] };
    for (const [k] of CAMPOS_REL) r[k] = t(raw[k], 5000);
    for (const b of raw.blocos) {
      const fixo = daEquipe && b ? { id: b.id, ...(Number.isFinite(b.o) && { o: b.o }) } : { id: uid() };
      const tam = ['p', 'm', 'g', 'f'].includes(b?.tam) ? b.tam : 'g';
      if (b?.tipo === 'secao') r.blocos.push({ ...fixo, tipo: 'secao', titulo: t(b.titulo, 1000), texto: t(b.texto, 200000), ...(b.soTitulo === true && { soTitulo: true }) });
      else if (b?.tipo === 'imagem' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.img) || (daEquipe && b?.tipo === 'imagem' && Equipe.REF.test(b.img))) r.blocos.push({ ...fixo, tipo: 'imagem', img: b.img, legenda: t(b.legenda, 2000), tam, corte: corteValido(b.corte), ...(b.quadro && { quadro: daEquipe && typeof b.quadro.id === 'string' && typeof b.quadro.corpo === 'string' ? { id: b.quadro.id, corpo: b.quadro.corpo } : true }) });
      else if (b?.tipo === 'video' && link(b.url)) r.blocos.push({ ...fixo, tipo: 'video', url: link(b.url).href, legenda: t(b.legenda, 2000), tam });
    }
    return r;
  }

  /* ---------- recorte ---------- */
  // corte: parte visível da imagem, em frações (x, y, w, h), e r = largura / altura da imagem original
  function corteValido(c) {
    const n = (v) => Number.isFinite(v) && v >= 0;
    return c && n(c.x) && n(c.y) && c.w > .01 && c.h > .01 && c.x + c.w <= 1.001 && c.y + c.h <= 1.001 && c.r > .01 && c.r < 100 ? { x: c.x, y: c.y, w: c.w, h: c.h, r: c.r, ...(Array.isArray(c.a) && c.a.length === 4 && c.a.every(Number.isFinite) && c.a[2] > 0 && c.a[3] > 0 && { a: c.a }) } : undefined;
  }
  function foto(b) {
    b = atual(b);
    const m = el('img', 'foto'), c = b.corte; m.src = b.img.startsWith('ref:') ? VAZIA : b.img; m.alt = b.legenda || 'Imagem do relatório';
    if (!c) return m;
    const j = el('div', 'foto janela');
    j.style.aspectRatio = c.w * c.r / c.h; j.style.setProperty('--r', c.w * c.r / c.h);
    m.className = ''; m.style.cssText = `width:${100 / c.w}%;left:${-100 * c.x / c.w}%;top:${-100 * c.y / c.h}%`;
    j.append(m);
    return j;
  }

  /* ---------- quadro em tamanho grande ---------- */
  // quadros colocados antes desta opção são reconhecidos pela legenda que o site escrevia
  const ehQuadro = (b) => b.tipo === 'imagem' && (b.quadro || /^Quadro: /.test(b.legenda));
  /* Endereço para o PDF e a impressão: com link público, quem tem o código abre; sem ele, só quem tem login e acesso ao relatório */
  function enderecoQuadro(r, b) {
    const id = document.body.classList.contains('leitura') ? Compartilhar.idDoLink() : r.partilha?.id;
    return id ? Compartilhar.enderecoDe(id) + '&quadro=' + b.id : location.href.split(/[?#]/)[0] + '#quadro=' + r.id + '.' + b.id;
  }
  function linkQuadro(b) {
    const a = el('a', 'link-quadro', 'Abrir quadro em tamanho grande');
    a.href = enderecoQuadro(rel, b); a.onclick = (e) => { e.preventDefault(); verQuadro(b); };
    return a;
  }
  async function verQuadro(b) {
    const d = $('verQuadro'), area = $('vqArea'), m = $('vqImg'), r = rel;
    await Equipe.resolver(r); await vivificar(r); b = atual(b);
    if (rel !== r || b.img.startsWith('ref:')) return toast('Não foi possível carregar o quadro. Confira sua internet e tente de novo.');
    let src = b.img;
    const i = new Image(); i.src = src;
    try { await i.decode(); } catch { return toast('Não foi possível abrir o quadro.'); }
    if (b.corte) {   // vale o recorte feito no relatório
      const c = b.corte, t = el('canvas'), W = i.naturalWidth, H = i.naturalHeight;
      t.width = Math.max(1, Math.round(c.w * W)); t.height = Math.max(1, Math.round(c.h * H));
      t.getContext('2d').drawImage(i, c.x * W, c.y * H, c.w * W, c.h * H, 0, 0, t.width, t.height);
      src = t.toDataURL('image/jpeg', .92);
    }
    m.src = src; m.alt = b.legenda || 'Quadro'; await m.decode().catch(() => {});
    $('vqNome').textContent = b.legenda.split('\n')[0] || 'Quadro';
    if (!d.open) d.showModal();
    const prop = m.naturalWidth / m.naturalHeight;
    let z = 1;
    const base = () => Math.min(area.clientWidth, area.clientHeight * prop);
    const zoom = (novo, px = area.clientWidth / 2, py = area.clientHeight / 2) => {   // px, py: ponto da tela que fica parado
      const a = area.getBoundingClientRect(), q = m.getBoundingClientRect(), fx = q.width ? (a.left + px - q.left) / q.width : .5, fy = q.height ? (a.top + py - q.top) / q.height : .5;
      z = clamp(novo, 1, 8); m.style.width = base() * z + 'px'; m.style.height = base() * z / prop + 'px'; $('vqTudo').textContent = Math.round(z * 100) + '%';
      const n = m.getBoundingClientRect(); area.scrollLeft += n.left + fx * n.width - a.left - px; area.scrollTop += n.top + fy * n.height - a.top - py;
    };
    $('vqMais').onclick = () => zoom(z * 1.4); $('vqMenos').onclick = () => zoom(z / 1.4); $('vqTudo').onclick = () => zoom(1);
    area.onwheel = (e) => { e.preventDefault(); const a = area.getBoundingClientRect(); zoom(z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - a.left, e.clientY - a.top); };
    area.onpointerdown = (e) => {
      if (e.button || e.pointerType !== 'mouse') return;   // no toque, a própria tela rola
      e.preventDefault(); const x = area.scrollLeft, y = area.scrollTop;
      track(e, (ev) => { area.scrollLeft = x - (ev.clientX - e.clientX); area.scrollTop = y - (ev.clientY - e.clientY); }, () => {});
    };
    const ajustar = () => zoom(z);
    addEventListener('resize', ajustar);
    $('vqFechar').onclick = () => d.close(); d.onclose = () => { removeEventListener('resize', ajustar); m.removeAttribute('src'); };
    zoom(1);
  }
  /* Link do PDF de quem tem login: #quadro=relatório.bloco */
  async function abrirPeloLink() {
    const [, id, bloco] = location.hash.match(/^#quadro=([\w-]{1,40})\.([\w-]{1,40})$/) || [];
    if (!id) return;
    window.history.replaceState(null, '', location.pathname + location.search);
    const r = lista.find((x) => x.id === id);
    if (!r) return toast('Sua conta não tem acesso a este relatório, ou ele foi excluído.');
    if (Equipe.espaco(id) === 'comp') openArea('relatorios', { tipo: 'relatorios', id, volta: 'compartilhado' });
    else { sessionStorage.setItem('die.relatorio', id); openArea('relatorios'); }
    if (rel !== r) await abrirRel(r);
    verBloco(bloco);
  }
  function verBloco(id) {
    const b = rel.blocos.find((x) => x.id === id);
    if (!b || b.tipo !== 'imagem') return toast('Este quadro não está mais no relatório.');
    mostrar(id); return verQuadro(b);
  }

  function recortar(b) {
    const d = $('recorte'), m = $('recImg'), q = $('recQuadro'), r = rel;
    const v = atual(b), area = vivo(b) ? vivos.get(b.id)?.area : null;
    let c = v.corte ? { ...v.corte } : null;
    const pinta = () => {
      q.hidden = !c; $('recOk').disabled = !c;
      if (c) q.style.cssText = `left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%`;
    };
    const aplica = (corte) => { d.close(); if (rel !== r) return; if (corte) b.corte = { ...corte, ...(area && { a: area }) }; else delete b.corte; salvar(); renderFolha(); mostrar(b.id); };
    m.src = v.img; pinta();
    $('recArea').onpointerdown = (e) => {
      if (e.button) return;
      e.preventDefault();
      const a = m.getBoundingClientRect(), p = (ev) => [clamp((ev.clientX - a.left) / a.width, 0, 1), clamp((ev.clientY - a.top) / a.height, 0, 1)], [x, y] = p(e), antes = c;
      track(e, (ev) => { const [u, v] = p(ev); c = { x: Math.min(x, u), y: Math.min(y, v), w: Math.abs(u - x), h: Math.abs(v - y), r: m.naturalWidth / m.naturalHeight }; pinta(); },
        () => { if (c !== antes && (c.w < .03 || c.h < .03)) { c = antes; pinta(); } });
    };
    $('recOk').onclick = () => aplica(c); $('recTudo').onclick = () => aplica(null); $('recNo').onclick = () => d.close();
    d.showModal();
  }

  /* ---------- zoom da folha ---------- */
  let zoomFolha = 1;
  function darZoom(z) {
    const s = $('relStage'), meioY = (s.scrollTop + s.clientHeight / 2) / s.scrollHeight, meioX = (s.scrollLeft + s.clientWidth / 2) / s.scrollWidth;
    zoomFolha = clamp(z, .5, 3); $('folha').style.zoom = zoomFolha; $('relZoomFit').textContent = Math.round(zoomFolha * 100) + '%';
    s.scrollTop = meioY * s.scrollHeight - s.clientHeight / 2; s.scrollLeft = meioX * s.scrollWidth - s.clientWidth / 2;
  }

  /* ---------- vídeos ---------- */
  function link(texto) {
    try {
      const u = new URL(/^https?:\/\//i.test(texto) ? texto : 'https://' + texto);
      return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u : null;
    } catch { return null; }
  }
  function youtube(url) {
    const u = link(url);
    if (!u) return null;
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/) || [])[1];
    if (!/^[\w-]{11}$/.test(id || '')) return null;
    const t = (u.searchParams.get('t') || u.searchParams.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    return { id, inicio: t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0 };
  }

  /* ---------- texto editável ---------- */
  function campo(classe, rotulo, valor, aoMudar, umaLinha, vazio = rotulo) {
    if (leitura) return el('div', ('texto ' + classe).trim(), valor);
    const d = el('div', 'edita ' + classe, valor);
    d.contentEditable = 'true'; d.dataset.vazio = vazio;
    d.setAttribute('role', 'textbox'); d.setAttribute('aria-label', rotulo); if (!umaLinha) d.setAttribute('aria-multiline', 'true');
    d.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (umaLinha) d.blur(); else document.execCommand('insertLineBreak');
    };
    d.onpaste = (e) => {
      if ([...e.clipboardData.files].some((f) => f.type.startsWith('image/'))) return;   // imagem: tratada em colar()
      e.preventDefault(); e.stopPropagation();
      const t = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, umaLinha ? t.replace(/\s+/g, ' ') : t);
    };
    d.oninput = () => {
      const t = d.innerText.replace(/\u00a0/g, ' ');
      if (!t.trim()) d.textContent = '';
      aoMudar(t.trim() ? t.replace(/\n$/, '') : ''); salvar();
    };
    return d;
  }

  /* ---------- folha ---------- */
  const botao = (texto, rotulo, fn, on) => {
    const b = el('button', on ? 'on' : '', texto); b.type = 'button'; b.title = rotulo; b.setAttribute('aria-label', rotulo); b.onclick = fn;
    if (on != null) b.setAttribute('aria-pressed', on);
    return b;
  };

  function video(b) {
    const q = el('div', 'quadro-video'), y = youtube(b.url);
    if (y) {
      const p = el('button', 'capa'); p.type = 'button'; p.setAttribute('aria-label', 'Assistir ao vídeo');
      const m = el('img'); m.alt = ''; m.src = `https://i.ytimg.com/vi/${y.id}/hqdefault.jpg`; m.onerror = () => m.remove();
      p.append(m, el('span', 'play'));
      p.onclick = () => {
        const f = el('iframe');
        f.src = `https://www.youtube-nocookie.com/embed/${y.id}?autoplay=1&start=${y.inicio}`;
        f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
        f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = b.legenda || 'Vídeo do YouTube';
        q.replaceChildren(f);
      };
      q.append(p);
    } else q.append(el('span', 'sem-capa', 'Este link abre em outra página'));
    const a = el('a', 'link-video', b.url); a.href = b.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return [q, a];
  }

  function blocoNode(b, n) {
    const d = el('section', `bloco ${b.tipo} ${b.tam || 'g'}`); d.dataset.id = b.id;
    if (!leitura) d.addEventListener('focusin', () => { ativo = b.id; }), d.addEventListener('pointerdown', () => { ativo = b.id; });
    // título do quadro: sem campo de texto. O segundo caso é o de quadros colocados antes desta mudança
    const soTitulo = b.tipo === 'secao' && !b.texto && (b.soTitulo || (b.titulo.trim() === 'Quadro' && !!rel.blocos[n + 1] && ehQuadro(rel.blocos[n + 1])));
    if (soTitulo) { d.classList.add('so-titulo'); d.append(campo('b-titulo', 'Título da seção', b.titulo, (v) => { b.titulo = v; }, true)); }
    else if (b.tipo === 'secao') d.append(campo('b-titulo', 'Título da seção', b.titulo, (v) => { b.titulo = v; }, true), campo('b-texto', 'Escreva aqui', b.texto, (v) => { b.texto = v; }));
    else {
      if (b.tipo === 'imagem') d.append(foto(b), ...(ehQuadro(b) ? [linkQuadro(b)] : [])); else d.append(...video(b));
      d.append(campo('b-legenda', 'Legenda', b.legenda, (v) => { b.legenda = v; }));
    }
    if (leitura) return d;
    const f = el('div', 'ferramentas');
    if (b.tam) for (const [k, t, nome] of TAMANHOS) f.append(botao(t, nome, () => { b.tam = k; salvar(); renderFolha(); }, b.tam === k));
    if (b.tipo === 'imagem') f.append(botao('Recortar', 'Recortar para aproximar uma parte', () => recortar(b)));
    if (b.tipo === 'video') f.append(botao('Link', 'Trocar o link', () => pedirVideo(b)));
    const cima = botao('↑', 'Mover para cima', () => mover(b, -1)), baixo = botao('↓', 'Mover para baixo', () => mover(b, 1));
    cima.disabled = n === 0; baixo.disabled = n === rel.blocos.length - 1;
    f.append(cima, baixo, botao('×', 'Remover', () => {
      removidos.push({ b, n: rel.blocos.indexOf(b) }); rel.blocos = rel.blocos.filter((x) => x !== b); ativo = null; salvar(); renderFolha();
    }));
    d.append(f);
    return d;
  }

  function mover(b, d) {
    const i = rel.blocos.indexOf(b), j = i + d;
    [rel.blocos[i], rel.blocos[j]] = [rel.blocos[j], rel.blocos[i]];
    salvar(); renderFolha(); mostrar(b.id);
  }
  const mostrar = (id) => $('folha').querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });

  function renderFolha() {
    $('folha').hidden = $('relZoom').hidden = !rel; $('semRel').hidden = !!rel;
    for (const b of $('relSide').querySelectorAll('.precisa-rel')) b.disabled = !rel;
    $('relVolta').disabled = !removidos.length;
    if (!rel) return;
    const topo = el('header', 'f-topo'), marca = el('div'), logo = el('img');
    logo.src = 'img/emblema.png'; logo.alt = 'Emblema da DIE, BOPE';
    marca.append(el('strong', '', 'BOPE - DIE'), el('span', '', TIPOS[rel.tipo].titulo)); topo.append(logo, marca);
    const dados = el('div', 'f-dados');
    for (const [k, nome] of CAMPOS_REL) { if (leitura && !rel[k]) continue; const l = el('div'); l.append(el('span', '', nome), campo('', nome, rel[k], (v) => { rel[k] = v; }, k !== 'equipe', 'Preencher')); dados.append(l); }
    const corpo = el('div', 'f-corpo'); corpo.append(...rel.blocos.filter((b) => !leitura || b.tipo !== 'secao' || b.titulo || b.texto).map(blocoNode));
    $('folha').replaceChildren(topo, campo('f-titulo', 'Título do relatório', rel.titulo, (v) => { rel.titulo = v; }, true), dados, corpo);
  }

  function renderLista() {
    lista.sort((a, b) => b.criado - a.criado);
    $('relLista').replaceChildren(...proprios().map((r) => {
      const b = el('button', 'rel' + (r === rel ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', r === rel);
      b.append(el('span', 'tipo', TIPOS[r.tipo].nome), el('strong', '', r.titulo || 'Sem título'), el('span', 'data', r.data));
      b.onclick = () => { abrirRel(r); closeSide(); };
      return b;
    }));
  }

  async function abrirRel(r) {
    await flush();
    rel = r; ativo = null; removidos = [];
    leitura = !!r && !Equipe.podeEditar(r.id);
    if (r && !fora) sessionStorage.setItem('die.relatorio', r.id);
    renderLista(); renderFolha(); $('relStage').scrollTop = 0;
    if (r) completar(r);
  }

  /* ---------- ações ---------- */
  async function novo(tipo) {
    const r = modelo(tipo, '');
    lista.push(r); gravar(r);
    if (fora) openArea('relatorios');
    await abrirRel(r); closeSide();
    $('folha').querySelector('.f-titulo').focus();
  }

  /* Entra depois do bloco em que a pessoa estava, ou no fim */
  function inserir(novos) {
    const i = rel.blocos.findIndex((b) => b.id === ativo);
    rel.blocos.splice(i < 0 ? rel.blocos.length : i + 1, 0, ...novos);
    ativo = novos[novos.length - 1].id;
    salvar(); renderFolha(); closeSide(); mostrar(novos[0].id); completar(rel);
  }

  async function pedirVideo(b) {
    const r = await ask({ title: b ? 'Trocar o link do vídeo' : 'Adicionar vídeo', text: 'Cole o link do YouTube. Links de outros sites aparecem como botão para abrir.', fields: [{ id: 'url', label: 'Link do vídeo', max: 500 }], ok: b ? 'Trocar' : 'Adicionar' });
    if (!r) return;
    const u = link(r.url);
    if (!u) return toast('Esse link não é válido. Copie o endereço do vídeo e tente de novo.');
    if (b) { b.url = u.href; salvar(); renderFolha(); } else inserir([{ id: uid(), tipo: 'video', url: u.href, legenda: '', tam: 'g' }]);
  }

  const imagem = (img, legenda, tam, quadro) => ({ id: uid(), tipo: 'imagem', img, legenda, tam, ...(quadro && { quadro }) });
  async function doArquivo(f) {
    const r = rel, img = await shrink(f, 1400, 'image/jpeg');
    if (img && rel === r) inserir([imagem(img, '', 'm')]);
  }

  /* ---------- escolher imagens do quadro e dos mapas ---------- */
  function legendaDe(i) {
    if (i.ficha) return CAMPOS.filter(([k]) => i.ficha[k]).map(([k, n]) => `${n}: ${i.ficha[k]}`).join('\n');
    return i.semDescricao ? '' : i.text || '';
  }

  const deRegistrados = () => {
    const r = rel;
    Registrados.escolher(falhaBanco, async (rs) => {
      const novos = [];
      for (const { ficha, img } of rs) { const menor = await deDataUrl(img, 1100); if (menor) novos.push(imagem(menor, legendaDe({ ficha }), 'p')); }
      if (novos.length && rel === r) inserir(novos);
    });
  };

  function escolher() {
    const d = $('picker'), corpo = $('pickCorpo'), marcados = new Map(), r = rel;
    const conta = () => { $('pickOk').disabled = !marcados.size; $('pickOk').textContent = marcados.size ? `Adicionar (${marcados.size})` : 'Adicionar'; };
    const opcao = (visual, nome, gerar) => {
      const b = el('button', 'pick'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      const v = el('span', 'pick-img'); v.append(visual); b.append(v, el('span', 'name', nome));
      b.onclick = () => { if (!marcados.delete(b)) marcados.set(b, gerar); b.setAttribute('aria-pressed', marcados.has(b)); conta(); };
      return b;
    };
    const grupo = (titulo, itens, vazio) => {
      const s = el('section'); s.append(el('h4', '', titulo));
      if (itens.length) { const g = el('div', 'picks'); g.append(...itens); s.append(g); } else s.append(el('p', '', vazio));
      return s;
    };
    const grupos = ids.map((id) => {
      const c = cases[id];
      return grupo('Quadro: ' + nameOf(c), [
        opcao(miniBoard(c, .1), 'Quadro inteiro', async () => {
          const v = await boardImage(c), corpo = corpoDe(c), b = imagem(v.img, 'Quadro: ' + nameOf(c), 'f', corpo ? { id, corpo } : true);
          if (corpo) vivos.set(b.id, { ...v, fonte: corpo });
          return [{ id: uid(), tipo: 'secao', titulo: 'Quadro', texto: '', soTitulo: true }, b];
        }),
        ...c.items.filter((i) => i.img && isFoto(i)).map((i) => opcao(picture(i.img), i.ficha?.nome || i.text || 'Foto', () => imagem(i.img, legendaDe(i), 'p'))),
      ]);
    });
    grupos.push(grupo('Mapas', Mapas.todos().map((m) => opcao(picture(m.img), m.nome, async () => {
      await Equipe.resolver(m);
      return imagem(await shrink(await (await Mapas.carregar()).imagem(m), 1600, 'image/jpeg'), m.texto || '', 'g');
    })), 'Nenhum mapa salvo. Envie e marque um mapa na aba Mapas e volte aqui.'));
    corpo.replaceChildren(...grupos); conta();
    $('pickOk').onclick = async () => {
      $('pickOk').disabled = true; $('pickOk').textContent = 'Adicionando...';
      const novos = [];
      let falhou = false;
      for (const gerar of marcados.values()) {
        try { const bs = [await gerar()].flat(); if (bs.at(-1).img) novos.push(...bs); else falhou = true; } catch { falhou = true; }
      }
      d.close();
      if (novos.length && rel === r) inserir(novos);
      if (falhou) toast(location.protocol === 'file:' ? 'O navegador não gera a imagem do quadro direto do arquivo. Use o site online.' : 'Uma das imagens não pôde ser gerada.');
    };
    d.showModal();
  }

  /* ---------- compartilhar por link ---------- */
  async function copiar(texto, aviso) {
    try { await navigator.clipboard.writeText(texto); toast(aviso); } catch { toast('O navegador não deixou copiar. Selecione o texto e copie com Ctrl+C.'); }
  }
  /* Os segredos do link ficam na conta de quem criou, e precisam estar no banco antes de valer */
  const guardarPartilha = (r) => Equipe.guardarLink(r.id, r.partilha);
  async function compartilhar() {
    await Equipe.resolver(rel);
    const d = $('partilha'), r = rel, anotar = (p) => { if (p) r.partilha = p; else delete r.partilha; return guardarPartilha(r); };
    await flush();
    const pinta = () => {
      const p = r.partilha;
      $('parNovo').hidden = !!p; $('parPronto').hidden = !p; $('parErro').textContent = '';
      if (!p) return;
      $('parLink').value = Compartilhar.enderecoDe(p.id); $('parCodigo').value = p.codigo;
      $('parMudou').textContent = 'O link mostra sempre a versão atual. As mudanças chegam a ele alguns segundos depois, com o site aberto na conta que criou o link.';
    };
    const fazer = (b, espera, fn, aviso) => async () => {
      const nome = b.textContent, todos = d.querySelectorAll('button');
      for (const x of todos) x.disabled = true;
      b.textContent = espera; $('parErro').textContent = '';
      let erro = '';
      try { await trancar(r.id, async () => anotar(await fn())); toast(aviso); }
      catch (e) {
        console.error(e);
        erro = e.message === 'grande' ? 'Este relatório tem imagens demais para um link. Remova algumas ou envie o PDF.'
          : e.message === 'negado' ? 'O banco recusou a gravação. Confira se as regras do Firebase foram publicadas.'
            : 'Não foi possível falar com o banco. Confira sua internet e tente de novo.';
      }
      for (const x of todos) x.disabled = false;
      b.textContent = nome; pinta(); $('parErro').textContent = erro;
    };
    $('parCriar').onclick = fazer($('parCriar'), 'Criando...', async () => { const v = await versaoDe(r); await prontoParaSair(r); return { ...await Compartilhar.criar(paraFora(r)), v }; }, 'Link criado.');
    $('parDesligar').onclick = fazer($('parDesligar'), 'Desligando...', async () => { await Compartilhar.desligar(r, anotar); return null; }, 'Link desligado.');
    $('parCopiaLink').onclick = () => copiar($('parLink').value, 'Link copiado.');
    $('parCopiaCodigo').onclick = () => copiar($('parCodigo').value, 'Código copiado.');
    $('parLink').onfocus = $('parCodigo').onfocus = (e) => e.target.select();
    $('parFechar').onclick = () => d.close();
    d.oncancel = (e) => { if ($('parFechar').disabled) e.preventDefault(); };
    pinta(); d.showModal();
  }

  /* Quem abriu o link: só a folha, sem edição e sem gravar nada neste navegador */
  function mostrarCopia(raw, denovo) {
    const r = limpar(raw);
    if (!r) return false;
    if (r.blocos.length === raw.blocos.length) r.blocos.forEach((b, n) => { const id = raw.blocos[n].id; if (/^[\w-]{1,40}$/.test(id)) b.id = id; });   // o link do PDF aponta para o bloco
    leitura = true; rel = r;
    if (denovo) { renderFolha(); toast('O relatório foi atualizado.'); return true; }
    document.body.classList.add('leitura');
    $('app').hidden = $('relStage').hidden = false; $('side').hidden = document.querySelector('.stage-wrap').hidden = $('menuBtn').hidden = true;
    document.title = (r.titulo || TIPOS[r.tipo].titulo) + ' - BOPE DIE';
    ligarZoom(); $('verPdf').onclick = baixarPDF; $('verImprimir').onclick = imprimir;
    renderFolha();
    if (Compartilhar.quadroDoLink()) verBloco(Compartilhar.quadroDoLink());
    return true;
  }

  async function exportar() {
    await Equipe.resolver(rel); await vivificar(rel);
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(paraFora(rel))], { type: 'application/json' }));
    a.download = 'relatorio-' + (slug(rel.titulo) || rel.tipo) + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  function importar() {
    chooseFile('.json', async (f) => {
      let r = null;
      try { r = limpar(JSON.parse(await f.text())); } catch { /* tratado abaixo */ }
      if (!r) return toast('Esse arquivo não é um relatório exportado por este site.');
      r.criado = Date.now();
      lista.push(r); gravar(r);
      if (fora) openArea('relatorios');
      await abrirRel(r); toast('Relatório importado.');
    });
  }
  async function excluir() {
    if (!podeExcluir() || !await ask({ title: 'Excluir relatório?', text: `"${rel.titulo || 'Sem título'}" será apagado${fora ? ' para todos que participam dele' : ''}${rel.partilha ? ' e o link compartilhado vai parar de funcionar' : ''}. Isso não pode ser desfeito.`, ok: 'Excluir', danger: true })) return;
    if (rel.partilha) {
      const r = rel;
      try { await Compartilhar.desligar(r, (p) => { r.partilha = p; return guardarPartilha(r); }); }
      catch { return toast('Não foi possível desligar o link compartilhado, então o relatório não foi excluído. Confira sua internet e tente de novo.'); }
    }
    clearTimeout(timer); timer = null;
    const id = rel.id;
    try { if (Equipe.link(id)) await Equipe.guardarLink(id, null); await Equipe.excluir('relatorios', id); } catch { return toast(SEM_BANCO); }
    lista = lista.filter((r) => r.id !== id); rel = null;
    if (fora) return openArea('compartilhado');
    abrirRel(proprios()[0] || null);
  }
  async function baixarPDF() {
    const b = $(document.body.classList.contains('leitura') ? 'verPdf' : 'relPdf'), r = rel, nome = b.textContent;
    if (b.disabled) return;
    await flush();
    b.disabled = true; b.textContent = 'Gerando o PDF...';
    try {
      await Equipe.resolver(r); await vivificar(r);
      const blob = await RelatorioPDF.gerar({ titulo: r.titulo, tipo: TIPOS[r.tipo].titulo, dados: CAMPOS_REL.map(([k, n]) => [n, r[k]]), blocos: r.blocos.map(atual), quadroDe: (b) => (ehQuadro(b) ? enderecoQuadro(r, b) : null),
        capaDe: (url) => { const y = youtube(url); return y && `https://i.ytimg.com/vi/${y.id}/hqdefault.jpg`; } });
      const a = el('a'); a.href = URL.createObjectURL(blob); a.download = (slug(r.titulo) || 'relatorio-' + r.tipo) + '.pdf';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { console.error(e); toast('Não foi possível gerar o PDF. Use "Imprimir" e escolha salvar como PDF.'); }
    b.textContent = nome; b.disabled = !rel;
  }
  async function imprimir() {
    await flush(); await vivificar(rel);
    if (!leitura) trocarQuadros();
    const antes = document.title;
    document.title = rel.titulo || TIPOS[rel.tipo].titulo;   // vira o nome do PDF
    window.print();
    document.title = antes;
  }

  function colar(e) {
    if (!me || area !== 'relatorios' || !rel || leitura || $('dlg').open || $('picker').open || $('regEscolha').open || $('recorte').open || $('partilha').open) return;
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); doArquivo(f); }
  }

  function ligarZoom() {
    $('relZoomIn').onclick = () => darZoom(zoomFolha * 1.25); $('relZoomOut').onclick = () => darZoom(zoomFolha / 1.25); $('relZoomFit').onclick = () => darZoom(1);
    $('relStage').addEventListener('wheel', (e) => { if (e.ctrlKey && rel) { e.preventDefault(); darZoom(zoomFolha * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, { passive: false });
  }

  /* Chamado sempre que a aba é aberta. id: um relatório compartilhado ou de um membro */
  function abrir(id) {
    if (!pronto) montar();
    if (id) return abrirRel(lista.find((r) => r.id === id) || null);
    const p = proprios(), ultimo = sessionStorage.getItem('die.relatorio');
    if (rel && p.includes(rel)) { completar(rel); return renderLista(); }
    return abrirRel(p.find((r) => r.id === ultimo) || p.sort((a, b) => b.criado - a.criado)[0] || null);
  }
  function montar() {
    pronto = true;
    for (const alvo of [$('relNovos'), $('semRelNovos')]) alvo.replaceChildren(...Object.entries(TIPOS).map(([k, t]) => { const b = el('button', 'btn red', '+ ' + t.nome); b.type = 'button'; b.onclick = () => novo(k); return b; }));
    $('relTexto').onclick = () => { inserir([{ id: uid(), tipo: 'secao', titulo: '', texto: '' }]); $('folha').querySelector(`[data-id="${ativo}"] .b-titulo`).focus(); };
    $('relPicker').onclick = escolher;
    $('relRegistrados').onclick = deRegistrados;
    $('relArquivo').onclick = () => chooseFile(IMG, doArquivo);
    $('relVideo').onclick = () => pedirVideo();
    $('relVolta').onclick = () => { const { b, n } = removidos.pop(); rel.blocos.splice(n, 0, b); salvar(); renderFolha(); mostrar(b.id); };
    $('relPdf').onclick = baixarPDF; $('relImprimir').onclick = imprimir; $('relExportar').onclick = exportar; $('relImportar').onclick = importar; $('relExcluir').onclick = excluir;
    ligarZoom(); $('relLink').hidden = !Compartilhar.ativo(); $('relLink').onclick = compartilhar;
    $('pickNo').onclick = () => $('picker').close();
    document.addEventListener('paste', colar);
    addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }

  /* Relatório novo já no conteúdo compartilhado, e relatório de um membro aberto pelo admin */
  const modelo = (tipo, titulo) => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return { id: uid(), tipo, titulo, criado: +d, mudou: +d, data: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`, local: '', responsavel: '', equipe: '',
    blocos: TIPOS[tipo].secoes.map((s) => ({ id: uid(), tipo: 'secao', titulo: s, texto: '' })) }; };
  const receber = (r) => { lista = lista.filter((x) => x.id !== r.id); lista.push(r); };
  return { abrir, abrirPeloLink, quadroMudou, flush, mostrarCopia, modelo, receber, TIPOS, aberto: () => rel };
})();
