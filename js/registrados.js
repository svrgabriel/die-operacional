/* Registrados (Registrar QRA): a lista com pesquisa, usada em registrar-qra.html e na aba do Operacional, e a janela que põe
   a foto do rosto em quadros e relatórios. Quem inclui este arquivo define $ e el. Só admin e membros leem, pelas regras do banco.
   A foto usada em um quadro ou relatório é copiada para ele: aluno e link com código veem, e excluir o registro não a apaga. */
const Registrados = (() => {
  const TIPOS = { apreensao: 'Apreensão', individuo: 'Indivíduo' };
  const simples = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ler = async () => Object.entries(await Equipe.pedir('GET', 'die/registros') || {}).map(([id, r]) => ({ id, ...r, artigos: Object.values(r.artigos || {}), itens: Object.values(r.itens || {}) })).sort((a, b) => ordem(b) - ordem(a) || b.criado - a.criado);
  const semQtd = (item) => item.replace(/^\d+x /, '');   // "2x AK-47" e "AK-47" são o mesmo no filtro
  /* Data do registro: a escolhida por quem registrou ou, sem ela, o dia em que foi feito */
  const dataDe = (r) => (r.data ? r.data.split('-').reverse().join('/') : new Date(r.criado).toLocaleDateString('pt-BR'));
  const ordem = (r) => (r.data ? +new Date(r.data + 'T23:59:59') : r.criado);
  const quando = (r) => new Date(r.criado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const tudo = (r) => simples([r.qra, r.rg, TIPOS[r.tipo], ...r.artigos, ...r.itens, r.afiliacao, r.placa, r.modelo, r.cor, r.usuario, dataDe(r), quando(r)].filter(Boolean).join(' '));
  function achar(lista, texto, passa) {
    const ps = simples(texto).split(/\s+/).filter(Boolean);
    return lista.filter((r) => { const t = tudo(r); return passa(r) && ps.every((p) => t.includes(p)); });
  }
  const rostos = new Map();   // id -> foto do rosto já baixada
  async function rosto(id) {
    if (!rostos.has(id)) { const p = Equipe.pedir('GET', `die/registrosFotos/${id}/rosto`); rostos.set(id, p); p.then((f) => { if (!f) rostos.delete(id); }, () => rostos.delete(id)); }
    return rostos.get(id);
  }
  function busca(id) {
    const l = el('label', '', 'Pesquisar'), i = el('input'); l.htmlFor = i.id = id; i.type = 'search'; i.placeholder = 'QRA, RG, item, afiliação, artigo, placa...'; i.autocomplete = 'off';
    return [l, i];
  }
  /* Botões de tipo e listas de afiliação, item e artigo, estas com o que existe nos registros.
     passa(registro): cabe nos filtros escolhidos. ler(registros): refaz as listas */
  function filtros(id, cls, mudou) {
    let tipo = '';
    const cx = el('div', 'reg-filtros'), g = el('div', 'reg-tipos'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Filtrar por tipo');
    g.append(...[['', 'Todos'], ['apreensao', 'Apreensões'], ['individuo', 'Indivíduos']].map(([t, nome]) => {
      const b = el('button', cls, nome); b.type = 'button'; b.dataset.regTipo = t; b.setAttribute('aria-pressed', t === tipo);
      b.onclick = () => { tipo = t; for (const x of g.children) x.setAttribute('aria-pressed', x === b); mudou(); };
      return b;
    }));
    const lista = (nome, rotulo) => { const l = el('label', 'reg-sel', rotulo), s = el('select'); s.id = id + nome; s.onchange = mudou; l.append(s); return [l, s]; };
    const [lA, sA] = lista('Af', 'Afiliação'), [lI, sI] = lista('Item', 'Item ilícito'), [lR, sR] = lista('Artigo', 'Artigo');
    cx.append(g, lA, lI, lR);
    const op = (v, t) => { const o = el('option', '', t); o.value = v; return o; };
    /* Valores sem repetir: "C4" e "c4" são o mesmo filtro */
    const unicos = (vs) => [...new Map(vs.filter(Boolean).map((v) => [simples(v), v])).entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true }));
    const encher = (s, ops) => { const v = s.value; s.replaceChildren(op('', 'Todos'), ...ops); s.value = v; if (s.selectedIndex < 0) s.value = ''; s.disabled = !ops.length; };
    function ler(rs) {
      encher(sI, unicos(rs.flatMap((r) => r.itens.map(semQtd))).map(([v, t]) => op(v, t)));
      encher(sR, unicos(rs.flatMap((r) => r.artigos)).map(([v, t]) => op(v, t)));
      encher(sA, unicos(rs.map((r) => r.afiliacao)).map(([v, t]) => op(v, t)));
    }
    const passa = (r) => (!tipo || r.tipo === tipo) && (!sI.value || r.itens.some((x) => simples(semQtd(x)) === sI.value)) && (!sR.value || r.artigos.some((x) => simples(x) === sR.value))
      && (!sA.value || simples(r.afiliacao || '') === sA.value);
    return { cx, passa, ler };
  }

  /* ---------- lista ---------- */
  /* o: { botao: classe dos botões, admin(), editar(id), confirmar(registro), falha(erro) -> texto } */
  function montar(raiz, o) {
    let registros = [];
    const f = filtros(raiz.id, o.botao, () => pintar()), [l, i] = busca(raiz.id + 'Busca'), txt = el('p', 'reg-txt'), itens = el('div');
    txt.setAttribute('role', 'status'); i.oninput = () => pintar();
    raiz.append(l, i, f.cx, txt, itens);
    function pintar() {
      const rs = achar(registros, i.value, f.passa);
      txt.textContent = !registros.length ? 'Nenhum registro ainda.' : !rs.length ? 'Nada encontrado com essa pesquisa e esses filtros.' : rs.length === 1 ? '1 registro' : rs.length + ' registros';
      itens.replaceChildren(...rs.map(linha));
    }
    async function carregar() {
      if (!registros.length) txt.textContent = 'Carregando...';
      try { registros = await ler(); } catch (e) { console.error(e); txt.textContent = o.falha(e); return; }
      f.ler(registros); pintar();
    }
    function linha(r) {
      const d = el('details', 'registro'), s = el('summary');
      s.append(el('strong', '', r.qra), el('span', '', TIPOS[r.tipo]), el('span', '', 'RG ' + r.rg), el('span', '', r.artigos.join('; ')), el('span', '', dataDe(r)));
      const dl = el('dl');
      for (const [t, x] of [['Artigo(s)', r.artigos.join('; ')], ['Itens ilícitos', r.itens.join(', ')], ['Afiliação', r.afiliacao], ['Placa', r.placa], ['Modelo', r.modelo], ['Cor', r.cor], ['Data', dataDe(r)], ['Registrado por', `${r.usuario}, em ${quando(r)}`], ['Editado', r.editado && `pelo admin, em ${quando({ criado: r.editado })}`]]) if (x) dl.append(el('dt', '', t), el('dd', '', x));
      const fs = el('div', 'registro-fotos'); d.append(s, dl, fs);
      if (o.admin()) {
        const x = el('button', o.botao + ' reg-excluir', 'Excluir registro'); x.type = 'button';
        const e = el('button', o.botao, 'Editar registro'), acoes = el('div', 'reg-acoes'); e.type = 'button'; e.onclick = () => o.editar(r.id);
        acoes.append(e, x); d.append(acoes);
        x.onclick = async () => {
          if (!await o.confirmar(r)) return;
          x.disabled = true;
          try { await Equipe.pedir('PATCH', 'die', { ['registros/' + r.id]: null, ['registrosFotos/' + r.id]: null }, '&print=silent'); registros = registros.filter((k) => k !== r); f.ler(registros); pintar(); }
          catch (e) { console.error(e); x.disabled = false; txt.textContent = o.falha(e); }
        };
      }
      let baixou = false;
      d.ontoggle = async () => {
        if (!d.open || baixou) return;
        baixou = true; fs.textContent = 'Carregando as fotos...';
        try {
          const fotos = await Equipe.pedir('GET', 'die/registrosFotos/' + r.id) || {};
          fs.replaceChildren(...[[fotos.rosto, 'Rosto'], ...Object.values(fotos.bolso || {}).map((x) => [x, 'Bolso ou mochila'])].filter(([x]) => x).map(([src, t]) => { const q = el('figure'), m = el('img'); m.src = src; m.alt = `${t} de ${r.qra}`; q.append(m, el('figcaption', '', t)); return q; }));
        } catch (e) { console.error(e); baixou = false; fs.textContent = o.falha(e); }
      };
      return d;
    }
    return { carregar };
  }

  /* ---------- pôr em um quadro ou relatório (só no Operacional) ---------- */
  /* Os dados do registro nos campos da ficha do quadro */
  function ficha(r) {
    return { nome: r.qra, rg: r.rg, veiculos: [r.modelo, r.cor].filter(Boolean).join(', '), placas: r.placa || '', afiliacao: r.afiliacao || '',
      descricao: [r.tipo === 'apreensao' && `Apreensão em ${dataDe(r)}: ${r.artigos.map((a) => a.split(' - ')[0]).join('; ')}`, r.itens.length && `Itens ilícitos: ${r.itens.join(', ')}`].filter(Boolean).join('\n') };
  }
  let montado = null;
  /* Janela de escolha. usar recebe [{ ficha, img }] na ordem em que foram marcados */
  async function escolher(falha, usar) {
    const d = $('regEscolha'), corpo = $('regEscolhaCorpo'), ok = $('regEscolhaOk'), marcados = new Map();
    let registros = [], olho = null;
    const conta = () => { ok.disabled = !marcados.size; ok.textContent = marcados.size ? `Adicionar (${marcados.size})` : 'Adicionar'; };
    if (!montado) {
      const f = filtros('regEscolha', 'btn', () => montado.pintar()), [l, i] = busca('regEscolhaBusca');
      i.oninput = () => montado.pintar(); $('regEscolhaTopo').append(l, i, f.cx); montado = { f, i };
      $('regEscolhaNao').onclick = () => d.close();
    }
    montado.i.value = ''; $('regEscolhaErro').textContent = ''; conta();
    montado.pintar = () => {
      olho?.disconnect();
      // a foto só é baixada quando aparece na janela
      olho = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { olho.unobserve(e.target); rosto(e.target.dataset.id).then((f) => { if (!f) return; const m = el('img'); m.src = f; m.alt = ''; e.target.replaceChildren(m); }, () => {}); } }, { root: corpo, rootMargin: '150px' });
      const rs = achar(registros, montado.i.value, montado.f.passa);
      corpo.replaceChildren(...(rs.length ? rs.map((r) => {
        const b = el('button', 'pick'), v = el('span', 'pick-img'); b.type = 'button'; v.dataset.id = r.id; b.setAttribute('aria-pressed', marcados.has(r.id));
        b.append(v, el('span', 'name', r.qra), el('span', 'name reg-det', `RG ${r.rg} · ${TIPOS[r.tipo]}`));
        b.onclick = () => { if (!marcados.delete(r.id)) marcados.set(r.id, r); b.setAttribute('aria-pressed', marcados.has(r.id)); conta(); };
        olho.observe(v); return b;
      }) : [el('p', '', registros.length ? 'Nada encontrado com essa pesquisa e esses filtros.' : 'Nenhum registro ainda. Registre alguém em Registrar QRA.')]));
    };
    corpo.replaceChildren(el('p', '', 'Carregando...'));
    ok.onclick = async () => {
      ok.disabled = true; ok.textContent = 'Adicionando...';
      try {
        const rs = await Promise.all([...marcados.values()].map(async (r) => { const img = await rosto(r.id); if (!img) throw new Error('foto'); return { ficha: ficha(r), img }; }));
        d.close(); await usar(rs);
      } catch (e) { console.error(e); $('regEscolhaErro').textContent = e.message === 'foto' ? 'A foto de um dos registros não existe mais. Abra esta janela de novo.' : falha(e); conta(); }
    };
    d.showModal();
    try { registros = await ler(); } catch (e) { console.error(e); corpo.replaceChildren(); $('regEscolhaErro').textContent = falha(e); return; }
    if (d.open) { montado.f.ler(registros); montado.pintar(); }
  }
  return { montar, escolher, simples, esquecer: (id) => rostos.delete(id) };
})();
