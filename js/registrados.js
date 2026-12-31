/* Registrados (Registrar QRA): a lista com pesquisa, usada em registrar-qra.html e na aba do Operacional, e a janela que põe
   a foto do rosto em quadros e relatórios. Quem inclui este arquivo define $ e el. Só admin e membros leem, pelas regras do banco.
   A foto usada em um quadro ou relatório é copiada para ele: aluno e link com código veem, e excluir o registro não a apaga. */
const Registrados = (() => {
  const TIPOS = { apreensao: 'Apreensão', individuo: 'Indivíduo' };
  const simples = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ler = async () => Object.entries(await Equipe.pedir('GET', 'die/registros') || {}).map(([id, r]) => ({ id, ...r, artigos: Object.values(r.artigos || {}) })).sort((a, b) => b.criado - a.criado);
  function achar(lista, texto, tipo) {
    const ps = simples(texto).split(/\s+/).filter(Boolean);
    return lista.filter((r) => { const t = simples([r.qra, r.rg, r.placa, r.modelo, r.cor, r.usuario, ...r.artigos].join(' ')); return (!tipo || r.tipo === tipo) && ps.every((p) => t.includes(p)); });
  }
  const rostos = new Map();   // id -> foto do rosto já baixada
  async function rosto(id) {
    if (!rostos.has(id)) { const p = Equipe.pedir('GET', `die/registrosFotos/${id}/rosto`); rostos.set(id, p); p.then((f) => { if (!f) rostos.delete(id); }, () => rostos.delete(id)); }
    return rostos.get(id);
  }
  function busca(id) {
    const l = el('label', '', 'Pesquisar'), i = el('input'); l.htmlFor = i.id = id; i.type = 'search'; i.placeholder = 'QRA, RG, artigo, placa ou quem registrou'; i.autocomplete = 'off';
    return [l, i];
  }
  /* Botões Todos, Apreensões e Indivíduos. pegar() devolve o tipo escolhido */
  function filtros(cls, mudou) {
    let tipo = '';
    const g = el('div', 'reg-filtros'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Filtrar por tipo');
    g.append(...[['', 'Todos'], ['apreensao', 'Apreensões'], ['individuo', 'Indivíduos']].map(([t, nome]) => {
      const b = el('button', cls, nome); b.type = 'button'; b.dataset.regTipo = t; b.setAttribute('aria-pressed', t === tipo);
      b.onclick = () => { tipo = t; for (const x of g.children) x.setAttribute('aria-pressed', x === b); mudou(); };
      return b;
    }));
    return [g, () => tipo];
  }

  /* ---------- lista ---------- */
  /* o: { botao: classe dos botões, admin(), confirmar(registro), falha(erro) -> texto } */
  function montar(raiz, o) {
    let registros = [];
    const [g, tipo] = filtros(o.botao, () => pintar()), [l, i] = busca(raiz.id + 'Busca'), txt = el('p', 'reg-txt'), itens = el('div');
    txt.setAttribute('role', 'status'); i.oninput = () => pintar();
    raiz.append(g, l, i, txt, itens);
    function pintar() {
      const rs = achar(registros, i.value, tipo());
      txt.textContent = !registros.length ? 'Nenhum registro ainda.' : !rs.length ? 'Nada encontrado com essa busca.' : rs.length === 1 ? '1 registro' : rs.length + ' registros';
      itens.replaceChildren(...rs.map(linha));
    }
    async function carregar() {
      if (!registros.length) txt.textContent = 'Carregando...';
      try { registros = await ler(); } catch (e) { console.error(e); txt.textContent = o.falha(e); return; }
      pintar();
    }
    function linha(r) {
      const d = el('details', 'registro'), s = el('summary'), quando = new Date(r.criado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      s.append(el('strong', '', r.qra), el('span', '', TIPOS[r.tipo]), el('span', '', 'RG ' + r.rg), el('span', '', r.artigos.join('; ')), el('span', '', quando));
      const dl = el('dl');
      for (const [t, x] of [['Artigo(s)', r.artigos.join('; ')], ['Placa', r.placa], ['Modelo', r.modelo], ['Cor', r.cor], ['Registrado por', r.usuario]]) if (x) dl.append(el('dt', '', t), el('dd', '', x));
      const fs = el('div', 'registro-fotos'); d.append(s, dl, fs);
      if (o.admin()) {
        const x = el('button', o.botao + ' reg-excluir', 'Excluir registro'); x.type = 'button'; d.append(x);
        x.onclick = async () => {
          if (!await o.confirmar(r)) return;
          x.disabled = true;
          try { await Equipe.pedir('PATCH', 'die', { ['registros/' + r.id]: null, ['registrosFotos/' + r.id]: null }, '&print=silent'); registros = registros.filter((k) => k !== r); pintar(); }
          catch (e) { console.error(e); x.disabled = false; txt.textContent = o.falha(e); }
        };
      }
      let baixou = false;
      d.ontoggle = async () => {
        if (!d.open || baixou) return;
        baixou = true; fs.textContent = 'Carregando as fotos...';
        try {
          const f = await Equipe.pedir('GET', 'die/registrosFotos/' + r.id) || {};
          fs.replaceChildren(...[[f.rosto, 'Rosto'], ...Object.values(f.bolso || {}).map((x) => [x, 'Bolso ou mochila'])].filter(([x]) => x).map(([src, t]) => { const q = el('figure'), m = el('img'); m.src = src; m.alt = `${t} de ${r.qra}`; q.append(m, el('figcaption', '', t)); return q; }));
        } catch (e) { console.error(e); baixou = false; fs.textContent = o.falha(e); }
      };
      return d;
    }
    return { carregar };
  }

  /* ---------- pôr em um quadro ou relatório (só no Operacional) ---------- */
  /* Os dados do registro nos campos da ficha do quadro */
  function ficha(r) {
    const dia = new Date(r.criado).toLocaleDateString('pt-BR');
    return { nome: r.qra, rg: r.rg, veiculos: [r.modelo, r.cor].filter(Boolean).join(', '), placas: r.placa || '',
      descricao: r.tipo === 'apreensao' ? `Apreensão em ${dia}: ${r.artigos.map((a) => a.split(' - ')[0]).join('; ')}` : '' };
  }
  let montado = null;
  /* Janela de escolha. usar recebe [{ ficha, img }] na ordem em que foram marcados */
  async function escolher(falha, usar) {
    const d = $('regEscolha'), corpo = $('regEscolhaCorpo'), ok = $('regEscolhaOk'), marcados = new Map();
    let registros = [], olho = null;
    const conta = () => { ok.disabled = !marcados.size; ok.textContent = marcados.size ? `Adicionar (${marcados.size})` : 'Adicionar'; };
    if (!montado) {
      const [g, tipo] = filtros('btn', () => montado.pintar()), [l, i] = busca('regEscolhaBusca');
      i.oninput = () => montado.pintar(); $('regEscolhaTopo').append(g, l, i); montado = { tipo, i };
      $('regEscolhaNao').onclick = () => d.close();
    }
    montado.i.value = ''; $('regEscolhaErro').textContent = ''; conta();
    montado.pintar = () => {
      olho?.disconnect();
      // a foto só é baixada quando aparece na janela
      olho = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { olho.unobserve(e.target); rosto(e.target.dataset.id).then((f) => { if (!f) return; const m = el('img'); m.src = f; m.alt = ''; e.target.replaceChildren(m); }, () => {}); } }, { root: corpo, rootMargin: '150px' });
      const rs = achar(registros, montado.i.value, montado.tipo());
      corpo.replaceChildren(...(rs.length ? rs.map((r) => {
        const b = el('button', 'pick'), v = el('span', 'pick-img'); b.type = 'button'; v.dataset.id = r.id; b.setAttribute('aria-pressed', marcados.has(r.id));
        b.append(v, el('span', 'name', r.qra), el('span', 'name reg-det', `RG ${r.rg} · ${TIPOS[r.tipo]}`));
        b.onclick = () => { if (!marcados.delete(r.id)) marcados.set(r.id, r); b.setAttribute('aria-pressed', marcados.has(r.id)); conta(); };
        olho.observe(v); return b;
      }) : [el('p', '', registros.length ? 'Nada encontrado com essa busca.' : 'Nenhum registro ainda. Registre alguém em Registrar QRA.')]));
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
    if (d.open) montado.pintar();
  }
  return { montar, escolher, simples };
})();
