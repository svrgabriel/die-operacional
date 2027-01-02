/* Sistema da Corregedoria. Cargos: admin e corregedor cuidam de tudo (só o admin cria contas e apaga atos);
   o militar bate o próprio ponto, pede ausência e vê as próprias advertências. Quem garante isso são as regras do banco. */
(() => {
  let eu = null, contas = [], area = '', vez = 0, tick = null;
  const CARGO = { admin: 'Admin', corregedor: 'Corregedor', militar: 'Militar' };
  const chefia = () => eu.cargo !== 'militar';
  const nomeDe = (c) => apelidoCompleto(c.posto, c.nome, c.rg);
  const ativos = () => contas.filter((c) => !c.excluida);
  const contaDe = (id) => contas.find((c) => c.id === id);

  /* ---------- peças da tela ---------- */
  const botao = (t, fn, cls = '') => { const b = el('button', 'btn ' + cls, t); b.type = 'button'; b.onclick = () => fn(b); return b; };
  function linha(titulo, textos, acoes = [], cls) {
    const l = el('div', 'linha'), d = el('div'), a = el('div', 'acoes');
    d.append(el('strong', cls, titulo), ...textos.filter(Boolean).map((t) => (t instanceof Node ? t : el('p', '', t)))); a.append(...acoes.filter(Boolean)); l.append(d); if (a.childNodes.length) l.append(a); return l;
  }
  const junto = (nos) => { const d = el('div'); d.dataset.junta = 1; d.append(...nos); return d; };
  const miudo = (t) => el('small', '', t);
  const vazio = (t) => el('p', 'vazio', t);
  const titulo = (t, s) => [el('h1', '', t), el('p', 'sub', s)];
  async function fazer(b, fn, aviso) {
    b.disabled = true;
    try { await fn(); toast(aviso); await Vivo.mudou(); await atualizar(); b.disabled = false; return true; } catch (e) { console.error(e); if (e.message === 'sessao') return sair(); toast(mensagem(e)); b.disabled = false; return false; }
  }
  function campo(c) {
    const d = el('div', c.larg || ''), id = 'c_' + c.id;
    if (c.tipo === 'marca') { const l = el('label', 'marca'), i = el('input'); i.type = 'checkbox'; i.id = id; l.append(i, c.nome); d.append(l); return d; }
    const l = el('label', '', c.nome + (c.opcional ? ' (opcional)' : '')); l.htmlFor = id;
    const i = el(c.opcoes ? 'select' : c.tipo === 'texto' ? 'textarea' : 'input'); i.id = id;
    if (c.opcoes) i.append(...c.opcoes.map(([v, t]) => new Option(t, v))); else if (c.tipo !== 'texto') i.type = c.tipo || 'text';
    if (c.max) i.maxLength = c.max; if (c.min) i.min = c.min; if (c.rg) { i.inputMode = 'numeric'; i.maxLength = 8; i.pattern = '[0-9]{1,8}'; i.title = 'Só números, até 8'; }
    if (c.sugere) i.setAttribute('list', c.sugere); i.required = !c.opcional; i.autocomplete = c.tipo === 'password' ? 'new-password' : 'off'; if (c.valor != null) i.value = c.valor;
    d.append(l, i); return d;
  }
  const valor = (id) => { const e = $('c_' + id); return e.type === 'checkbox' ? e.checked : e.value.trim().replace(/[ \t]+/g, ' '); };
  /* Formulário da página. fn devolve um texto de erro ou nada. */
  function formulario(tit, campos, ok, fn) {
    const f = el('form', 'bloco'), g = el('div', 'campos'), e = el('p', 'error'), b = el('button', 'btn red', ok); e.setAttribute('role', 'alert');
    g.append(...campos.map(campo)); f.append(el('h2', '', tit), g, e, b);
    f.onsubmit = async (ev) => { ev.preventDefault(); if (b.disabled) return; e.textContent = ''; b.disabled = true; try { e.textContent = await fn() || ''; } catch (x) { console.error(x); if (x.message === 'sessao') return sair(); e.textContent = mensagem(x); } b.disabled = false; };
    return f;
  }
  /* Janela: devolve os valores, ou null se cancelada */
  function janela({ tit, texto, campos = [], ok = 'Confirmar', perigo }) {
    const f = $('dlgForm'), d = $('dlg'), a = el('div', 'acoes'), b = el('button', 'btn red' + (perigo ? ' danger' : ''), ok); d.className = '';
    a.append(botao('Cancelar', () => d.close('')), b); f.replaceChildren(el('h3', '', tit), ...(texto ? [el('p', '', texto)] : []), ...campos.map(campo), a);
    return new Promise((res) => { let r = null; f.onsubmit = () => { r = Object.fromEntries(campos.map((c) => [c.id, valor(c.id)])); }; d.onclose = () => res(r); d.returnValue = ''; d.showModal(); });
  }
  async function mostrarImagem(tit, desenhar, arquivo) {
    const c = await desenhar(), blob = await new Promise((ok) => c.toBlob(ok, 'image/png')), url = URL.createObjectURL(blob), d = $('dlg'), img = el('img'), a = el('div', 'acoes');
    img.src = url; img.alt = tit; d.className = 'largo';
    a.append(botao('Fechar', () => d.close()), botao('Copiar imagem', async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Imagem copiada. Cole no Discord.'); } catch { toast('O navegador não deixou copiar. Use "Baixar imagem".'); } }),
      botao('Baixar imagem', () => { const l = el('a'); l.href = url; l.download = arquivo.normalize('NFD').replace(/[^\w.-]+/g, '-').toLowerCase(); l.click(); }, 'red'));
    $('dlgForm').onsubmit = null; $('dlgForm').replaceChildren(el('h3', '', tit), img, a); d.onclose = () => URL.revokeObjectURL(url); d.showModal();
  }
  /* Campos de quem recebe o ato: escolher uma conta preenche nome, RG e posto */
  const camposMilitar = (extra = {}) => [{ id: 'nome', nome: 'Nome do militar', max: 60, sugere: 'militares', ...extra }, { id: 'rg', nome: 'RG', rg: true }, { id: 'posto', nome: 'Posto', max: 30, valor: 'RCT' }];
  function ligarMilitar() {
    const dl = el('datalist'); dl.id = 'militares'; dl.append(...ativos().map((c) => new Option(nomeDe(c), c.nome))); $('pagina').append(dl);
    $('c_nome').oninput = () => { const c = ativos().filter((x) => x.nome === valor('nome')); if (c.length === 1) { $('c_rg').value = c[0].rg; $('c_posto').value = c[0].posto; } };
  }
  const KEY_ASSINA = () => 'corregedoria.assina.' + eu.id;
  function camposAssina() { let g; try { g = JSON.parse(localStorage.getItem(KEY_ASSINA())); } catch { /* sem nada guardado */ }
    return [{ id: 'assina', nome: 'Quem assina', max: 40, larg: 'l3', valor: g?.assina ?? eu.nome ?? '' }, { id: 'assinaPosto', nome: 'Posto de quem assina', max: 40, larg: 'l3', valor: g?.assinaPosto ?? eu.posto ?? '' }]; }
  const lerAssina = () => { const a = { assina: valor('assina'), assinaPosto: valor('assinaPosto') }; localStorage.setItem(KEY_ASSINA(), JSON.stringify(a)); return a; };
  const pesquisa = (rotulo, itens, desenhar, semNada) => {   // itens: [texto para procurar, dado]
    const cx = el('div'), tit = el('h2'), bar = el('div', 'barra'), i = el('input'), ls = el('div'), limpa = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    i.type = 'search'; i.placeholder = 'Pesquisar'; i.setAttribute('aria-label', 'Pesquisar em ' + rotulo.toLowerCase());
    const mostra = () => { const q = limpa(i.value.trim()), r = itens.filter(([t]) => limpa(t).includes(q)); tit.textContent = `${rotulo} (${itens.length})`; casar(ls, r.length ? r.map(([, d]) => { const x = desenhar(d); x.dataset.k = d.id + (d.uid || ''); return x; }) : [vazio(itens.length ? 'Nada encontrado.' : semNada)]); };
    i.oninput = mostra; bar.append(tit, i); cx.append(bar, ls); mostra();
    cx.dados = [itens, desenhar]; cx.receber = (d) => { [itens, desenhar] = d; mostra(); }; return cx;
  };
  /* Troca o conteúdo de pai pelos nós novos sem mexer no que não mudou: formulário, pesquisa, foco e linhas abertas ficam como estão */
  function casar(pai, novos) {
    const velhos = [...pai.childNodes], porK = new Map(velhos.filter((v) => v.dataset?.k).map((v) => [v.dataset.k, v]));
    const fica = novos.map((n, i) => {
      const v = n.dataset?.k ? porK.get(n.dataset.k) : velhos[i]?.dataset?.k ? null : velhos[i];
      if (!v || v.nodeName !== n.nodeName || v.className !== n.className) return n;
      if (n.nodeName === 'FORM') { const a = v.querySelector('#c_mid'), b = n.querySelector('#c_mid'); if (a && a.innerHTML !== b.innerHTML) { const q = a.value; a.replaceChildren(...b.childNodes); a.value = q; } return v; }
      if (v.receber) { v.receber(n.dados); return v; }
      if (n.dataset.junta) { casar(v, [...n.childNodes]); return v; }
      if (n.nodeName === 'DETAILS' && v.open) { n.preencher(); n.open = true; }
      return v.isEqualNode(n) ? v : n;
    });
    for (const v of velhos) if (!fica.includes(v)) v.remove();
    fica.forEach((n, i) => { if (pai.childNodes[i] !== n) pai.insertBefore(n, pai.childNodes[i] || null); });
  }
  const maisNovo = (a, b) => b.criado - a.criado;

  /* ---------- ausências e ponto: contas ---------- */
  const sitAusencia = (a) => (a.situacao === 'analise' && Date.now() >= a.criado + PRAZO_AUSENCIA ? 'aprovada' : a.situacao);
  const SIT = { analise: 'Em análise', aprovada: 'Aprovada', recusada: 'Recusada' };
  const ausencias = (arv) => Object.entries(arv || {}).flatMap(([mid, l]) => lista(l).map((a) => ({ ...a, mid }))).sort(maisNovo);
  const ausente = (as) => as.some((a) => sitAusencia(a) === 'aprovada' && a.ida <= hojeUTC() && hojeUTC() < a.retorno);
  const tempo = (p, ate = p.fim || Date.now()) => (p.ajuste || 0) + ate - p.inicio - lista(p.pausas).reduce((s, x) => s + Math.max(0, (x.ate || ate) - x.de), 0);
  const pausado = (p) => lista(p.pausas).some((x) => !x.ate);
  /* Quem está há 72 h ou mais sem ponto. A conta começa no último ponto, na criação da conta ou no fim da última ausência. */
  function semPonto(ultimo, servico, arv) {
    return ativos().filter((c) => c.cargo === 'militar' && !servico?.[c.id]).map((c) => {
      const as = ausencias({ [c.id]: arv?.[c.id] });
      const volta = as.filter((a) => sitAusencia(a) === 'aprovada' && a.retorno <= hojeUTC()).map((a) => a.retorno + 3 * HORA);
      return { c, fora: ausente(as), dias: Math.floor((Date.now() - Math.max(ultimo?.[c.id] || 0, c.criado, ...volta)) / DIA) };
    }).filter((x) => !x.fora && x.dias >= 3).sort((a, b) => b.dias - a.dias);
  }

  /* ---------- páginas ---------- */
  const PAGINAS = {
    async painel() {
      const [aus, serv, ult] = await Promise.all([Vivo.ler('ausencias'), Vivo.ler('emServico'), pedir('GET', 'ultimo')]);
      const pend = ausencias(aus).filter((a) => sitAusencia(a) === 'analise'), sp = semPonto(ult, serv, aus), fora = ativos().filter((c) => ausente(ausencias({ [c.id]: aus?.[c.id] })));
      const sec = (t, ls, v) => { const s = el('section'); s.dataset.junta = 1; s.append(el('h2', '', `${t} (${ls.length})`), ...(ls.length ? ls : [vazio(v)])); return s; }, g = el('div', 'avisos'); g.dataset.junta = 1;
      g.append(
        sec('Ausências para responder', pend.map((a) => linhaAusencia(a)), 'Nenhuma ausência esperando resposta.'),
        sec('Há 3 dias ou mais sem ponto', sp.map(({ c, dias }) => linha(nomeDe(c), [`${dias} dias sem registrar ponto`], [botao('Copiar aviso', () => copiar(`@${nomeDe(c)} está há ${dias} dias sem registrar ponto!`, 'Aviso copiado.'))])), 'Todos os militares estão em dia.'),
        sec('Em serviço agora', Object.keys(serv || {}).map((id) => linha(contaDe(id) ? nomeDe(contaDe(id)) : 'Conta removida', [])), 'Ninguém em serviço.'),
        sec('Ausentes', fora.map((c) => linha(nomeDe(c), [])), 'Ninguém ausente.'));
      return [...titulo('Painel', 'O que precisa de atenção da Corregedoria.'), g];
    },

    async blacklist() {
      const bl = lista(await Vivo.ler('blacklist')).sort(maisNovo);
      const ver = (d) => mostrarImagem('Inclusão em lista restritiva', () => Atos.blacklist(d), `blacklist-${d.nome}-${d.rg}.png`).catch((e) => { console.error(e); toast('Não foi possível gerar a imagem.'); });
      const f = formulario('Incluir na blacklist', [...camposMilitar(), { id: 'motivo', nome: 'Motivo', tipo: 'texto', max: 400, larg: 'l6' }, ...camposAssina()], 'Incluir e gerar imagem', async () => {
        const rg = valor('rg'), ja = lista(Vivo.agora('blacklist')).find((b) => b.rg === rg);
        if (ja) return `O RG ${rg} já está na blacklist (${ja.nome}).`;
        const d = { nome: valor('nome'), rg, posto: valor('posto'), motivo: valor('motivo'), ...lerAssina(), criado: AGORA, por: eu.usuario, origem: 'site' };
        await pedir('PUT', 'blacklist/' + novoId(), d); await abrir('blacklist', true); ver({ ...d, criado: Date.now() });
      });
      return [...titulo('Blacklist', 'Lista restritiva da corporação. Cada inclusão gera o ato administrativo em imagem.'), f,
        pesquisa('Na lista', bl.map((b) => [`${b.nome} ${b.rg} ${b.posto} ${b.motivo}`, b]), (b) => linha(`${b.nome}, RG ${b.rg}`, [b.motivo, miudo(`${b.posto}, incluído em ${dia(b.criado)} por ${b.assina}`)],
          [botao('Ver imagem', () => ver(b)), eu.cargo === 'admin' && botao('Remover', async (bt) => { if (await janela({ tit: `Remover ${b.nome} da blacklist?`, texto: 'O registro é apagado e não dá para desfazer.', ok: 'Remover', perigo: true })) fazer(bt, () => pedir('DELETE', 'blacklist/' + b.id), 'Removido da blacklist.'); }, 'danger')]), 'Ninguém na blacklist.')];
    },

    async advertencias() {
      const arv = chefia() ? await Vivo.ler('advertencias') : { [eu.id]: await Vivo.ler('advertencias/' + eu.id) };
      const todas = Object.entries(arv || {}).flatMap(([mid, l]) => lista(l).map((a) => ({ ...a, mid }))).sort(maisNovo), total = {};
      for (const a of todas) ((total[a.rg] ||= { leve: 0, media: 0, grave: 0 })[a.grau])++;
      const ver = (d) => mostrarImagem('Advertência', () => Atos.advertencia(d), `advertencia-${d.nome}-${d.rg}.png`).catch((e) => { console.error(e); toast('Não foi possível gerar a imagem.'); });
      const item = (a) => linha(chefia() ? `${a.nome}, RG ${a.rg}` : `Advertência ${INFRACOES[a.grau].nome.toLowerCase()}`, [
        el('p', a.grau, `${INFRACOES[a.grau].nome}, item ${a.item}${a.exoneracao ? ', com exoneração imediata' : ''}`), a.infracao, a.observacao && `Observação: ${a.observacao}`,
        miudo(`Em ${dia(a.criado)} por ${a.assina}` + (chefia() ? `. Total: ${total[a.rg].leve} leves, ${total[a.rg].media} médias, ${total[a.rg].grave} graves` : ''))],
      [botao('Ver imagem', () => ver(a)), eu.cargo === 'admin' && botao('Excluir', async (bt) => { if (await janela({ tit: `Excluir esta advertência de ${a.nome}?`, texto: 'O registro é apagado e não dá para desfazer.', ok: 'Excluir', perigo: true })) fazer(bt, () => pedir('DELETE', `advertencias/${a.mid}/${a.id}`), 'Advertência excluída.'); }, 'danger')]);
      if (!chefia()) return [...titulo('Advertências', 'As advertências que você recebeu.'), junto(todas.length ? todas.map(item) : [vazio('Você não tem advertências.')])];
      const f = formulario('Aplicar advertência', [...camposMilitar(), { id: 'grau', nome: 'Gravidade', opcoes: Object.entries(INFRACOES).map(([k, g]) => [k, g.nome]) }, { id: 'item', nome: 'Infração', opcoes: [], larg: 'inf' },
        { id: 'observacao', nome: 'Observação', tipo: 'texto', max: 400, larg: 'l6', opcional: true }, { id: 'exoneracao', nome: 'Exoneração imediata', tipo: 'marca', larg: 'l6' }, ...camposAssina()], 'Aplicar e gerar imagem', async () => {
        const grau = valor('grau'), n = +valor('item'), rg = valor('rg'), c = ativos().find((x) => x.rg === rg), obs = valor('observacao');
        const d = { nome: valor('nome'), rg, posto: valor('posto'), grau, item: n, infracao: INFRACOES[grau].itens[n - 1], ...(obs && { observacao: obs }), ...(grau === 'grave' && valor('exoneracao') && { exoneracao: true }), ...lerAssina(), criado: AGORA, por: eu.usuario, origem: 'site' };
        await pedir('PUT', `advertencias/${c ? c.id : 'externo'}/${novoId()}`, d); await abrir('advertencias', true); ver({ ...d, criado: Date.now() });
      });
      f.querySelector('.inf').style.gridColumn = 'span 4';
      const graus = f.querySelector('#c_grau'), muda = () => { f.querySelector('#c_item').replaceChildren(...INFRACOES[graus.value].itens.map((t, i) => new Option(`${i + 1}. ${t}`, i + 1))); f.querySelector('#c_exoneracao').closest('div').hidden = graus.value !== 'grave'; };
      graus.onchange = muda; muda();
      return [...titulo('Advertências', 'Conforme a tabela do Sistema de Advertências.'), f, pesquisa('Aplicadas', todas.map((a) => [`${a.nome} ${a.rg} ${INFRACOES[a.grau].nome} ${a.infracao} ${a.observacao || ''}`, a]), item, 'Nenhuma advertência aplicada.')];
    },

    async ausencias() {
      const arv = chefia() ? await Vivo.ler('ausencias') : { [eu.id]: await Vivo.ler('ausencias/' + eu.id) }, hoje = isoDe(hojeUTC()), saida = [];
      const datas = (min) => [{ id: 'ida', nome: 'Data de ida', tipo: 'date', larg: 'l3', min }, { id: 'retorno', nome: 'Data de retorno', tipo: 'date', larg: 'l3', min }, { id: 'motivo', nome: 'Motivo', tipo: 'texto', max: 300, larg: 'l6' }];
      const enviar = (quem, situacao) => async () => {
        const ida = Date.parse(valor('ida')), retorno = Date.parse(valor('retorno')), mid = quem || valor('mid');
        if (!(retorno - ida >= MIN_AUSENCIA * DIA)) return `A ausência precisa ser de pelo menos ${MIN_AUSENCIA} dias.`;
        const choca = ausencias({ [mid]: chefia() ? Vivo.agora('ausencias')?.[mid] : Vivo.agora('ausencias/' + mid) }).find((a) => sitAusencia(a) !== 'recusada' && a.ida < retorno && ida < a.retorno);
        if (choca) return `Já existe uma ausência de ${diaUTC(choca.ida)} a ${diaUTC(choca.retorno)}.`;
        await pedir('PUT', `ausencias/${mid}/${novoId()}`, { ida, retorno, motivo: valor('motivo'), situacao, criado: AGORA, origem: 'site', ...(situacao === 'aprovada' && { por: eu.usuario }) });
        toast(situacao === 'aprovada' ? 'Ausência registrada.' : 'Pedido enviado.'); await abrir('ausencias', true);
      };
      if (eu.cargo !== 'admin') saida.push(formulario('Pedir ausência', datas(hoje), 'Enviar pedido', enviar(eu.id, 'analise')));
      if (chefia()) {
        const outros = ativos().filter((c) => c.id !== eu.id);
        if (eu.cargo === 'admin') saida.push(outros.length ? formulario('Registrar ausência de um militar', [{ id: 'mid', nome: 'Militar', larg: 'l6', opcoes: outros.map((c) => [c.id, nomeDe(c)]) }, ...datas()], 'Registrar já aprovada', enviar('', 'aprovada')) : vazio('Crie as contas dos militares para registrar ausências.'));
      }
      const t = ausencias(arv);
      saida.push(pesquisa(chefia() ? 'Ausências' : 'Seus pedidos', t.map((a) => [`${contaDe(a.mid) ? nomeDe(contaDe(a.mid)) : ''} ${a.motivo} ${SIT[sitAusencia(a)]}`, a]), linhaAusencia, 'Nenhuma ausência.'));
      return [...titulo('Ausências', 'Mínimo de 3 dias. Sem resposta em 12 horas, o pedido é aprovado sozinho.'), ...saida];
    },

    async ponto() {
      const saida = [];
      if (eu.cargo !== 'admin') {
        const meus = chefia() ? (await Vivo.ler('pontos'))?.[eu.id] : await Vivo.ler('pontos/' + eu.id);
        saida.push(cartaoPonto(lista(meus).filter((p) => !p.fim).sort((a, b) => b.inicio - a.inicio)[0] || null));
        const ls = lista(meus).filter((p) => p.fim).sort((a, b) => b.inicio - a.inicio), s = junto([]);
        s.append(el('h2', '', `Seus pontos (${ls.filter((p) => !p.ajuste).length})`), ...(ls.length ? [el('p', '', `Últimos 7 dias: ${duracao(soma(ls, 7))}. Últimos 30 dias: ${duracao(soma(ls, 30))}.`), ...ls.slice(0, 100).map((p) => linhaPonto(p, eu.id))] : [vazio('Nenhum ponto registrado.')]));
        if (chefia()) { s.style.marginBottom = '36px'; } saida.push(s);
      }
      if (chefia()) {
        const tudo = await Vivo.ler('pontos');
        const gente = contas.filter((c) => !c.excluida || tudo?.[c.id]).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        saida.push(pesquisa('Pontos de todos', gente.map((c) => [nomeDe(c), c]), (c) => {
          const ls = lista(tudo?.[c.id]).sort((a, b) => b.inicio - a.inicio), d = el('details'), r = el('summary'), m = el('div');
          r.append(el('strong', '', nomeDe(c)), el('span', '', `7 dias: ${duracao(soma(ls, 7))}`), el('span', '', `30 dias: ${duracao(soma(ls, 30))}`), el('span', '', ls.some((p) => !p.fim) ? 'Em serviço agora' : ls.some((p) => !p.ajuste) ? `Último: ${dia(ls.find((p) => !p.ajuste).inicio)}` : 'Sem ponto'));
          d.preencher = () => { if (!m.childNodes.length) m.append(...(ls.length ? ls.slice(0, 100).map((p) => linhaPonto(p, c.id, true)) : [vazio('Nenhum ponto registrado.')])); };
          d.ontoggle = () => { if (d.open) d.preencher(); };
          d.append(r, m); return d;
        }, 'Nenhum militar com conta.'));
      }
      return [...titulo('Bate-ponto', chefia() ? 'Os pontos de todos os militares.' : 'Não esqueça de fechar seu ponto ao terminar o patrulhamento.'), ...saida];
    },

    /* Só leitura: pedir e aprovar a tag acontece no Discord, pelo bot, que grava em corregedoria/tags */
    async tags() {
      const ls = lista(await Vivo.ler('tags')).sort(maisNovo);
      return [...titulo('Registro de tags', 'Os pedidos de tag feitos no Discord. Aqui é só consulta.'), pesquisa('Pedidos', ls.map((p) => [`${p.nome} ${p.rg} ${p.discord} ${SIT[p.situacao]}`, p]), (p) =>
        linha(apelidoCompleto('RCT', p.nome, p.rg), [`Discord: ${p.discord}`, el('p', 'etq ' + p.situacao, SIT[p.situacao]), miudo(`Pedido em ${diaHora(p.criado)}` + (p.por ? `, respondido por ${p.por}` : ''))]), 'Nenhum pedido ainda. Eles aparecem aqui quando o bot do Discord estiver funcionando.')];
    },

    async contas() {
      const gravar = (c, acesso) => ({ [`logins/${c.usuario}`]: acesso.email, [`uids/${acesso.uid}`]: c.id, [`contas/${c.id}/uid`]: acesso.uid });
      const f = formulario('Criar conta', [{ id: 'usuario', nome: 'Usuário', max: 20 }, { id: 'senha', nome: 'Senha', tipo: 'password' }, { id: 'cargo', nome: 'Acesso', opcoes: [['militar', 'Militar'], ['corregedor', 'Corregedor']] }, { id: 'nome', nome: 'Nome do personagem', max: 40 }, { id: 'rg', nome: 'RG', rg: true }, { id: 'posto', nome: 'Posto', max: 30, valor: 'RCT' }], 'Criar conta', async () => {
        const usuario = valor('usuario').toLowerCase(), senha = $('c_senha').value, rg = valor('rg');
        if (!Auth.USUARIO.test(usuario)) return 'No usuário, use de 3 a 20 letras sem acento, números, hífen ou sublinhado, sem espaço.';
        if (senha.length < 6) return 'A senha precisa ter pelo menos 6 caracteres.';
        if (usuario === 'admin' || await Auth.emailDe(usuario)) return 'Já existe uma conta com esse usuário.';
        if (ativos().some((c) => c.rg === rg)) return 'Já existe uma conta com esse RG.';
        const id = 'm' + hex(8), a = await Auth.criarAcesso(senha);
        await pedir('PATCH', '', { [`logins/${usuario}`]: a.email, [`uids/${a.uid}`]: id, [`contas/${id}`]: { usuario, cargo: valor('cargo'), nome: valor('nome'), rg, posto: valor('posto'), criado: Date.now(), uid: a.uid } });
        toast(`Conta ${usuario} criada.`); await abrir('contas', true);
      });
      return [...titulo('Contas', 'Militar: bate ponto, pede ausência e vê as próprias advertências. Corregedor: cuida de todos os registros.'), f,
        pesquisa('Contas', ativos().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((c) => [`${nomeDe(c)} ${c.usuario}`, c]), (c) => linha(nomeDe(c), [miudo(`${c.usuario}, ${CARGO[c.cargo]}`)], [
          botao('Editar', async (b) => {
            const r = await janela({ tit: `Editar ${c.usuario}`, ok: 'Salvar', campos: [{ id: 'nome', nome: 'Nome do personagem', max: 40, valor: c.nome }, { id: 'rg', nome: 'RG', rg: true, valor: c.rg }, { id: 'posto', nome: 'Posto', max: 30, valor: c.posto }, { id: 'cargo', nome: 'Acesso', opcoes: [['militar', 'Militar'], ['corregedor', 'Corregedor']], valor: c.cargo }] });
            if (r) fazer(b, () => pedir('PATCH', 'contas/' + c.id, r), 'Conta atualizada.');
          }),
          botao('Trocar senha', async (b) => {
            const r = await janela({ tit: `Nova senha de ${c.usuario}`, texto: 'Quem estiver usando a conta precisa entrar de novo.', ok: 'Trocar', campos: [{ id: 'nova', nome: 'Nova senha', tipo: 'password' }] });
            if (!r) return; if (r.nova.length < 6) return toast('A senha precisa ter pelo menos 6 caracteres.');
            fazer(b, async () => { const a = await Auth.criarAcesso(r.nova); await pedir('PATCH', '', { ...gravar(c, a), [`uids/${c.uid}`]: null }); }, `Senha de ${c.usuario} trocada.`);
          }),
          botao('Excluir', async (b) => {
            if (await janela({ tit: `Excluir a conta ${c.usuario}?`, texto: 'A pessoa perde o acesso na hora. Os pontos, ausências e advertências continuam guardados.', ok: 'Excluir', perigo: true }))
              fazer(b, () => pedir('PATCH', '', { [`logins/${c.usuario}`]: null, [`uids/${c.uid}`]: null, [`contas/${c.id}/excluida`]: Date.now() }), 'Conta excluída.');
          }, 'danger')]), 'Nenhuma conta criada.')];
    },
  };

  function linhaAusencia(a) {
    const c = contaDe(a.mid), s = sitAusencia(a), nome = c ? nomeDe(c) : 'Conta removida', sozinha = s === 'aprovada' && a.situacao === 'analise';
    const responder = (situacao) => (b) => fazer(b, () => pedir('PATCH', `ausencias/${a.mid}/${a.id}`, { situacao, por: eu.usuario }), situacao === 'aprovada' ? 'Ausência aprovada.' : 'Ausência recusada.');
    const pode = chefia() && s === 'analise' && a.mid !== eu.id, meu = a.mid === eu.id && a.situacao === 'analise' && s === 'analise';
    return linha(chefia() ? nome : `${diaUTC(a.ida)} a ${diaUTC(a.retorno)}`, [chefia() && `De ${diaUTC(a.ida)} a ${diaUTC(a.retorno)}`, `Motivo: ${a.motivo}`, el('p', 'etq ' + s, sozinha ? 'Aprovada sozinha, sem resposta em 12 horas' : SIT[s]),
      miudo(s === 'analise' ? `Aprova sozinha em ${duracao(a.criado + PRAZO_AUSENCIA - Date.now())}` : `Pedida em ${diaHora(a.criado)}${a.por ? `, respondida por ${a.por}` : ''}`)], [
      pode && botao('Aprovar', responder('aprovada'), 'verde'), pode && botao('Recusar', responder('recusada'), 'danger'),
      s === 'aprovada' && botao('Copiar mensagem', () => copiar(`QRA: @${nome}\nData de início: ${diaUTC(a.ida)}\nData de retorno: ${diaUTC(a.retorno)}\nMotivo: ${a.motivo}`, 'Mensagem copiada. Cole no Discord.')),
      (meu || (chefia() && s !== 'analise')) && botao(meu ? 'Cancelar pedido' : 'Excluir', async (b) => { if (await janela({ tit: meu ? 'Cancelar este pedido?' : `Excluir a ausência de ${nome}?`, ok: meu ? 'Cancelar pedido' : 'Excluir', perigo: true })) fazer(b, () => pedir('DELETE', `ausencias/${a.mid}/${a.id}`), meu ? 'Pedido cancelado.' : 'Ausência excluída.'); }, 'danger')]);
  }
  const soma = (ls, dias) => ls.filter((p) => p.inicio >= Date.now() - dias * DIA).reduce((s, p) => s + tempo(p), 0);
  function linhaPonto(p, mid, gerir) {
    const n = lista(p.pausas).length;
    return linha(p.ajuste ? `${diaHora(p.inicio)}, ajuste de horas` : `${diaHora(p.inicio)} até ${p.fim ? diaHora(p.fim) : 'agora'}`, p.ajuste ? [`${p.ajuste > 0 ? '+' : '-'}${duracao(Math.abs(p.ajuste))}`, `Motivo: ${p.motivo}`, miudo(`Feito por ${p.fechadoPor}`)] : [`${duracao(tempo(p))}${n ? `, com ${n} ${n === 1 ? 'pausa' : 'pausas'}` : ''}${!p.fim ? (pausado(p) ? ' (pausado)' : ' (em serviço)') : ''}`, p.fechadoPor && miudo(`Fechado por ${p.fechadoPor}`)], gerir ? [
      !p.fim && botao('Fechar ponto', async (b) => {
        const r = await janela({ tit: 'Fechar este ponto', texto: 'Informe quando o serviço terminou, no horário de Brasília.', ok: 'Fechar ponto', campos: [{ id: 'fim', nome: 'Terminou em', tipo: 'datetime-local', valor: isoBR(Date.now()) }] });
        if (!r) return; const fim = Date.parse(r.fim + ':00-03:00');
        if (!(fim >= p.inicio && fim <= Date.now())) return toast('O horário precisa ficar entre o início do ponto e agora.');
        fazer(b, () => pedir('PATCH', '', { [`pontos/${mid}/${p.id}/fim`]: fim, [`pontos/${mid}/${p.id}/fechadoPor`]: eu.usuario, [`emServico/${mid}`]: null }), 'Ponto fechado.');
      }),
      botao('Excluir', async (b) => { if (await janela({ tit: 'Excluir este ponto?', texto: 'O tempo deixa de contar e não dá para desfazer.', ok: 'Excluir', perigo: true })) fazer(b, () => pedir('PATCH', '', { [`pontos/${mid}/${p.id}`]: null, ...(!p.fim && { [`emServico/${mid}`]: null }) }), 'Ponto excluído.'); }, 'danger')] : []);
  }
  const isoBR = (t) => new Date(t - 3 * HORA).toISOString().slice(0, 16);
  function cartaoPonto(p) {
    const cx = el('section', 'bloco ponto'), e = el('div'), r = el('div', 'relogio'), a = el('div', 'acoes'), M = eu.id, para = p && pausado(p);
    clearInterval(tick); cx.dataset.k = p ? p.id + lista(p.pausas).length + para : 'fechado';
    const mostra = () => { const s = p ? Math.max(0, Math.floor(tempo(p) / 1000)) : 0; r.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
    mostra(); if (p && !para) tick = setInterval(mostra, 1000);
    e.append(r, el('p', '', !p ? 'Ponto fechado' : para ? 'Ponto pausado' : `Em serviço desde ${diaHora(p.inicio)}`));
    const b = (t, on, cls, aviso, corpo) => { const x = botao(t, (bt) => fazer(bt, () => pedir('PATCH', '', corpo()), aviso), cls); x.disabled = !on; return x; };
    a.append(
      b('Iniciar', !p, 'verde', 'Ponto iniciado.', () => { const id = novoId(); return { [`pontos/${M}/${id}`]: { inicio: AGORA, origem: 'site' }, [`emServico/${M}`]: id, [`ultimo/${M}`]: AGORA }; }),
      b('Pausar', p && !para, '', 'Ponto pausado.', () => ({ [`pontos/${M}/${p.id}/pausas/p${lista(p.pausas).length}`]: { de: AGORA } })),
      b('Retornar', para, '', 'Ponto retomado.', () => { const x = lista(p.pausas).find((q) => !q.ate); return { [`pontos/${M}/${p.id}/pausas/${x.id}`]: { de: x.de, ate: AGORA } }; }),
      b('Terminar', p, 'danger', 'Ponto fechado.', () => ({ [`pontos/${M}/${p.id}/fim`]: AGORA, [`emServico/${M}`]: null, [`ultimo/${M}`]: AGORA })));
    cx.append(e, a); return cx;
  }

  /* ---------- navegação ---------- */
  const ABAS = { painel: 'Painel', blacklist: 'Blacklist', advertencias: 'Advertências', ausencias: 'Ausências', ponto: 'Bate-ponto', tags: 'Registro de tags', contas: 'Contas' };
  const minhasAbas = () => (eu.cargo === 'admin' ? Object.keys(ABAS) : eu.cargo === 'corregedor' ? Object.keys(ABAS).filter((a) => a !== 'contas') : ['ponto', 'ausencias', 'advertencias']);
  const FONTES = { painel: ['emServico'], blacklist: ['blacklist'], advertencias: ['advertencias'], ponto: ['pontos'], tags: ['tags'] };
  const fontes = (a) => (chefia() ? ['contas', 'ausencias', ...(FONTES[a] || [])] : [`${{ ponto: 'pontos' }[a] || a}/${eu.id}`]);
  async function montar() {
    if (chefia()) { contas = lista(await Vivo.ler('contas')); await Vivo.ler('ausencias'); contar(); }
    return PAGINAS[area]();
  }
  async function abrir(qual, parado) {   // parado: a mesma página de novo, com o formulário limpo
    const v = ++vez, pg = $('pagina'), topo = parado ? pg.scrollTop : 0; area = qual; clearInterval(tick);
    for (const b of $('abas').children) { if (b.dataset.area === qual) { b.setAttribute('aria-current', 'page'); if (!parado) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else b.removeAttribute('aria-current'); }
    if (!parado) { pg.replaceChildren(el('p', 'sub', 'Carregando...')); history.replaceState(null, '', '#' + qual); }
    try {
      Vivo.usar(fontes(qual)); if (parado) await Vivo.mudou();
      const nos = await montar();
      if (v !== vez) return;
      pg.replaceChildren(...nos); pg.scrollTop = topo; if ($('c_nome') && qual !== 'contas') ligarMilitar();
    } catch (e) {
      console.error(e); if (v !== vez) return;
      if (e.message === 'sessao') return sair();
      Vivo.usar([]); pg.replaceChildren(el('p', 'error', e.message === 'negado' ? 'Esta conta não tem acesso a esta área.' : SEM_BANCO), botao('Tentar de novo', () => abrir(qual)));
    }
  }
  /* Algo mudou no banco: junta as novidades à página aberta. Espera o dedo ou o mouse soltar, para não trocar um botão no meio do clique. */
  let apertado = false, esperando = false, agendado;
  async function atualizar() {
    if (apertado) { esperando = true; return; }
    const v = vez, pg = $('pagina');
    try {
      const nos = await montar();
      if (v !== vez || $('pagina').querySelector('.sub')?.textContent === 'Carregando...') return;
      const dl = $('militares'); dl?.remove(); casar(pg, nos); if (dl) ligarMilitar();
    } catch (e) { console.error(e); if (e.message === 'sessao') sair(); }
  }
  const agendar = () => { clearTimeout(agendado); agendado = setTimeout(atualizar, 80); };
  addEventListener('pointerdown', () => { apertado = true; }, true);
  for (const x of ['pointerup', 'pointercancel', 'blur']) addEventListener(x, () => { apertado = false; if (esperando) { esperando = false; agendar(); } }, true);
  function contar() {
    const n = { ausencias: ausencias(Vivo.agora('ausencias')).filter((a) => sitAusencia(a) === 'analise').length };
    for (const b of $('abas').children) { const k = n[b.dataset.area] || 0, x = b.querySelector('b'); if (+(x?.textContent || 0) === k) continue; x?.remove(); if (k) { const y = el('b', '', k); y.title = 'esperando resposta'; b.append(y); } }
  }
  function sair() { Auth.sair(); location.hash = ''; location.reload(); }
  async function comecar() {
    const s = Auth.sessao();
    if (!s) { $('login').hidden = false; $('user').focus(); return; }
    if (s.usuario === 'admin') eu = { id: 'admin', usuario: 'admin', cargo: 'admin' };
    else {
      try { const id = await pedir('GET', 'uids/' + s.uid), c = id && await pedir('GET', 'contas/' + id); if (!c) throw new Error('sessao'); eu = { ...c, id }; contas = [eu]; }
      catch (e) { Auth.sair(); $('login').hidden = false; $('loginErro').textContent = mensagem(e); return; }
    }
    $('login').hidden = true; $('app').hidden = false; $('quem').textContent = eu.nome ? nomeDe(eu) : 'admin';
    $('abas').replaceChildren(...minhasAbas().map((a) => { const b = el('button', '', ABAS[a]); b.type = 'button'; b.dataset.area = a; b.onclick = () => abrir(a); return b; }));
    Vivo.ouvir(agendar, (caiu) => { $('sinc').textContent = caiu ? 'Sem conexão, tentando de novo' : ''; });
    setInterval(() => { if (!document.hidden && !$('dlg').open) atualizar(); }, 60000);   // tempos e prazos contados na tela
    const h = location.hash.slice(1); abrir(minhasAbas().includes(h) ? h : minhasAbas()[0]);
  }
  $('sair').onclick = sair;
  $('loginForm').onsubmit = async (e) => {
    e.preventDefault(); if ($('loginOk').disabled) return;
    $('loginErro').textContent = ''; $('loginOk').disabled = true;
    try { if (await Auth.entrar($('user').value, $('pass').value)) { $('pass').value = ''; await comecar(); } else $('loginErro').textContent = 'Usuário ou senha incorretos.'; } catch (x) { $('loginErro').textContent = mensagem(x); }
    $('loginOk').disabled = false;
  };
  comecar();
})();
