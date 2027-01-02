/* Sistema da Corregedoria. Cargos: admin e corregedor cuidam de tudo (só o admin cria contas e apaga atos);
   o militar bate o próprio ponto, pede ausência e vê as próprias advertências. Quem garante isso são as regras do banco. */
(() => {
  let eu = null, contas = [], area = '', vez = 0, tick = null;
  let pode = {}, serv = {}, cfg = null, rank = 'semana:0';   // pode: o que o bot deixa esta conta mandar. serv: membros, calls e reuniões do Discord. cfg: a configuração do bot
  const POSTOS = ['Recruta', 'Soldado', 'Cabo', '3° Sargento', '2° Sargento', '1° Sargento', 'Subtenente', '2° Tenente', '1° Tenente', 'Capitão', 'Major', 'Tenente-coronel', 'Coronel'];   // a ordem de PATENTES, em bot/regras.mjs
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
    try { const t = await fn(); toast(typeof t === 'string' ? t : aviso); await Vivo.mudou(); await atualizar(); b.disabled = false; return true; } catch (e) { console.error(e); if (e.message === 'sessao') return sair(); toast(e.aviso || mensagem(e)); b.disabled = false; return false; }
  }
  function campo(c) {
    const d = el('div', c.larg || ''), id = 'c_' + c.id;
    if (c.tipo === 'marca') { const l = el('label', 'marca'), i = el('input'); i.type = 'checkbox'; i.id = id; l.append(i, c.nome); d.append(l); return d; }
    const l = el('label', '', c.nome + (c.opcional ? ' (opcional)' : '')); l.htmlFor = id;
    const i = el(c.opcoes ? 'select' : c.tipo === 'texto' ? 'textarea' : 'input'); i.id = id;
    if (c.opcoes) i.append(...c.opcoes.map(([v, t]) => new Option(t, v))); else if (c.tipo !== 'texto') i.type = c.tipo || 'text';
    if (c.max) i.maxLength = c.max; if (c.min) i.min = c.min; if (c.rg) { i.inputMode = 'numeric'; i.maxLength = 8; i.pattern = '[0-9]{1,8}'; i.title = 'Só números, até 8'; }
    if (c.sugere) i.setAttribute('list', c.sugere); if (c.dica) i.placeholder = c.dica; i.required = !c.opcional; i.autocomplete = c.tipo === 'password' ? 'new-password' : 'off'; if (c.valor != null) i.value = c.valor;
    d.append(l, i); return d;
  }
  const valor = (id) => { const e = $('c_' + id); return e.type === 'checkbox' ? e.checked : e.value.trim().replace(/[ \t]+/g, ' '); };
  /* Formulário da página. fn devolve um texto de erro ou nada. */
  function formulario(tit, campos, ok, fn) {
    const f = el('form', 'bloco'), g = el('div', 'campos'), e = el('p', 'error'), b = el('button', 'btn red', ok); e.setAttribute('role', 'alert');
    g.append(...campos.map(campo)); f.append(el('h2', '', tit), g, e, b); if (campos.some((c) => c.sugere === 'membros')) f.append(listaMembros());
    f.onsubmit = async (ev) => { ev.preventDefault(); if (b.disabled) return; e.textContent = ''; b.disabled = true; try { e.textContent = await fn() || ''; } catch (x) { console.error(x); if (x.message === 'sessao') return sair(); e.textContent = x.aviso || mensagem(x); } b.disabled = false; };
    return f;
  }
  /* Janela: devolve os valores, ou null se cancelada */
  function janela({ tit, texto, campos = [], ok = 'Confirmar', perigo, so }) {
    const f = $('dlgForm'), d = $('dlg'), a = el('div', 'acoes'), b = el('button', 'btn red' + (perigo ? ' danger' : ''), ok); d.className = '';
    if (!so) a.append(botao('Cancelar', () => d.close(''))); a.append(b); f.replaceChildren(el('h3', '', tit), ...(texto ? [el('p', '', texto)] : []), ...campos.map(campo), a);
    return new Promise((res) => { let r = null; f.onsubmit = () => { r = Object.fromEntries(campos.map((c) => [c.id, valor(c.id)])); }; d.onclose = () => res(r); d.returnValue = ''; d.showModal(); });
  }
  const recado = (tit, texto) => janela({ tit, texto, so: true, ok: 'Entendi' });
  async function mostrarImagem(tit, desenhar, arquivo) {
    const c = await desenhar(), blob = await new Promise((ok) => c.toBlob(ok, 'image/png')), url = URL.createObjectURL(blob), d = $('dlg'), img = el('img'), a = el('div', 'acoes');
    img.src = url; img.alt = tit; d.className = 'largo';
    a.append(botao('Fechar', () => d.close()), botao('Copiar imagem', async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Imagem copiada. Cole no Discord.'); } catch { toast('O navegador não deixou copiar. Use "Baixar imagem".'); } }),
      botao('Baixar imagem', () => { const l = el('a'); l.href = url; l.download = arquivo.normalize('NFD').replace(/[^\w.-]+/g, '-').toLowerCase(); l.click(); }, 'red'));
    $('dlgForm').onsubmit = null; $('dlgForm').replaceChildren(el('h3', '', tit), img, a); d.onclose = () => URL.revokeObjectURL(url); d.showModal();
  }
  /* A foto só é baixada aqui, ao abrir */
  async function verFoto(f) {
    const d = $('dlg'), img = el('img'), a = el('div', 'acoes'), t = el('p', '', 'Carregando...'); img.alt = `Foto de ${f.nome}`; d.className = 'largo';
    a.append(botao('Fechar', () => d.close())); $('dlgForm').onsubmit = null; d.onclose = null; $('dlgForm').replaceChildren(el('h3', '', `${f.nome}, RG ${f.rg}`), t, a); d.showModal();
    try {
      const v = await pedir('GET', `${f.situacao === 'analise' ? 'fotosNova' : 'fotosImg'}/${f.id}`);
      if (!v?.startsWith('data:image/jpeg;base64,')) throw new Error('imagem');
      img.src = v; t.replaceWith(img); const l = el('a', 'btn', 'Baixar'); l.href = v; l.download = `foto-${f.rg}.jpg`; a.append(l);
    } catch (e) { console.error(e); t.textContent = 'Não foi possível abrir a foto. Atualize a página e tente de novo.'; }
  }
  /* ---------- ordens para o bot ----------
     O site grava a ordem, e o bot cumpre no Discord em nome de quem mandou, com os cargos da pessoa lá. Quem confere são as regras do banco e o bot. */
  async function saberBot() {
    pode = await pedir('GET', 'poderes/' + eu.id).catch((e) => { if (e.message === 'sessao') throw e; return null; }) || {};
    const gere = pode.comando || pode.horas || pode.marcar || eu.cargo === 'admin';
    [serv, cfg] = await Promise.all([gere && pedir('GET', 'servidor').catch(() => null), pode.admin && pedir('GET', 'servidorAdmin').catch(() => null)]); serv ||= {};
  }
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  /* Devolve { ok, texto } ou null, se o bot estiver desligado. Nesse caso a ordem é retirada, e ele não a cumpre depois. */
  async function ordem(tipo, dados) {
    const onde = `ordens/${eu.id}/${novoId()}`, t0 = Date.now(); let pego = false;
    await pedir('PUT', onde, { criado: AGORA, tipo, dados });
    while (Date.now() - t0 < 90000) {
      await espera(500);
      const o = await pedir('GET', onde).catch((e) => { if (e.message === 'sessao') throw e; return null; });
      if (o?.resposta) return o.resposta;
      pego ||= !!o?.pego;
      if (!pego && Date.now() - t0 > 8000) try { await pedir('DELETE', onde); return null; } catch (e) { if (e.message === 'negado') pego = true; else if (e.message === 'sessao') throw e; }   // negado: o bot acabou de pegar
    }
    return { ok: false, texto: 'O bot ainda não respondeu. Confira no Discord o que foi feito antes de tentar de novo.' };
  }
  const erroDe = (texto) => Object.assign(new Error('bot'), { aviso: texto });
  /* soSite: o que fazer sem o bot, quando dá para registrar só no site. Devolve a resposta, ou nada se foi só no site. */
  async function mandar(tipo, dados, soSite) {
    const r = await ordem(tipo, dados);
    if (r?.ok) return r;
    if (r) throw erroDe(r.texto);
    if (!soSite) throw erroDe('O bot não respondeu, e nada foi feito. Tente de novo em um minuto.');
    if (!await janela({ tit: 'O bot não respondeu', texto: 'Ele pode estar reiniciando. Quer registrar só no site? Nada vai aparecer no Discord.', ok: 'Registrar só no site' })) throw erroDe('Nada foi registrado. Tente de novo em um minuto.');
    await soSite();
  }
  /* Respostas longas ou com aviso ficam na tela até a pessoa fechar */
  const contarResposta = async (r) => { if (!r) toast('Registrado só no site.'); else if (r.texto.length > 110 || r.texto.includes('⚠')) await recado('Resposta do bot', r.texto); else toast(r.texto); };
  /* Manda e mostra o resultado, para botões fora de formulário. qual: a página para abrir de novo */
  async function mandarJa(b, tipo, dados, qual) {
    b.disabled = true;
    try { const r = await mandar(tipo, dados); if (qual) await abrir(qual, true); await contarResposta(r); } catch (e) { console.error(e); if (e.message === 'sessao') return sair(); toast(e.aviso || mensagem(e)); }
    b.disabled = false;
  }
  const listaMembros = () => { const dl = el('datalist'); dl.id = 'membros'; dl.append(...Object.values(serv.membros || {}).sort((a, b) => a.localeCompare(b, 'pt-BR')).map((t) => new Option(t, t))); return dl; };
  const campoMembro = (id, nome, extra) => ({ id, nome, sugere: 'membros', larg: 'l6', dica: 'Digite o nome ou o RG e escolha na lista', ...extra });
  function lerMembro(id) {
    const v = valor(id), achado = Object.entries(serv.membros || {}).find(([, t]) => t.trim().replace(/[ \t]+/g, ' ') === v);
    if (!achado) throw erroDe('Escolha a pessoa na lista de membros do Discord.');
    return achado[0];
  }
  const dataBR = (iso) => iso.split('-').reverse().join('/');
  /* Diz, no topo da página, se o que for feito ali sai no Discord */
  const nota = (poder, sai) => el('p', 'nota', pode[poder] ? sai : eu.cargo === 'admin' ? 'Por enquanto isto fica só no site. Para sair também no Discord, diga quem é você lá, na aba Configurações.'
    : `Por enquanto isto fica só no site. Para sair também no Discord, seu apelido no servidor precisa ter o RG da sua conta, e você precisa do cargo ${poder === 'militar' ? 'de militar' : 'do comando'}.`);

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
        const soSite = () => pedir('PUT', 'blacklist/' + novoId(), d); let r;
        if (pode.comando) r = await mandar('blacklist', { nome: d.nome, rg, posto: d.posto, motivo: d.motivo, assina: `${d.assina}, ${d.assinaPosto}` }, soSite); else await soSite();
        await abrir('blacklist', true); if (pode.comando) await contarResposta(r); ver({ ...d, criado: Date.now() });
      });
      return [...titulo('Blacklist', 'Lista restritiva da corporação. Cada inclusão gera o ato administrativo em imagem.'), nota('comando', 'O bot também posta a inclusão no canal da blacklist, no Discord.'), f,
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
      const f = formulario('Aplicar advertência', [...(pode.comando ? [campoMembro('quem', 'Militar no Discord'), { id: 'fora', nome: 'A pessoa não está no Discord (registra só no site)', tipo: 'marca', larg: 'l6' }] : []), ...camposMilitar(), { id: 'grau', nome: 'Gravidade', opcoes: Object.entries(INFRACOES).map(([k, g]) => [k, g.nome]) }, { id: 'item', nome: 'Infração', opcoes: [], larg: 'inf' },
        { id: 'observacao', nome: 'Observação', tipo: 'texto', max: 400, larg: 'l6', opcional: true }, { id: 'exoneracao', nome: 'Exoneração imediata', tipo: 'marca', larg: 'l6' }, ...camposAssina()], pode.comando ? 'Aplicar advertência' : 'Aplicar e gerar imagem', async () => {
        const grau = valor('grau'), n = +valor('item');
        if (pode.comando && !valor('fora')) {
          const a = lerAssina(), r = await mandar('advertencia', { grau, quem: lerMembro('quem'), item: String(n), observacao: valor('observacao'), ...(grau === 'grave' && { exoneracao: valor('exoneracao') ? 'sim' : 'nao' }), assina: `${a.assina}, ${a.assinaPosto}` });
          await abrir('advertencias', true); return void await contarResposta(r);
        }
        const rg = valor('rg'), c = ativos().find((x) => x.rg === rg), obs = valor('observacao');
        const d = { nome: valor('nome'), rg, posto: valor('posto'), grau, item: n, infracao: INFRACOES[grau].itens[n - 1], ...(obs && { observacao: obs }), ...(grau === 'grave' && valor('exoneracao') && { exoneracao: true }), ...lerAssina(), criado: AGORA, por: eu.usuario, origem: 'site' };
        await pedir('PUT', `advertencias/${c ? c.id : 'externo'}/${novoId()}`, d); await abrir('advertencias', true); ver({ ...d, criado: Date.now() });
      });
      f.querySelector('.inf').style.gridColumn = 'span 4';
      const graus = f.querySelector('#c_grau'), muda = () => { f.querySelector('#c_item').replaceChildren(...INFRACOES[graus.value].itens.map((t, i) => new Option(`${i + 1}. ${t}`, i + 1))); f.querySelector('#c_exoneracao').closest('div').hidden = graus.value !== 'grave'; };
      graus.onchange = muda; muda();
      const fora = f.querySelector('#c_fora');
      if (fora) { const troca = () => { for (const k of ['quem', 'nome', 'rg', 'posto']) { const i = f.querySelector('#c_' + k); i.disabled = i.parentElement.hidden = (k === 'quem') === fora.checked; } }; fora.onchange = troca; troca(); }
      return [...titulo('Advertências', 'Conforme a tabela do Sistema de Advertências.'), nota('comando', 'O bot também entrega o cargo da advertência e posta a mensagem no Discord.'), f, pesquisa('Aplicadas', todas.map((a) => [`${a.nome} ${a.rg} ${INFRACOES[a.grau].nome} ${a.infracao} ${a.observacao || ''}`, a]), item, 'Nenhuma advertência aplicada.')];
    },

    async ausencias() {
      const arv = chefia() ? await Vivo.ler('ausencias') : { [eu.id]: await Vivo.ler('ausencias/' + eu.id) }, hoje = isoDe(hojeUTC()), saida = [];
      const datas = (min, l = '') => [{ id: l + 'ida', nome: 'Data de ida', tipo: 'date', larg: 'l3', min }, { id: l + 'retorno', nome: 'Data de retorno', tipo: 'date', larg: 'l3', min }, { id: l + 'motivo', nome: 'Motivo', tipo: 'texto', max: 300, larg: 'l6' }];
      const enviar = (quem, situacao) => async () => {
        const ida = Date.parse(valor('ida')), retorno = Date.parse(valor('retorno')), mid = quem || valor('mid');
        if (!(retorno - ida >= MIN_AUSENCIA * DIA)) return `A ausência precisa ser de pelo menos ${MIN_AUSENCIA} dias.`;
        const choca = ausencias({ [mid]: chefia() ? Vivo.agora('ausencias')?.[mid] : Vivo.agora('ausencias/' + mid) }).find((a) => sitAusencia(a) !== 'recusada' && a.ida < retorno && ida < a.retorno);
        if (choca) return `Já existe uma ausência de ${diaUTC(choca.ida)} a ${diaUTC(choca.retorno)}.`;
        const soSite = () => pedir('PUT', `ausencias/${mid}/${novoId()}`, { ida, retorno, motivo: valor('motivo'), situacao, criado: AGORA, origem: 'site', ...(situacao === 'aprovada' && { por: eu.usuario }) });
        if (quem && pode.militar) { const r = await mandar('ausencia', { ida: dataBR(valor('ida')), retorno: dataBR(valor('retorno')), motivo: valor('motivo') }, soSite); await abrir('ausencias', true); return void await contarResposta(r); }
        await soSite();
        toast(situacao === 'aprovada' ? 'Ausência registrada.' : 'Pedido enviado.'); await abrir('ausencias', true);
      };
      if (eu.cargo !== 'admin') saida.push(formulario('Pedir ausência', datas(hoje), 'Enviar pedido', enviar(eu.id, 'analise')));
      if (chefia()) {
        const outros = ativos().filter((c) => c.id !== eu.id);
        if (pode.comando) saida.push(formulario('Registrar licença de um militar', [campoMembro('quem', 'Militar no Discord'), ...datas(undefined, 'l_')], 'Registrar já aprovada', async () => {
          const r = await mandar('licenca', { quem: lerMembro('quem'), ida: dataBR(valor('l_ida')), retorno: dataBR(valor('l_retorno')), motivo: valor('l_motivo') }); await abrir('ausencias', true); await contarResposta(r);
        }));
        else if (eu.cargo === 'admin') saida.push(outros.length ? formulario('Registrar ausência de um militar', [{ id: 'mid', nome: 'Militar', larg: 'l6', opcoes: outros.map((c) => [c.id, nomeDe(c)]) }, ...datas()], 'Registrar já aprovada', enviar('', 'aprovada')) : vazio('Crie as contas dos militares para registrar ausências.'));
      }
      const t = ausencias(arv);
      saida.push(pesquisa(chefia() ? 'Ausências' : 'Seus pedidos', t.map((a) => [`${contaDe(a.mid) ? nomeDe(contaDe(a.mid)) : ''} ${a.motivo} ${SIT[sitAusencia(a)]}`, a]), linhaAusencia, 'Nenhuma ausência.'));
      return [...titulo('Ausências', 'Mínimo de 3 dias. Sem resposta em 12 horas, o pedido é aprovado sozinho.'), nota(eu.cargo === 'admin' ? 'comando' : 'militar', 'O bot também posta no canal das ausências, no Discord.'), ...saida];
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
      return [...titulo('Bate-ponto', chefia() ? 'Os pontos de todos os militares.' : 'Não esqueça de fechar seu ponto ao terminar o patrulhamento.'), ...(pode.militar ? [el('p', 'nota', 'Entre em uma call de patrulhamento antes de iniciar. Se sair da call, o bot fecha o ponto sozinho depois de 5 minutos.')] : []), ...saida];
    },

    /* Só leitura: pedir e aprovar a tag acontece no Discord, pelo bot, que grava em corregedoria/tags */
    async tags() {
      const ls = lista(await Vivo.ler('tags')).sort(maisNovo);
      return [...titulo('Registro de tags', 'Os pedidos de tag feitos no Discord. Aqui é só consulta.'), pesquisa('Pedidos', ls.map((p) => [`${p.nome} ${p.rg} ${p.discord} ${SIT[p.situacao]}`, p]), (p) =>
        linha(apelidoCompleto('RCT', p.nome, p.rg), [`Discord: ${p.discord}`, el('p', 'etq ' + p.situacao, SIT[p.situacao]), miudo(`Pedido em ${diaHora(p.criado)}` + (p.por ? `, respondido por ${p.por}` : ''))]), 'Nenhum pedido ainda. Eles aparecem aqui quando o bot do Discord estiver funcionando.')];
    },

    /* As fichas, sem as imagens. Quem recebe, confere e posta é o bot; aqui ele é mandado por ordens. */
    async fotos() {
      const fs = lista(await Vivo.ler('fotos')).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), de = (...s) => fs.filter((f) => s.includes(f.situacao));
      const item = (f) => {
        const conferir = f.situacao === 'analise' && pode.fotos, l = linha(`${f.nome}, RG ${f.rg}`, [
          `Discord: ${f.discord}` + (f.responsavelNome ? `. Responsável: ${f.responsavelNome}` : ''), f.situacao === 'refazer' && `Pediram outra foto: ${f.recado}`,
          miudo(f.situacao === 'pendente' ? `Link criado em ${diaHora(f.criado)}` : `Enviada em ${diaHora(f.enviado)}` + (f.por ? `, conferida por ${f.por}` : ''))], [
          (f.situacao === 'analise' || f.temFoto) && botao('Ver foto', () => verFoto(f)),
          conferir && botao('Aprovar e postar', (b) => mandarJa(b, 'foto', { uid: f.id, resposta: 'ok' }, 'fotos'), 'verde'),
          conferir && botao('Pedir outra', async (b) => { const r = await janela({ tit: `Pedir outra foto para ${f.nome}`, ok: 'Pedir outra', campos: [{ id: 'recado', nome: 'O que precisa mudar', tipo: 'texto', max: 200 }] }); if (r) await mandarJa(b, 'foto', { uid: f.id, resposta: 'nao', recado: r.recado }, 'fotos'); }, 'danger'),
          ['pendente', 'refazer'].includes(f.situacao) && botao('Copiar link', () => copiar(`${location.origin}/foto.html#${f.codigo}`, 'Link copiado. Passe só para essa pessoa.')),
          pode.comando && botao('Apagar', async (b) => { if (await janela({ tit: `Apagar a ficha de ${f.nome}?`, texto: 'A foto e o link somem do site e não dá para desfazer. A mensagem já postada no Discord continua lá.', ok: 'Apagar', perigo: true })) await mandarJa(b, 'apagarFoto', { uid: f.id }, 'fotos'); }, 'danger')]);
        l.dataset.k = f.id + f.situacao; return l;
      };
      const sec = (t, ls, v) => { const d = junto([el('h2', '', `${t} (${ls.length})`), ...(ls.length ? ls.map(item) : [vazio(v)])]); d.className = 'secao'; return d; }, saida = [];
      if (pode.comando) saida.push(formulario('Pedir a foto de alguém', [campoMembro('quem', 'Pessoa no Discord')], 'Mandar o link', async () => { const r = await mandar('pedirFoto', { uid: lerMembro('quem') }); await abrir('fotos', true); await contarResposta(r); }));
      return [...titulo('Fotos', 'Quem tem a tag aprovada recebe do bot um link para enviar a foto. Depois de conferida, ela sai no canal das fotos, no Discord.'),
        ...(pode.fotos ? [] : [el('p', 'nota', 'Aqui você só consulta. Para conferir, você precisa ser responsável ou do comando no Discord.')]),
        ...(cfg && !Object.values(cfg.config?.fotos || {}).length ? [el('p', 'nota', 'Falta escolher o canal das fotos, em Configurações, "Fotos dos recrutas". Até lá, o bot não pede fotos.')] : []),
        ...saida, sec('Para conferir', de('analise'), 'Nenhuma foto esperando conferência.'), sec('Ainda não enviaram', de('pendente', 'refazer'), 'Ninguém com foto pendente.'),
        pesquisa('Fichas com foto', de('aprovada').map((f) => [`${f.nome} ${f.rg} ${f.discord} ${f.responsavelNome || ''}`, f]), item, 'Nenhuma foto aprovada ainda.')];
    },

    /* O histórico do /upamento. A lista é montada em upamento.html, pelo link do bot; daqui só se desfaz. */
    async promocoes() {
      const ps = lista(await Vivo.ler('promocoes')).sort((a, b) => b.quando - a.quando), vale = (x) => x.sit === 'ok' && !x.desfeito, passo = (x) => `${POSTOS[x.de]} > ${POSTOS[x.para]}`;
      const desfazer = (texto, p, x) => botao(texto, async (b) => {
        if (await janela({ tit: x ? `Desfazer ${p.baixar ? 'o rebaixamento' : 'a promoção'} de ${x.nome}?` : 'Desfazer a lista inteira?', texto: `O bot devolve a patente e o apelido de antes, ${p.baixar ? 'devolve os cargos a mais que saíram' : 'tira os cargos a mais que essa promoção deu'} e avisa no canal.`, ok: 'Desfazer', perigo: true }))
          await mandarJa(b, 'desfazerUpamento', { id: p.id, uid: x?.id || '' }, 'promocoes');
      }, 'danger');
      const item = (p) => {
        const its = lista(p.itens).sort((a, b) => b.para - a.para || a.nome.localeCompare(b.nome, 'pt-BR')), n = its.filter(vale).length, cx = el('section', 'bloco');
        cx.append(linha(`${p.baixar ? 'Rebaixamento' : 'Promoção'} em ${diaHora(p.quando)}, por ${p.por}`, [], [pode.promover && n > 1 && desfazer('Desfazer todas', p)]), ...its.map((x) => linha(x.nome, [passo(x), x.porque && `Motivo: ${x.porque}`,
          x.sit === 'falhou' ? el('p', 'etq recusada', `Não ${p.baixar ? 'rebaixado' : 'promovido'}: ${x.motivo}`) : x.sit === 'fila' ? el('p', 'etq analise', 'Em andamento') : x.desfeito && el('p', 'etq recusada', `Desfeito por ${x.desfeito.por} em ${diaHora(x.desfeito.quando)}`)], [pode.promover && vale(x) && desfazer('Desfazer', p, x)])));
        return cx;
      };
      return [...titulo('Promoções', 'Para promover, use /upamento no Discord; para rebaixar, /rebaixamento. O bot manda um link para montar a lista.'),
        ...(pode.promover ? [] : [el('p', 'nota', 'Aqui você só consulta. Para desfazer, você precisa do cargo que pode promover ou rebaixar no Discord.')]),
        pesquisa('Histórico', ps.map((p) => [`${p.baixar ? 'rebaixamento' : 'promoção'} ${p.por} ${lista(p.itens).map((x) => x.nome).join(' ')}`, p]), item, 'Nenhuma promoção nem rebaixamento ainda.')];
    },

    async horas() {
      const [pontos, servico] = await Promise.all([Vivo.ler('pontos'), Vivo.ler('emServico')]), [tipo, atras] = rank.split(':'), { de, ate } = periodo(tipo, +atras), saida = [];
      const ls = contas.map((c) => ({ c, t: lista(pontos?.[c.id]).filter((p) => p.inicio >= de && p.inicio < ate).reduce((s, p) => s + tempo(p), 0) })).filter((x) => x.t >= 1000).sort((a, b) => b.t - a.t);
      const q = el('div', 'filtros'); q.dataset.junta = 1;
      q.append(...[['semana:0', 'Esta semana'], ['semana:1', 'Semana passada'], ['mes:0', 'Este mês'], ['mes:1', 'Mês passado']].map(([k, t]) => { const b = botao(t, () => { rank = k; apertado = false; atualizar(); }); b.setAttribute('aria-pressed', k === rank); return b; }));
      saida.push(q, junto([el('h2', '', `Ranking de ${diaUTC(de - 3 * HORA)} a ${diaUTC(ate - 3 * HORA - 1)}`), ...(ls.length ? ls.map(({ c, t }, n) => linha(`${n + 1}. ${nomeDe(c)}`, [duracao(t), servico?.[c.id] && el('p', 'etq aprovada', 'Em serviço agora')])) : [vazio('Ninguém tem horas nesse período.')])]));
      if (pode.horas) {
        const f = formulario('Adicionar ou remover horas', [campoMembro('quem', 'Militar no Discord'), { id: 'sinal', nome: 'O que fazer', opcoes: [['mais', 'Adicionar'], ['menos', 'Remover']] }, { id: 'tempo', nome: 'Quanto tempo', max: 20, dica: 'Como 2h, 2h30 ou 45min' }, { id: 'motivo', nome: 'Motivo', max: 100 }], 'Salvar', async () => {
          const r = await mandar('ajuste', { quem: lerMembro('quem'), sinal: valor('sinal'), tempo: valor('tempo'), motivo: valor('motivo') }); await abrir('horas', true); await contarResposta(r);
        });
        const confirmar = (qual, palavra, tit, texto) => async (b) => {
          const r = await janela({ tit, texto, ok: tit.split(' ')[0], perigo: true, campos: [{ id: 'confirma', nome: `Digite ${palavra} para confirmar`, max: 10 }] }); if (!r) return;
          if (r.confirma.toUpperCase() !== palavra) return toast(`Nada mudou: faltou digitar ${palavra}.`);
          await mandarJa(b, qual, { confirma: palavra }, 'horas');
        };
        const z = el('section', 'bloco'), a = el('div', 'acoes');
        a.append(botao('Zerar os pontos de todos', confirmar('zerar', 'ZERAR', 'Zerar os pontos de todos', 'As horas de todos os militares voltam a zero. Dá para desfazer depois.'), 'danger'));
        if (serv.zerado) a.append(botao('Desfazer o último zeramento', confirmar('desfazer', 'DESFAZER', 'Desfazer o último zeramento', `Feito em ${diaHora(serv.zerado.quando)} por ${serv.zerado.por}. Os pontos zerados voltam a contar, junto com os novos.`)));
        z.append(el('h2', '', 'Zerar'), el('p', '', 'Os pontos saem da contagem e ficam guardados. Quem estiver em serviço continua, contando a partir de agora.'), a); saida.push(f, z);
      }
      return [...titulo('Ranking e horas', 'A semana vai de segunda a domingo, e o mês é o do calendário.'), ...saida];
    },

    async reunioes() {
      const f = formulario('Marcar reunião', [{ id: 'r_nome', nome: 'Nome da reunião', max: 100, larg: 'l6' }, { id: 'r_dia', nome: 'Dia', tipo: 'date', min: isoDe(hojeUTC()) }, { id: 'r_hora', nome: 'Horário de Brasília', tipo: 'time' }, { id: 'r_call', nome: 'Call da reunião', opcoes: Object.values(serv.calls || {}).map((c) => [c.id, c.nome]) }, { id: 'r_descricao', nome: 'Descrição', tipo: 'texto', max: 1000, larg: 'l6' }], 'Marcar e avisar no Discord', async () => {
        const r = await mandar('reuniao', { nome: valor('r_nome'), dia: dataBR(valor('r_dia')), hora: valor('r_hora').slice(0, 5), call: valor('r_call'), descricao: valor('r_descricao') }); await abrir('reunioes', true); await contarResposta(r);
      });
      const ls = lista(serv.reunioes).sort((a, b) => a.quando - b.quando);
      return [...titulo('Reuniões', 'O bot posta o aviso com ✅ e ❌. Quinze minutos depois do horário, ele confere a call e manda a lista de faltas no seu privado do Discord.'), f,
        junto([el('h2', '', `Marcadas (${ls.length})`), ...(ls.length ? ls.map((r) => linha(r.nome, [`${diaHora(r.quando)}, em ${r.call}`, miudo(`Marcada por ${r.autor}`)], [botao('Cancelar', async (b) => {
          if (await janela({ tit: `Cancelar a reunião ${r.nome}?`, texto: 'O aviso é apagado do Discord, e a presença não é conferida.', ok: 'Cancelar reunião', perigo: true })) await mandarJa(b, 'cancelarReuniao', { id: r.id }, 'reunioes');
        }, 'danger')])) : [vazio('Nenhuma reunião marcada.')])])];
    },

    async desligamento() {
      const f = formulario('Desligamento de efetivo', [campoMembro('quem', 'Pessoa no Discord', { opcional: true }), { id: 'd_nome', nome: 'QRA', max: 60, larg: 'l3' }, { id: 'd_rg', nome: 'RG', rg: true, larg: 'l3' }, { id: 'd_motivo', nome: 'Motivo', tipo: 'texto', max: 400, larg: 'l6' }], 'Continuar', async () => {
        const uid = valor('quem') && lerMembro('quem'), r = await mandar('desligamento', { nome: valor('d_nome'), rg: valor('d_rg'), motivo: valor('d_motivo'), ...(uid && { uid }) });
        if (!r.confirma) { await abrir('desligamento', true); return void await contarResposta(r); }
        const resposta = await confirmarExpulsao(r), x = await mandar('desligar', { id: r.confirma, resposta });
        if (resposta !== 'nao') await abrir('desligamento', true);
        await contarResposta(x);
      });
      f.querySelector('#c_quem').oninput = (e) => { const m = Object.values(serv.membros || {}).includes(e.target.value) && e.target.value.match(/^\s*\[[^\]]+\]\s*(.+?)\s*\[\s*(\d{1,8})\s*\]/); if (m) { f.querySelector('#c_d_nome').value = m[1]; f.querySelector('#c_d_rg').value = m[2]; } };
      return [...titulo('Desligamento', 'O bot posta a mensagem no canal dos desligamentos e expulsa a pessoa do servidor. Antes, ele mostra quem vai sair e pede a sua confirmação.'), f];
    },

    async config() {
      const saida = [];
      if (eu.cargo === 'admin') {
        const f = formulario('Quem é você no Discord', [campoMembro('quem', 'Sua conta no servidor', { valor: pode.nome && Object.values(serv.membros || {}).find((t) => t.startsWith(pode.nome + ' (')) })], 'Salvar', async () => { const r = await mandar('souEu', { discord: lerMembro('quem') }); await abrir('config', true); await contarResposta(r); });
        f.querySelector('.campos').before(el('p', '', 'O que a conta admin mandar por aqui sai no nome dessa pessoa, com os cargos dela. Para configurar o bot, ela precisa ser administradora do servidor.')); saida.push(f);
      }
      if (cfg) {
        const caixa = el('section', 'bloco'), a = el('div', 'acoes'), sel = el('select');
        sel.setAttribute('aria-label', 'Canal para os botões do bate-ponto'); sel.append(...Object.values(cfg.canais || {}).filter((c) => !c.voz).map((c) => new Option(c.nome, c.id)));
        a.append(botao('Criar o canal bate-ponto', (b) => mandarJa(b, 'make', {})), sel, botao('Pôr os botões neste canal', (b) => mandarJa(b, 'painel', { canal: sel.value })));
        caixa.append(el('h2', '', 'Botões do bate-ponto no Discord'), a); caixa.dataset.k = 'painel'; saida.push(caixa, ...cfg.formularios.map(formConfig));
      } else saida.push(vazio(eu.cargo !== 'admin' ? 'Não foi possível ler as configurações.' : pode.nome ? 'A pessoa escolhida não é administradora do servidor do Discord, então não pode configurar o bot.' : 'As configurações aparecem aqui depois que você disser quem é no Discord.'));
      return [...titulo('Configurações', 'Os mesmos canais e cargos do /configurar. O que mudar aqui vale na hora para o bot.'), ...saida];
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

  /* A última conferência antes de expulsar: 'sim', 'so' ou 'nao' */
  function confirmarExpulsao({ texto, expulsa }) {
    const f = $('dlgForm'), d = $('dlg'), a = el('div', 'acoes'); let r = 'nao'; d.className = '';
    const b = (t, v, cls) => botao(t, () => { r = v; d.close(); }, cls);
    a.append(b('Cancelar', 'nao'), b('Só postar', 'so')); if (expulsa) a.append(b('Postar e expulsar', 'sim', 'red danger'));
    f.onsubmit = (e) => e.preventDefault(); f.replaceChildren(el('h3', '', expulsa ? 'Confira quem vai ser expulso' : 'Não dá para expulsar'), el('p', '', texto), a);
    return new Promise((res) => { d.onclose = () => res(r); d.showModal(); });
  }
  /* Um formulário do /configurar. A lista de campos vem do bot. */
  function formConfig({ parte, titulo: tit, campos }) {
    const d = el('details', 'config'), corpo = el('div'); d.dataset.k = parte; d.append(el('summary', '', tit), corpo);
    d.preencher = () => {
      if (corpo.childNodes.length || !cfg) return;
      const f = el('form'), e = el('p', 'error'), ok = el('button', 'btn red', 'Salvar'), ler = {}; e.setAttribute('role', 'alert');
      for (const c of Object.values(campos)) {
        const g = el('fieldset'), salvo = Object.values(cfg.config?.[c.id] || {}), sug = Object.values(cfg.sugestoes?.[c.id] || {}), ja = salvo.length ? salvo : sug, ops = c.tipo === 'cargo' ? Object.values(cfg.cargos || {}) : Object.values(cfg.canais || {}).filter((x) => x.voz === (c.tipo === 'voz'));
        g.append(el('legend', '', c.nome), el('p', '', c.dica)); if (sug.length && !salvo.length) g.append(el('p', 'sugestao', 'Sugestão pelo nome do cargo. Confira e salve para valer.'));
        if (c.max === 1) { const s = el('select'); s.setAttribute('aria-label', c.nome); s.append(new Option('Não escolhido', ''), ...ops.map((o) => new Option(o.nome, o.id))); s.value = ops.some((o) => o.id === ja[0]) ? ja[0] : ''; ler[c.id] = () => s.value; g.append(s); }
        else {
          const cx = el('div', 'marcas'), is = ops.map((o) => { const l = el('label', 'marca'), i = el('input'); i.type = 'checkbox'; i.value = o.id; i.checked = ja.includes(o.id); l.append(i, o.nome); cx.append(l); return i; });
          ler[c.id] = () => is.filter((i) => i.checked).map((i) => i.value).join(','); g.append(cx);
        }
        f.append(g);
      }
      f.append(e, ok); corpo.append(f);
      f.onsubmit = async (ev) => {
        ev.preventDefault(); if (ok.disabled) return; ok.disabled = true; e.textContent = '';
        try { const r = await mandar('configurar', { parte, ...Object.fromEntries(Object.entries(ler).map(([k, v]) => [k, v()])) }); await saberBot(); desenharAbas(); await contarResposta(r); } catch (x) { console.error(x); if (x.message === 'sessao') return sair(); e.textContent = x.aviso || mensagem(x); }
        ok.disabled = false;
      };
    };
    d.ontoggle = () => { if (d.open) d.preencher(); };
    return d;
  }
  /* A semana (de segunda a domingo) ou o mês, à meia-noite de Brasília. Igual a bot/regras.mjs. */
  function periodo(tipo, atras) {
    const hoje = hojeUTC(), d = new Date(hoje), mes = (n) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1), seg = hoje - ((d.getUTCDay() + 6) % 7) * DIA;
    const [de, ate] = tipo === 'mes' ? [mes(-atras), mes(1 - atras)] : [seg - 7 * atras * DIA, seg + 7 * (1 - atras) * DIA];
    return { de: de + 3 * HORA, ate: ate + 3 * HORA };
  }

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
    const b = (t, on, cls, aviso, corpo) => {
      const soSite = () => pedir('PATCH', '', corpo()), x = botao(t, (bt) => fazer(bt, async () => { if (pode.militar) return (await mandar('ponto', { qual: t.toLowerCase() }, soSite))?.texto; await soSite(); }, aviso), cls); x.disabled = !on; return x; };
    a.append(
      b('Iniciar', !p, 'verde', 'Ponto iniciado.', () => { const id = novoId(); return { [`pontos/${M}/${id}`]: { inicio: AGORA, origem: 'site' }, [`emServico/${M}`]: id, [`ultimo/${M}`]: AGORA }; }),
      b('Pausar', p && !para, '', 'Ponto pausado.', () => ({ [`pontos/${M}/${p.id}/pausas/p${lista(p.pausas).length}`]: { de: AGORA } })),
      b('Retornar', para, '', 'Ponto retomado.', () => { const x = lista(p.pausas).find((q) => !q.ate); return { [`pontos/${M}/${p.id}/pausas/${x.id}`]: { de: x.de, ate: AGORA } }; }),
      b('Terminar', p, 'danger', 'Ponto fechado.', () => ({ [`pontos/${M}/${p.id}/fim`]: AGORA, [`emServico/${M}`]: null, [`ultimo/${M}`]: AGORA })));
    cx.append(e, a); return cx;
  }

  /* ---------- navegação ---------- */
  const ABAS = { painel: 'Painel', blacklist: 'Blacklist', advertencias: 'Advertências', ausencias: 'Ausências', ponto: 'Bate-ponto', horas: 'Ranking e horas', reunioes: 'Reuniões', desligamento: 'Desligamento', fotos: 'Fotos', promocoes: 'Promoções', tags: 'Registro de tags', contas: 'Contas', config: 'Configurações' };
  const MANDA = { fotos: () => chefia() || pode.fotos, promocoes: () => chefia() || pode.promover, reunioes: () => pode.marcar, desligamento: () => pode.comando, config: () => pode.admin || eu.cargo === 'admin', contas: () => eu.cargo === 'admin' };   // as que dependem do cargo no Discord ou de ser o admin
  const minhasAbas = () => (chefia() ? Object.keys(ABAS) : ['ponto', 'ausencias', 'advertencias', 'reunioes', 'fotos', 'promocoes']).filter((a) => !MANDA[a] || MANDA[a]());
  function desenharAbas() {
    if ([...$('abas').children].map((b) => b.dataset.area).join() === minhasAbas().join()) return;
    $('abas').replaceChildren(...minhasAbas().map((a) => { const b = el('button', '', ABAS[a]); b.type = 'button'; b.dataset.area = a; if (a === area) b.setAttribute('aria-current', 'page'); b.onclick = () => abrir(a); return b; }));
    if (chefia()) contar();
  }
  const FONTES = { painel: ['emServico'], blacklist: ['blacklist'], advertencias: ['advertencias'], ponto: ['pontos'], horas: ['pontos', 'emServico'], tags: ['tags'], fotos: ['fotos'], promocoes: ['promocoes'] };
  const fontes = (a) => (chefia() ? ['contas', 'ausencias', ...(FONTES[a] || [])] : a === 'reunioes' ? [] : ['fotos', 'promocoes'].includes(a) ? [a] : [`${{ ponto: 'pontos' }[a] || a}/${eu.id}`]);
  async function montar() {
    if (chefia()) { contas = lista(await Vivo.ler('contas')); await Vivo.ler('ausencias'); contar(); }
    return PAGINAS[area]();
  }
  async function abrir(qual, parado) {   // parado: a mesma página de novo, com o formulário limpo
    const v = ++vez, pg = $('pagina'), topo = parado ? pg.scrollTop : 0; area = qual; clearInterval(tick);
    for (const b of $('abas').children) { if (b.dataset.area === qual) { b.setAttribute('aria-current', 'page'); if (!parado) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else b.removeAttribute('aria-current'); }
    if (!parado) { pg.replaceChildren(el('p', 'sub', 'Carregando...')); history.replaceState(null, '', '#' + qual); }
    try {
      Vivo.usar(fontes(qual)); await Promise.all([saberBot(), parado && Vivo.mudou()]); if (v !== vez) return; desenharAbas();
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
    await saberBot().catch((e) => console.error(e)); desenharAbas();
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
