/* Registrados (Registrar QRA): a lista com pesquisa, usada em registrar-qra.html e na aba do Operacional, e a janela que põe
   a foto do rosto em quadros e relatórios. Quem inclui este arquivo define $ e el. Só admin e membros leem, pelas regras do banco.
   A foto usada em um quadro ou relatório é copiada para ele: aluno e link com código veem, e excluir o registro não a apaga. */
const Registrados = (() => {
  const NA = 'N/A';   // campo obrigatório que ficou para completar depois
  const TIPOS = { apreensao: 'Apreensão', individuo: 'Alvo de interesse' };
  const simples = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ler = async () => Object.entries(await Equipe.pedir('GET', 'die/registros') || {}).map(([id, r]) => ({ id, ...r, artigos: Object.values(r.artigos || {}), itens: Object.values(r.itens || {}) })).sort((a, b) => ordem(b) - ordem(a) || b.criado - a.criado);
  /* Data do registro: a escolhida por quem registrou ou, sem ela, o dia em que foi feito */
  const dataDe = (r) => (r.data ? r.data.split('-').reverse().join('/') : new Date(r.criado).toLocaleDateString('pt-BR'));
  const ordem = (r) => (r.data ? +new Date(r.data + 'T23:59:59') : r.criado);
  const quando = (r) => new Date(r.criado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const tudo = (r) => simples([r.qra, r.rg, TIPOS[r.tipo], ...r.artigos, ...r.itens, r.afiliacao, r.placa, r.modelo, r.cor, r.telefone, r.telefone && r.telefone.replace('-', ''), r.observacao, r.usuario, dataDe(r), quando(r)].filter(Boolean).join(' '));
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
    const l = el('label', '', 'Pesquisar em tudo'), i = el('input'); l.htmlFor = i.id = id; i.type = 'search'; i.placeholder = 'QRA, RG, item, afiliação, artigo, placa...'; i.autocomplete = 'off';
    return [l, i];
  }
  /* Um campo de texto para cada campo do registro: [id, rótulo, texto do registro, o que muda no que foi digitado] */
  const CAMPOS = [
    ['Qra', 'QRA', (r) => r.qra], ['Rg', 'RG', (r) => r.rg, (t) => (/\d/.test(t) ? t.replace(/\D/g, '') : t)], ['Artigo', 'Artigo', (r) => r.artigos.join(' ')], ['Item', 'Item ilícito', (r) => r.itens.join(' ')],
    ['Tel', 'Telefone', (r) => (r.telefone || '').replace('-', ''), (t) => t.replace(/\D/g, '')], ['Af', 'Afiliação', (r) => r.afiliacao], ['Placa', 'Placa', (r) => r.placa, (t) => t.replace(/[^a-z0-9]/g, '')], ['Modelo', 'Modelo', (r) => r.modelo], ['Cor', 'Cor', (r) => r.cor],
    ['Data', 'Data', dataDe, (t) => t.replace(/(^|\D)(?=\d\/)/g, (x) => x + '0')], ['Obs', 'Observação', (r) => r.observacao], ['Por', 'Registrado por', (r) => r.usuario],   // "5/12" acha 05/12
  ];
  /* Em artigos, um número vale inteiro: "3" acha o Art. 3º, não o 30º nem o 13º */
  const tem = (texto, p, campo) => (campo === 'Artigo' && /^\d+$/.test(p) ? texto.split(/\D+/).includes(p) : texto.includes(p));
  /* Botões de tipo e os campos de texto, que valem juntos. passa(registro): cabe em tudo que foi preenchido */
  function filtros(id, cls, aberto, mudou) {
    let tipo = '';
    const cx = el('div', 'reg-filtros'), g = el('div', 'reg-tipos'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Filtrar por tipo');
    const tipos = [['', 'Todos'], ['apreensao', 'Apreensões'], ['individuo', 'Alvos de interesse']].map(([t, nome]) => {
      const b = el('button', cls, nome); b.type = 'button'; b.dataset.regTipo = t; b.setAttribute('aria-pressed', t === tipo);
      b.onclick = () => { porTipo(t); mudou(); };
      return b;
    });
    const porTipo = (t) => { tipo = t; for (const x of tipos) x.setAttribute('aria-pressed', x.dataset.regTipo === t); };
    g.append(...tipos);
    const d = el('details', 'reg-porcampo'), s = el('summary', '', 'Pesquisar por campo'), grade = el('div', 'reg-campos'), limpa = el('button', cls, 'Limpar campos');
    d.open = aberto; limpa.type = 'button'; limpa.hidden = true;
    let usados = [];
    const campos = CAMPOS.map(([nome, rotulo, de, ajuste = (t) => t]) => {
      const l = el('label', 'reg-campo', rotulo), i = el('input'); i.id = id + nome; i.type = 'text'; i.autocomplete = 'off'; i.spellcheck = false;
      if (nome === 'Data') i.placeholder = 'dd/mm/aaaa';
      i.oninput = () => { conferir(); mudou(); };
      l.append(i); grade.append(l); return { nome, i, de, ajuste };
    });
    function conferir() {
      usados = campos.map((c) => ({ ...c, ps: c.ajuste(simples(c.i.value)).split(/\s+/).filter(Boolean) })).filter((c) => c.ps.length);
      s.textContent = 'Pesquisar por campo' + (usados.length ? ` (${usados.length} em uso)` : ''); limpa.hidden = !usados.length;
    }
    const limpar = () => { for (const c of campos) c.i.value = ''; conferir(); };
    limpa.onclick = () => { limpar(); campos[0].i.focus(); mudou(); };
    d.append(s, grade, limpa); cx.append(g, d);
    const passa = (r) => (!tipo || r.tipo === tipo) && usados.every((c) => { const t = simples(c.de(r) || ''); return c.ps.every((p) => tem(t, p, c.nome)); });
    return { cx, passa, limpar: () => { porTipo(''); limpar(); } };
  }

  /* ---------- lista ---------- */
  /* o: { botao: classe dos botões, admin(), editar(id), confirmar(registro), falha(erro) -> texto } */
  function montar(raiz, o) {
    let registros = [];
    const f = filtros(raiz.id, o.botao, innerWidth > 700, () => pintar()), [l, i] = busca(raiz.id + 'Busca'), txt = el('p', 'reg-txt'), itens = el('div');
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
      pintar();
    }
    function linha(r) {
      const d = el('details', 'registro'), s = el('summary');
      s.append(el('strong', '', r.qra), el('span', '', TIPOS[r.tipo]), el('span', '', 'RG ' + r.rg), el('span', '', r.artigos.join('; ')), el('span', '', dataDe(r)));
      const dl = el('dl');
      for (const [t, x] of [['Artigo(s)', r.artigos.join('; ')], ['Itens ilícitos', r.itens.join(', ')], ['Telefone', r.telefone], ['Afiliação', r.afiliacao], ['Placa', r.placa], ['Modelo', r.modelo], ['Cor', r.cor], ['Observação', r.observacao], ['Data', dataDe(r)], ['Registrado por', `${r.usuario}, em ${quando(r)}`], ['Editado', r.editado && `pelo admin, em ${quando({ criado: r.editado })}`]]) if (x) dl.append(el('dt', '', t), el('dd', '', x));
      const fs = el('div', 'registro-fotos'); d.append(s, dl, fs);
      if (o.admin()) {
        const x = el('button', o.botao + ' reg-excluir', 'Excluir registro'); x.type = 'button';
        const e = el('button', o.botao, 'Editar registro'), acoes = el('div', 'reg-acoes'); e.type = 'button'; e.onclick = () => o.editar(r.id);
        acoes.append(e, x); d.append(acoes);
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
    const sabe = (v) => (v === NA ? '' : v);
    return { nome: sabe(r.qra), rg: sabe(r.rg), celular: r.telefone || '', veiculos: [r.modelo, r.cor].filter(Boolean).join(', '), placas: r.placa || '', afiliacao: r.afiliacao || '',
      descricao: [r.tipo === 'apreensao' && `Apreensão em ${dataDe(r)}: ${r.artigos.map((a) => a.split(' - ')[0]).join('; ')}`, r.itens.length && `Itens ilícitos: ${r.itens.join(', ')}`].filter(Boolean).join('\n') };
  }
  let montado = null;
  /* Janela de escolha. usar recebe [{ ficha, img }] na ordem em que foram marcados. um: só dá para marcar um */
  async function escolher(falha, usar, um = false) {
    const d = $('regEscolha'), corpo = $('regEscolhaCorpo'), ok = $('regEscolhaOk'), marcados = new Map();
    let registros = [], olho = null;
    const conta = () => { ok.disabled = !marcados.size; ok.textContent = um ? 'Usar esta foto' : marcados.size ? `Adicionar (${marcados.size})` : 'Adicionar'; };
    if (!montado) {
      const f = filtros('regEscolha', 'btn', false, () => montado.pintar()), [l, i] = busca('regEscolhaBusca');
      i.oninput = () => montado.pintar(); $('regEscolhaTopo').append(l, i, f.cx); montado = { f, i };
      $('regEscolhaNao').onclick = () => d.close();
    }
    montado.i.value = ''; montado.f.limpar(); $('regEscolhaErro').textContent = ''; conta();
    montado.pintar = () => {
      olho?.disconnect();
      // a foto só é baixada quando aparece na janela
      olho = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { olho.unobserve(e.target); rosto(e.target.dataset.id).then((f) => { if (!f) return; const m = el('img'); m.src = f; m.alt = ''; e.target.replaceChildren(m); }, () => {}); } }, { root: corpo, rootMargin: '150px' });
      const rs = achar(registros, montado.i.value, montado.f.passa);
      corpo.replaceChildren(...(rs.length ? rs.map((r) => {
        const b = el('button', 'pick'), v = el('span', 'pick-img'); b.type = 'button'; v.dataset.id = r.id; b.setAttribute('aria-pressed', marcados.has(r.id));
        b.append(v, el('span', 'name', r.qra), el('span', 'name reg-det', `RG ${r.rg} · ${TIPOS[r.tipo]}`));
        b.onclick = () => { if (!marcados.delete(r.id)) { if (um) { marcados.clear(); for (const x of corpo.children) x.setAttribute('aria-pressed', false); } marcados.set(r.id, r); } b.setAttribute('aria-pressed', marcados.has(r.id)); conta(); };
        olho.observe(v); return b;
      }) : [el('p', '', registros.length ? 'Nada encontrado com essa pesquisa e esses filtros.' : 'Nenhum registro ainda. Registre alguém em Registrar QRA.')]));
    };
    corpo.replaceChildren(el('p', '', 'Carregando...'));
    ok.onclick = async () => {
      ok.disabled = true; ok.textContent = um ? 'Trocando...' : 'Adicionando...';
      try {
        const rs = await Promise.all([...marcados.values()].map(async (r) => { const img = await rosto(r.id); if (!img) throw new Error('foto'); return { ficha: ficha(r), modelo: r.modelo || '', img }; }));
        d.close(); await usar(rs);
      } catch (e) { console.error(e); $('regEscolhaErro').textContent = e.message === 'foto' ? 'A foto de um dos registros não existe mais. Abra esta janela de novo.' : falha(e); conta(); }
    };
    d.showModal();
    try { registros = await ler(); } catch (e) { console.error(e); corpo.replaceChildren(); $('regEscolhaErro').textContent = falha(e); return; }
    if (d.open) montado.pintar();
  }
  return { montar, escolher, simples, NA, esquecer: (id) => rostos.delete(id) };
})();
