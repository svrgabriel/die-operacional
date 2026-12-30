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
  const gravar = (r) => Equipe.salvar('relatorios', r.id);

  Equipe.colecoes.relatorios = {
    pegar: (id) => lista.find((r) => r.id === id),
    // escrevendo na folha ou com uma janela aberta: espera para não tirar o cursor do lugar
    ocupado: (id) => rel?.id === id && (!!document.activeElement?.closest('#folha .edita') || $('recorte').open || $('partilha').open || $('picker').open),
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
      if (!pronto) return;
      renderLista();
      if (aberto) { removidos = []; renderFolha(); completar(rel); } else if (!rel && !fora && area === 'relatorios' && Equipe.espaco(id) === 'proprio') abrirRel(r);
    },
  };
  /* As imagens de um relatório só são baixadas quando ele é aberto */
  async function completar(r) { if (await Equipe.resolver(r) && rel === r && !document.activeElement?.closest('#folha .edita')) renderFolha(); }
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
      if (b?.tipo === 'secao') r.blocos.push({ ...fixo, tipo: 'secao', titulo: t(b.titulo, 1000), texto: t(b.texto, 200000) });
      else if (b?.tipo === 'imagem' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.img) || (daEquipe && b?.tipo === 'imagem' && Equipe.REF.test(b.img))) r.blocos.push({ ...fixo, tipo: 'imagem', img: b.img, legenda: t(b.legenda, 2000), tam, corte: corteValido(b.corte) });
      else if (b?.tipo === 'video' && link(b.url)) r.blocos.push({ ...fixo, tipo: 'video', url: link(b.url).href, legenda: t(b.legenda, 2000), tam });
    }
    return r;
  }

  /* ---------- recorte ---------- */
  // corte: parte visível da imagem, em frações (x, y, w, h), e r = largura / altura da imagem original
  function corteValido(c) {
    const n = (v) => Number.isFinite(v) && v >= 0;
    return c && n(c.x) && n(c.y) && c.w > .01 && c.h > .01 && c.x + c.w <= 1.001 && c.y + c.h <= 1.001 && c.r > .01 && c.r < 100 ? { x: c.x, y: c.y, w: c.w, h: c.h, r: c.r } : undefined;
  }
  function foto(b) {
    const m = el('img', 'foto'), c = b.corte; m.src = b.img.startsWith('ref:') ? VAZIA : b.img; m.alt = b.legenda || 'Imagem do relatório';
    if (!c) return m;
    const j = el('div', 'foto janela');
    j.style.aspectRatio = c.w * c.r / c.h; j.style.setProperty('--r', c.w * c.r / c.h);
    m.className = ''; m.style.cssText = `width:${100 / c.w}%;left:${-100 * c.x / c.w}%;top:${-100 * c.y / c.h}%`;
    j.append(m);
    return j;
  }
  function recortar(b) {
    const d = $('recorte'), m = $('recImg'), q = $('recQuadro'), r = rel;
    let c = b.corte ? { ...b.corte } : null;
    const pinta = () => {
      q.hidden = !c; $('recOk').disabled = !c;
      if (c) q.style.cssText = `left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%`;
    };
    const aplica = (corte) => { d.close(); if (rel !== r) return; if (corte) b.corte = corte; else delete b.corte; salvar(); renderFolha(); mostrar(b.id); };
    m.src = b.img; pinta();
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
    if (b.tipo === 'secao') d.append(campo('b-titulo', 'Título da seção', b.titulo, (v) => { b.titulo = v; }, true), campo('b-texto', 'Escreva aqui', b.texto, (v) => { b.texto = v; }));
    else {
      if (b.tipo === 'imagem') d.append(foto(b)); else d.append(...video(b));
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

  const imagem = (img, legenda, tam) => ({ id: uid(), tipo: 'imagem', img, legenda, tam });
  async function doArquivo(f) {
    const r = rel, img = await shrink(f, 1400, 'image/jpeg');
    if (img && rel === r) inserir([imagem(img, '', 'm')]);
  }

  /* ---------- escolher imagens do quadro e dos mapas ---------- */
  function legendaDe(i) {
    if (i.ficha) return CAMPOS.filter(([k]) => i.ficha[k]).map(([k, n]) => `${n}: ${i.ficha[k]}`).join('\n');
    return i.semDescricao ? '' : i.text || '';
  }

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
        opcao(miniBoard(c, .1), 'Quadro inteiro', async () => imagem(await boardImage(c), 'Quadro: ' + nameOf(c), 'f')),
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
        try { const b = await gerar(); if (b.img) novos.push(b); else falhou = true; } catch { falhou = true; }
      }
      d.close();
      if (novos.length && rel === r) inserir(novos);
      if (falhou) toast(location.protocol === 'file:' ? 'O navegador não gera a imagem do quadro direto do arquivo. Use o site online.' : 'Uma das imagens não pôde ser gerada.');
    };
    d.showModal();
  }

  /* ---------- compartilhar por link ---------- */
  const semPartilha = ({ partilha, ...r }) => r;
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
      $('parMudou').hidden = $('parAtualizar').hidden = r.mudou === p.em;
    };
    const fazer = (b, espera, fn, aviso) => async () => {
      const nome = b.textContent, todos = d.querySelectorAll('button');
      for (const x of todos) x.disabled = true;
      b.textContent = espera; $('parErro').textContent = '';
      let erro = '';
      try { await anotar(await fn()); toast(aviso); }
      catch (e) {
        console.error(e);
        erro = e.message === 'grande' ? 'Este relatório tem imagens demais para um link. Remova algumas ou envie o PDF.'
          : e.message === 'negado' ? 'O banco recusou a gravação. Confira se as regras do Firebase foram publicadas.'
            : 'Não foi possível falar com o banco. Confira sua internet e tente de novo.';
      }
      for (const x of todos) x.disabled = false;
      b.textContent = nome; pinta(); $('parErro').textContent = erro;
    };
    $('parCriar').onclick = fazer($('parCriar'), 'Criando...', () => Compartilhar.criar(r), 'Link criado.');
    $('parAtualizar').onclick = fazer($('parAtualizar'), 'Atualizando...', () => Compartilhar.atualizar(r, anotar), 'Link atualizado.');
    $('parDesligar').onclick = fazer($('parDesligar'), 'Desligando...', async () => { await Compartilhar.desligar(r, anotar); return null; }, 'Link desligado.');
    $('parCopiaLink').onclick = () => copiar($('parLink').value, 'Link copiado.');
    $('parCopiaCodigo').onclick = () => copiar($('parCodigo').value, 'Código copiado.');
    $('parLink').onfocus = $('parCodigo').onfocus = (e) => e.target.select();
    $('parFechar').onclick = () => d.close();
    d.oncancel = (e) => { if ($('parFechar').disabled) e.preventDefault(); };
    pinta(); d.showModal();
  }

  /* Quem abriu o link: só a folha, sem edição e sem gravar nada neste navegador */
  function mostrarCopia(raw) {
    const r = limpar(raw);
    if (!r) return false;
    leitura = true; rel = r;
    document.body.classList.add('leitura');
    $('app').hidden = $('relStage').hidden = false; $('side').hidden = document.querySelector('.stage-wrap').hidden = $('menuBtn').hidden = true;
    $('areaName').textContent = 'Relatório compartilhado - DIE';
    document.title = (r.titulo || TIPOS[r.tipo].titulo) + ' - BOPE DIE';
    ligarZoom(); $('verPdf').onclick = baixarPDF; $('verImprimir').onclick = imprimir;
    renderFolha();
    return true;
  }

  async function exportar() {
    await Equipe.resolver(rel);
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(semPartilha(rel))], { type: 'application/json' }));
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
      await Equipe.resolver(r);
      const blob = await RelatorioPDF.gerar({ titulo: r.titulo, tipo: TIPOS[r.tipo].titulo, dados: CAMPOS_REL.map(([k, n]) => [n, r[k]]), blocos: r.blocos,
        capaDe: (url) => { const y = youtube(url); return y && `https://i.ytimg.com/vi/${y.id}/hqdefault.jpg`; } });
      const a = el('a'); a.href = URL.createObjectURL(blob); a.download = (slug(r.titulo) || 'relatorio-' + r.tipo) + '.pdf';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { console.error(e); toast('Não foi possível gerar o PDF. Use "Imprimir" e escolha salvar como PDF.'); }
    b.textContent = nome; b.disabled = !rel;
  }
  async function imprimir() {
    await flush();
    const antes = document.title;
    document.title = rel.titulo || TIPOS[rel.tipo].titulo;   // vira o nome do PDF
    window.print();
    document.title = antes;
  }

  function colar(e) {
    if (!me || area !== 'relatorios' || !rel || leitura || $('dlg').open || $('picker').open || $('recorte').open || $('partilha').open) return;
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
    if (rel && p.includes(rel)) return renderLista();
    return abrirRel(p.find((r) => r.id === ultimo) || p.sort((a, b) => b.criado - a.criado)[0] || null);
  }
  function montar() {
    pronto = true;
    for (const alvo of [$('relNovos'), $('semRelNovos')]) alvo.replaceChildren(...Object.entries(TIPOS).map(([k, t]) => { const b = el('button', 'btn red', '+ ' + t.nome); b.type = 'button'; b.onclick = () => novo(k); return b; }));
    $('relTexto').onclick = () => { inserir([{ id: uid(), tipo: 'secao', titulo: '', texto: '' }]); $('folha').querySelector(`[data-id="${ativo}"] .b-titulo`).focus(); };
    $('relPicker').onclick = escolher;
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
  return { abrir, flush, mostrarCopia, modelo, receber, TIPOS, aberto: () => rel };
})();
