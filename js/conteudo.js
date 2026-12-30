/* Conteúdo compartilhado: o admin cria, escolhe quem participa e exclui; membros adicionados editam; alunos adicionados só veem. */
const Conteudo = (() => {
  const NOMES = { investigacoes: 'Investigação', relatorios: 'Relatório', mapas: 'Mapa' };
  let contas = null, pessoasDe = null, alvo = null;   // alvo: { conta, itens } quando o admin olha o que é de um membro
  const docDe = (tipo, id) => Equipe.colecoes[tipo].pegar(id);
  const tituloDe = (tipo, d) => (!d ? '...' : tipo === 'investigacoes' ? nameOf(d) : tipo === 'relatorios' ? d.titulo || 'Sem título' : d.nome);
  const tiposRel = (d) => (d ? Relatorios.TIPOS[d.tipo].nome : '');

  function cartao(tipo, id, doc, rodape) {
    const b = el('div', 'cartao'), abre = el('button', 'cartao-abrir'); abre.type = 'button';
    const v = el('span', 'cartao-img');
    if (doc && tipo === 'investigacoes') v.append(miniBoard(doc, .15));
    else if (doc && tipo === 'mapas') v.append(picture(doc.img));
    else v.append(el('span', 'cartao-rel', 'BOPE - DIE'), el('span', 'cartao-linhas'));
    abre.append(v, el('span', 'tipo', NOMES[tipo] + (tipo === 'relatorios' ? ' · ' + tiposRel(doc) : '')), el('strong', '', tituloDe(tipo, doc)));
    b.append(abre);
    if (rodape) b.append(rodape);
    return [b, abre];
  }
  const participantes = (quem) => { const n = Object.keys(quem || {}).length; return n === 0 ? 'Só o admin' : n === 1 ? '1 pessoa' : n + ' pessoas'; };

  /* ---------- filtros: tipo e, só para o admin (só ele lê a lista de contas), usuário que participa ---------- */
  const filtro = { tipo: '', quem: '' };
  function pintarFiltros(todos) {
    $('compFiltros').hidden = !todos.length;
    const doUsuario = todos.filter((c) => !filtro.quem || c.quem?.[filtro.quem]);
    for (const b of document.querySelectorAll('[data-filtro]')) {
      const t = b.dataset.filtro;
      b.setAttribute('aria-pressed', t === filtro.tipo);
      b.dataset.n = doUsuario.filter((c) => !t || c.tipo === t).length;
    }
  }
  function opcoesQuem() {
    $('filtroQuemCx').hidden = !me.admin || !contas?.length;
    if (!contas) return;
    if (!contas.some((c) => c.id === filtro.quem)) filtro.quem = '';
    const op = (t, v) => { const o = el('option', '', t); o.value = v; return o; };
    const grupo = (nome, cargo) => { const g = el('optgroup'), cs = contas.filter((c) => c.cargo === cargo); g.label = nome; g.append(...cs.map((c) => op(c.usuario, c.id))); return cs.length ? [g] : []; };
    $('filtroQuem').replaceChildren(op('Todos', ''), ...grupo('Membros', 'membro'), ...grupo('Alunos', 'aluno'));
    $('filtroQuem').value = filtro.quem;
  }
  const lerContas = async () => { contas = (await Equipe.contas()).filter((c) => !c.excluida); opcoesQuem(); };
  function entrar() {
    pintar();
    if (me.admin) lerContas().then(pintar, (e) => console.warn('contas para o filtro', e));   // sem a lista, o filtro de tipo continua
  }

  function pintar() {
    if (area !== 'compartilhado') return;
    const todos = Equipe.compartilhados().filter((c) => docDe(c.tipo, c.id));
    pintarFiltros(todos);
    const itens = todos.filter((c) => (!filtro.tipo || c.tipo === filtro.tipo) && (!filtro.quem || c.quem?.[filtro.quem]));
    $('compAdmin').hidden = !me.admin;
    $('compTxt').textContent = me.admin ? 'O que você criar aqui aparece só para quem você adicionar. Membros editam; alunos só visualizam.'
      : me.cargo === 'aluno' ? 'Aqui aparece o que o admin liberou para você visualizar.' : 'Aqui aparece o que o admin compartilhou com você. O que você editar muda para todos que participam.';
    $('compVazio').hidden = itens.length > 0;
    $('compVazio').textContent = todos.length ? 'Nada encontrado com esse filtro.' : me.admin ? 'Nada compartilhado ainda.' : 'Nada foi compartilhado com você ainda.';
    $('compLista').replaceChildren(...itens.map((c) => {
      let pe = null;
      if (me.admin) {
        pe = el('div', 'cartao-pe');
        const p = el('button', 'btn', participantes(c.quem)); p.type = 'button'; p.title = 'Escolher quem participa'; p.onclick = () => pessoas(c.id);
        pe.append(p);
      }
      const [b, abre] = cartao(c.tipo, c.id, docDe(c.tipo, c.id), pe);
      abre.onclick = () => abrir(c.tipo, c.id);
      return b;
    }));
  }
  let timer = null;
  /* Algo compartilhado mudou: redesenha a lista sem repetir a cada tecla que alguém digita */
  function mudou() { if (!pronto) return; if (fora) barra(); if (area === 'compartilhado' && !timer) timer = setTimeout(() => { timer = null; pintar(); }, 200); }
  const abrir = (tipo, id) => openArea(AREA_DE[tipo], { tipo, id, volta: 'compartilhado' });

  /* Faixa no topo de um documento compartilhado, ou de um membro */
  function barra() {
    $('foraBar').hidden = !fora;
    if (!fora) return;
    const c = Equipe.comp(fora.id);
    $('foraVoltar').textContent = fora.volta === 'contas' ? '← Contas' : '← Conteúdo compartilhado';
    $('foraTxt').textContent = c ? (Equipe.podeEditar(fora.id) ? 'Compartilhado: suas mudanças aparecem para todos que participam' : 'Só visualização') : `De ${fora.dono}: só visualização`;
    $('foraPessoas').hidden = !me.admin || !c; $('foraPessoas').textContent = c ? participantes(c.quem) : '';
  }

  /* ---------- quem participa ---------- */
  async function pessoas(id, aoConfirmar) {
    const d = $('pessoas');
    pessoasDe = id; $('pesErro').textContent = ''; $('pesLista').replaceChildren(el('p', '', 'Carregando as contas...')); $('pesOk').disabled = true;
    if (!d.open) d.showModal();
    try { await lerContas(); } catch { $('pesLista').replaceChildren(); $('pesErro').textContent = SEM_BANCO; return; }
    const quem = id ? Equipe.comp(id)?.quem || {} : {};
    const grupo = (nome, cargo) => {
      const s = el('fieldset'); s.append(el('legend', '', nome));
      const cs = contas.filter((c) => c.cargo === cargo);
      if (!cs.length) s.append(el('p', '', 'Nenhuma conta criada.'));
      for (const c of cs) { const l = el('label', 'marca'), i = el('input'); i.type = 'checkbox'; i.value = c.id; i.checked = !!quem[c.id]; l.append(i, c.usuario); s.append(l); }
      return s;
    };
    $('pesLista').replaceChildren(grupo('Membros: veem e editam', 'membro'), grupo('Alunos: só visualizam', 'aluno'));
    $('pesOk').disabled = false;
    $('pesOk').onclick = async () => {
      const novo = Object.fromEntries([...$('pesLista').querySelectorAll('input:checked')].map((i) => [i.value, true]));
      $('pesOk').disabled = true;
      try { if (id) await Equipe.mudarPessoas(id, novo); else await aoConfirmar(novo); d.close(); mudou(); if (id) toast('Participantes atualizados.'); }
      catch (e) { console.error(e); $('pesErro').textContent = e.message === 'negado' ? 'O banco recusou. Confira se as regras do Firebase estão atualizadas.' : SEM_BANCO; }
      $('pesOk').disabled = false;
    };
  }

  /* ---------- criar ---------- */
  const criar = (tipo, doc) => pessoas(null, async (quem) => { await Equipe.criarCompartilhado(tipo, doc, quem); abrir(tipo, doc.id); });
  async function novaInv() {
    const r = await ask({ title: 'Nova investigação compartilhada', fields: [{ id: 'nome', label: 'Nome da investigação', max: 40 }], ok: 'Escolher participantes' });
    if (r?.nome) criar('investigacoes', { ...newCase(r.nome), criado: Date.now() });
  }
  async function novoRel(tipo) {
    const r = await ask({ title: Relatorios.TIPOS[tipo].nome + ': novo relatório compartilhado', fields: [{ id: 'nome', label: 'Título do relatório', max: 200 }], ok: 'Escolher participantes' });
    if (r?.nome) criar('relatorios', Relatorios.modelo(tipo, r.nome));
  }
  const novoMapa = () => chooseFile('.png,.jpg,.jpeg,image/png,image/jpeg', async (f) => { const img = await Mapas.lerArquivo(f); if (img) criar('mapas', Mapas.modelo(f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Mapa', img)); });
  /* Conteúdo próprio do admin passa a ser compartilhado */
  function mover(tipo, id) {
    if (!me.admin || !id) return;
    if (tipo === 'investigacoes') flush(); else if (tipo === 'mapas') Mapas.flush(); else Relatorios.flush();
    pessoas(null, async (quem) => { await Equipe.mover(tipo, id, quem); abrir(tipo, id); toast('Agora está no conteúdo compartilhado.'); });
  }

  /* ---------- o que é de um membro, só para o admin ver ---------- */
  async function verMembro(c) {
    let itens;
    try { itens = await Equipe.verDe(c.id); } catch { return toast(SEM_BANCO); }
    alvo = { conta: c, itens };
    $('membroTit').textContent = 'Conteúdo de ' + c.usuario; $('membroVazio').hidden = itens.length > 0;
    const pinta = () => $('membroLista').replaceChildren(...itens.map(({ tipo, id, doc }) => {
      const [b, abre] = cartao(tipo, id, doc);
      abre.onclick = async () => {
        Equipe.marcarDeOutro(id);
        if (tipo === 'investigacoes') cases[id] = doc; else if (tipo === 'mapas') Mapas.receber(doc); else Relatorios.receber(doc);
        await Equipe.resolver(doc); $('membro').close();
        openArea(AREA_DE[tipo], { tipo, id, volta: 'contas', dono: c.usuario });
      };
      return b;
    }));
    pinta(); if (!$('membro').open) $('membro').showModal();
    for (const i of itens) if (i.tipo !== 'relatorios') Equipe.resolver(i.doc).then((m) => { if (m && alvo?.itens === itens && $('membro').open) pinta(); });
  }

  function iniciar() {
    $('compInv').onclick = novaInv; $('compMapa').onclick = novoMapa;
    for (const b of document.querySelectorAll('[data-comp-rel]')) b.onclick = () => novoRel(b.dataset.compRel);
    for (const b of document.querySelectorAll('[data-filtro]')) b.onclick = () => { filtro.tipo = b.dataset.filtro; pintar(); };
    $('filtroQuem').onchange = () => { filtro.quem = $('filtroQuem').value; pintar(); };
    $('foraVoltar').onclick = () => openArea(fora.volta);
    $('foraPessoas').onclick = () => pessoas(fora.id);
    $('pesNo').onclick = () => $('pessoas').close(); $('membroFechar').onclick = () => $('membro').close();
    $('invMover').onclick = () => mover('investigacoes', cur?.id); $('relMover').onclick = () => mover('relatorios', Relatorios.aberto()?.id);
  }
  return { iniciar, entrar, mudou, barra, mover, verMembro };
})();
