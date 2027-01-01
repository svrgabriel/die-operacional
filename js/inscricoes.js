/* Inscrições, parte do admin no Operacional: monta o formulário, guarda modelos, abre e fecha com prazo e avalia o que chegou.
   No banco: die/inscricao { fecha, form } (o candidato só lê o formulário enquanto fecha está no futuro), die/inscricoesModelos
   e die/inscricoes/<protocolo>. A página do candidato é inscricao.html (js/inscricao.js). */
const Inscricoes = (() => {
  const TIPOS = { curta: 'Resposta curta', longa: 'Resposta longa', uma: 'Escolher uma opção', varias: 'Escolher várias opções', bloco: 'Título de bloco' };
  const SITUACOES = { analise: 'Em análise', aprovada: 'Aprovada', reprovada: 'Reprovada' };
  const MAX = 60;
  const BR = { timeZone: 'America/Sao_Paulo' };   // o prazo é sempre no horário de Brasília, qualquer que seja o do computador
  const quando = (ms) => `${new Date(ms).toLocaleDateString('pt-BR', BR)} às ${new Date(ms).toLocaleTimeString('pt-BR', { ...BR, hour: '2-digit', minute: '2-digit' })}`;
  const formatar = (n) => n.replace(/(\d{4})(?=\d)/g, '$1-');
  const botao = (t, fn, cls = '') => { const b = el('button', 'btn ' + cls, t); b.type = 'button'; b.onclick = fn; return b; };
  const temOpcoes = (p) => p.tipo === 'uma' || p.tipo === 'varias';
  const opcoesDe = (p) => [...new Set(p.opcoes.split('\n').map((o) => o.trim()).filter(Boolean))];
  const nova = () => ({ texto: '', tipo: 'curta', obrigatoria: true, opcoes: '' });

  let fecha = 0, perguntas = [], salvo = null, modelos = {}, recebidas = [], aba = 'form', filtro = '';   // salvo: null enquanto não carregou

  /* ---------- formulário ---------- */
  /* Em edição, as opções são um texto com uma por linha; no banco, uma lista */
  const montado = () => ({ titulo: $('inscTitulo').value.trim(), texto: $('inscTexto').value.trim(),
    perguntas: perguntas.map((p) => ({ texto: p.texto.trim(), tipo: p.tipo, obrigatoria: p.obrigatoria && p.tipo !== 'bloco', ...(temOpcoes(p) && { opcoes: opcoesDe(p) }) })) });
  const texto = () => JSON.stringify(montado());
  const mudou = () => salvo !== null && texto() !== salvo;
  function colocar(f) {
    $('inscTitulo').value = f?.titulo || 'Inscrição para a DIE'; $('inscTexto').value = f?.texto || '';
    perguntas = f ? Object.values(f.perguntas).map((p) => ({ ...p, opcoes: Object.values(p.opcoes || {}).join('\n') })) : [nova()];
    pintarPerguntas();
  }
  const erro = (t) => { $('inscErro').textContent = t; };
  function pintarPerguntas() {
    $('inscPerguntas').replaceChildren(...perguntas.map(cartao));
    $('inscMais').disabled = perguntas.length >= MAX;
  }
  /* "Pergunta 3" ou "Título de bloco": os blocos não entram na contagem */
  const rotulo = (ps, n) => (ps[n].tipo === 'bloco' ? 'Título de bloco' : `Pergunta ${ps.slice(0, n + 1).filter((p) => p.tipo !== 'bloco').length}`);
  function cartao(p, n) {
    const c = el('fieldset', 'insc-perg'), id = 'inscP' + n;
    const campo = (rotulo, i, sufixo) => { const d = el('div'), l = el('label', '', rotulo); i.id = l.htmlFor = id + sufixo; d.append(l, i); return d; };
    const t = el('textarea', 'insc-texto'); t.rows = 1; t.value = p.texto; t.maxLength = 1000; t.oninput = () => { p.texto = t.value; };
    const s = el('select'); for (const [k, v] of Object.entries(TIPOS)) s.append(new Option(v, k, false, k === p.tipo));
    const o = el('textarea'); o.rows = 4; o.value = p.opcoes; o.maxLength = 2000; o.oninput = () => { p.opcoes = o.value; };
    const co = campo('Opções, uma por linha', o, 'Opcoes'); co.hidden = !temOpcoes(p);
    s.onchange = () => { p.tipo = s.value; pintarPerguntas(); $(id + 'Tipo').focus(); };
    const linha = el('div', 'insc-linha'); linha.append(campo(p.tipo === 'bloco' ? 'Título' : 'Pergunta', t, 'Texto'), campo('Tipo de resposta', s, 'Tipo'));
    const ob = el('label', 'marca'), x = el('input'); x.type = 'checkbox'; x.checked = p.obrigatoria; x.onchange = () => { p.obrigatoria = x.checked; }; ob.append(x, 'Obrigatória'); ob.hidden = p.tipo === 'bloco';
    const mover = (d, seta, nome) => { const b = botao(seta, () => { perguntas.splice(n, 1); perguntas.splice(n + d, 0, p); pintarPerguntas(); const q = $('inscPerguntas').children[n + d].querySelectorAll('.conta-acoes button')[d < 0 ? 0 : 1]; (q.disabled ? $(`inscP${n + d}Texto`) : q).focus(); }); b.setAttribute('aria-label', nome); b.title = nome; b.disabled = n + d < 0 || n + d >= perguntas.length; return b; };
    const pe = el('div', 'insc-pe'), ac = el('div', 'conta-acoes');
    ac.append(mover(-1, '↑', 'Mover para cima'), mover(1, '↓', 'Mover para baixo'), botao('Remover', async () => {
      if ((p.texto.trim() || p.opcoes.trim()) && !await ask({ title: p.tipo === 'bloco' ? 'Remover este título?' : 'Remover esta pergunta?', text: p.texto.trim(), ok: 'Remover', danger: true })) return;
      perguntas.splice(n, 1); pintarPerguntas(); $('inscMais').focus();
    }, 'danger'));
    pe.append(ob, ac); c.append(el('legend', '', rotulo(perguntas, n)), linha, co, pe);
    return c;
  }
  /* O que falta no formulário, como [texto, id do campo], ou null se está pronto */
  function problema(f) {
    if (!f.titulo) return ['Escreva um título para o formulário.', 'inscTitulo'];
    if (!f.perguntas.some((p) => p.tipo !== 'bloco')) return ['Adicione pelo menos uma pergunta.', 'inscMais'];
    if (f.perguntas.length > MAX) return [`O formulário aceita até ${MAX} itens, contando os títulos de bloco.`, 'inscMais'];
    for (const [n, p] of f.perguntas.entries()) {
      const qual = rotulo(f.perguntas, n), id = `inscP${n}`;
      if (!p.texto) return [`${qual}: falta o texto.`, id + 'Texto'];
      if (p.texto.length > 1000) return [`${qual}: o texto passa de 1000 caracteres.`, id + 'Texto'];
      if (f.perguntas.findIndex((q) => q.texto === p.texto) !== n) return [`${qual}: o texto repete outro item.`, id + 'Texto'];
      if (p.opcoes && p.opcoes.length < 2) return [`${qual}: escreva pelo menos duas opções, uma em cada linha.`, id + 'Opcoes'];
      if (p.opcoes?.length > 30) return [`${qual}: tem mais de 30 opções.`, id + 'Opcoes'];
    }
    return null;
  }
  /* Devolve o formulário pronto para o banco, ou null depois de mostrar o que falta */
  function conferido() {
    const f = montado(), ruim = problema(f);
    erro(ruim ? ruim[0] : '');
    if (ruim) $(ruim[1]).focus();
    return ruim ? null : f;
  }
  async function gravar(b, dados, aviso, mostrarErro = erro) {
    b.disabled = true;
    try { await Equipe.pedir('PATCH', 'die/inscricao', dados, '&print=silent'); if (dados.form) salvo = JSON.stringify(dados.form); toast(aviso); return true; }
    catch (e) { console.error(e); mostrarErro(falhaBanco(e)); return false; }
    finally { b.disabled = false; }
  }

  /* ---------- modelos ---------- */
  function pintarModelos() {
    const ms = Object.entries(modelos).sort(([, a], [, b]) => a.nome.localeCompare(b.nome, 'pt-BR'));
    $('inscModelo').replaceChildren(...(ms.length ? ms.map(([id, m]) => new Option(m.nome, id)) : [new Option('Nenhum modelo salvo', '')]));
    for (const b of ['inscModelo', 'inscUsar', 'inscApagar']) $(b).disabled = !ms.length;
  }
  const temAlgo = () => !!$('inscTexto').value.trim() || perguntas.some((p) => p.texto.trim() || p.opcoes.trim());
  async function usar() {
    const m = modelos[$('inscModelo').value];
    if (!m || (temAlgo() && texto() !== JSON.stringify(limpo(m.form)) && !await ask({ title: `Usar o modelo ${m.nome}?`, text: 'Ele entra no lugar das perguntas que estão na tela. Nada muda para o candidato até você salvar.', ok: 'Usar modelo' }))) return;
    erro(''); colocar(m.form); toast(`Modelo ${m.nome} carregado. Salve para valer.`);
  }
  /* Modelo a partir de um texto: cada linha é uma pergunta de resposta longa, e as que começam com "Bloco" são títulos.
     Não passa pelo formulário da tela, que pode ser o que está aberto para os candidatos. */
  async function modeloDeTexto() {
    const t = el('textarea', 'insc-colar'); t.rows = 10; t.id = 'inscColar'; t.placeholder = 'Bloco 1 - Identificação\nQual é o seu QRA?\nPor que quer entrar para a DIE?';
    const l = el('label', '', 'Perguntas'), corpo = el('div'); l.htmlFor = t.id; corpo.append(l, t);
    let aviso = 'Uma pergunta por linha. Linhas que começam com "Bloco" viram títulos. Depois de usar o modelo, você pode mudar tudo.', nome = '';
    for (;;) {
      const resposta = ask({ title: 'Criar modelo colando perguntas', text: aviso, corpo, fields: [{ id: 'nome', label: 'Nome do modelo', max: 60 }], ok: 'Criar modelo' });
      $('f_nome').value = nome; t.focus();
      const r = await resposta;
      if (!r) return;
      nome = r.nome;
      const f = { titulo: 'Inscrição para a DIE', texto: '', perguntas: t.value.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => { const bloco = /^bloco\b/i.test(x); return { texto: x, tipo: bloco ? 'bloco' : 'longa', obrigatoria: !bloco }; }) };
      const ruim = problema(f);
      if (ruim) { aviso = ruim[0]; continue; }
      if (!nome) { aviso = 'Escreva um nome para o modelo.'; continue; }
      const id = idDoNome(nome);
      if (modelos[id] && !await ask({ title: `Trocar o modelo ${modelos[id].nome}?`, text: 'Já existe um modelo com esse nome. Ele é trocado pelo novo.', ok: 'Trocar' })) { aviso = 'Escolha outro nome para o modelo.'; continue; }
      if (!await gravarModelo(id, { nome, form: f })) return;
      const n = f.perguntas.filter((p) => p.tipo !== 'bloco').length;
      return toast(`Modelo ${nome} criado, com ${n} ${n === 1 ? 'pergunta' : 'perguntas'}.`);
    }
  }
  const idDoNome = (nome) => Object.keys(modelos).find((k) => modelos[k].nome.toLowerCase() === nome.toLowerCase()) || hex(crypto.getRandomValues(new Uint8Array(8)));
  async function gravarModelo(id, m) {
    try { await Equipe.pedir('PUT', 'die/inscricoesModelos/' + id, m, '&print=silent'); modelos[id] = m; pintarModelos(); $('inscModelo').value = id; return true; }
    catch (e) { console.error(e); erro(falhaBanco(e)); return false; }
  }
  async function guardarModelo() {
    const f = conferido(); if (!f) return;
    const r = await ask({ title: 'Salvar como modelo', text: 'Com o nome de um modelo que já existe, ele é trocado por este.', fields: [{ id: 'nome', label: 'Nome do modelo', max: 60 }], ok: 'Salvar modelo' });
    if (!r?.nome) return;
    if (await gravarModelo(idDoNome(r.nome), { nome: r.nome, form: f })) toast(`Modelo ${r.nome} salvo.`);
  }
  async function apagarModelo() {
    const id = $('inscModelo').value, m = modelos[id];
    if (!m || !await ask({ title: `Excluir o modelo ${m.nome}?`, text: 'O formulário que está na tela não muda.', ok: 'Excluir', danger: true })) return;
    try { await Equipe.pedir('DELETE', 'die/inscricoesModelos/' + id, undefined, '&print=silent'); delete modelos[id]; pintarModelos(); toast('Modelo excluído.'); }
    catch (e) { console.error(e); erro(falhaBanco(e)); }
  }

  /* ---------- abrir e fechar ---------- */
  let virada = null;
  function pintarPrazo() {
    clearTimeout(virada);
    const falta = fecha - Date.now(), aberta = falta > 0;
    if (aberta) virada = setTimeout(pintarPrazo, Math.min(falta + 500, 3600000));
    $('inscEstado').textContent = aberta ? `Aberta até ${quando(fecha)}` : fecha ? `Fechada desde ${quando(fecha)}` : 'Fechada';
    $('inscEstado').classList.toggle('aberta', aberta);
    $('inscAbrir').textContent = aberta ? 'Mudar o prazo' : 'Abrir inscrição'; $('inscFechar').hidden = !aberta;
    $('inscSalvar').textContent = aberta ? 'Salvar e atualizar a página' : 'Salvar formulário';
  }
  const erroPrazo = (t) => { $('inscPrazoErro').textContent = t; };
  async function abrirInscricao(e) {
    e.preventDefault(); erroPrazo('');
    const d = $('inscData').value, h = $('inscHora').value, ms = +new Date(`${d}T${h}:00-03:00`);
    if (!d || !h || !Number.isFinite(ms)) return erroPrazo('Escolha a data e o horário do encerramento.');
    if (ms <= Date.now()) return erroPrazo('Esse prazo já passou. Escolha um horário futuro.');
    const f = conferido();
    if (!f) return erroPrazo('O formulário ainda não está pronto. Veja abaixo o que falta.');
    if (fecha > Date.now() && mudou() && !await ask({ title: 'Mudar o prazo?', text: 'As mudanças que você fez nas perguntas também vão para a página do candidato.', ok: 'Mudar' })) return;
    if (await gravar($('inscAbrir'), { fecha: ms, form: f }, fecha > Date.now() ? 'Prazo mudado.' : 'Inscrição aberta.', erroPrazo)) { fecha = ms; pintarPrazo(); }
  }
  async function fechar() {
    if (!await ask({ title: 'Fechar a inscrição agora?', text: 'Ninguém mais consegue enviar. As inscrições recebidas continuam aqui, e você pode abrir de novo quando quiser.', ok: 'Fechar', danger: true })) return;
    if (await gravar($('inscFechar'), { fecha: { '.sv': 'timestamp' } }, 'Inscrição fechada.', erroPrazo)) { fecha = Date.now(); pintarPrazo(); }
  }

  /* ---------- recebidas ---------- */
  const simples = Registrados.simples;
  function pintarRecebidas() {
    for (const b of document.querySelectorAll('[data-insc-aba]')) b.setAttribute('aria-pressed', b.dataset.inscAba === aba);
    $('inscForm').hidden = aba !== 'form'; $('inscRecebidas').hidden = aba !== 'recebidas';
    document.querySelector('[data-insc-aba=recebidas]').dataset.n = recebidas.length || '';
    for (const b of document.querySelectorAll('[data-insc-filtro]')) { const f = b.dataset.inscFiltro; b.setAttribute('aria-pressed', f === filtro); b.dataset.n = recebidas.filter((r) => !f || r.situacao === f).length; }
    const q = simples($('inscBusca').value).trim(), num = /^[\d\s-]+$/.test(q) ? q.replace(/\D/g, '') : '';
    const rs = recebidas.filter((r) => (!filtro || r.situacao === filtro) && (!q || (num && r.id.includes(num)) || q.split(/\s+/).every((p) => r.busca.includes(p))));
    $('inscTxt').textContent = !recebidas.length ? 'Nenhuma inscrição recebida ainda.' : !rs.length ? 'Nada encontrado com essa pesquisa e esse filtro.' : '';
    const abertos = new Set([...$('inscLista').children].filter((d) => d.open).map((d) => d.dataset.id));
    $('inscLista').replaceChildren(...rs.map((r) => linha(r, abertos.has(r.id))));
  }
  function linha(r, aberto) {
    const d = el('details', 'registro insc-rec'), s = el('summary'), dl = el('dl'); d.dataset.id = r.id; d.open = aberto;
    s.append(el('strong', 'insc-nome', r.respostas.find((x) => x.r)?.r || 'Sem respostas'), el('span', '', 'Protocolo ' + formatar(r.id)), el('span', 'insc-' + r.situacao, SITUACOES[r.situacao]), el('span', '', quando(r.enviado)));
    for (const x of r.respostas) dl.append(el('dt', '', x.p), el('dd', x.r ? '' : 'nada', x.r || 'Não respondeu'));
    const ac = el('div', 'reg-acoes');
    for (const [k, t, cls] of [['aprovada', 'Aprovar', 'red'], ['reprovada', 'Reprovar', ''], ['analise', 'Voltar para análise', '']]) if (k !== r.situacao) ac.append(botao(t, (e) => avaliar(e.target, r, k), cls));
    ac.append(botao('Excluir inscrição', async (e) => {
      if (!await ask({ title: `Excluir a inscrição ${formatar(r.id)}?`, text: 'As respostas são apagadas e o protocolo deixa de funcionar na consulta.', ok: 'Excluir', danger: true })) return;
      e.target.disabled = true;
      try { await Equipe.pedir('DELETE', 'die/inscricoes/' + r.id, undefined, '&print=silent'); recebidas = recebidas.filter((x) => x !== r); pintarRecebidas(); toast('Inscrição excluída.'); }
      catch (x) { console.error(x); e.target.disabled = false; toast(falhaBanco(x)); }
    }, 'danger'));
    d.append(s, dl, ac);
    return d;
  }
  async function avaliar(b, r, situacao) {
    b.disabled = true;
    try { await Equipe.pedir('PUT', `die/inscricoes/${r.id}/situacao`, situacao, '&print=silent'); r.situacao = situacao; toast(`${formatar(r.id)}: ${SITUACOES[situacao].toLowerCase()}. O candidato já vê isso na consulta.`); pintarRecebidas(); }
    catch (e) { console.error(e); b.disabled = false; toast(falhaBanco(e)); }
  }

  /* ---------- entrada ---------- */
  /* O banco não guarda listas nem textos vazios do mesmo jeito: refaz o formulário na forma usada para comparar */
  const limpo = (f) => ({ titulo: f.titulo, texto: f.texto || '', perguntas: Object.values(f.perguntas).map((p) => ({ texto: p.texto, tipo: p.tipo, obrigatoria: p.obrigatoria, ...(temOpcoes(p) && { opcoes: Object.values(p.opcoes || {}) }) })) });
  async function abrir() {
    const guardar = mudou();   // não apaga o que está sendo escrito
    if (!guardar) { salvo = null; $('inscCorpo').hidden = true; }
    $('inscCarga').textContent = guardar ? '' : 'Carregando...';
    try {
      const [i, m, r] = await Promise.all(['inscricao', 'inscricoesModelos', 'inscricoes'].map((x) => Equipe.pedir('GET', 'die/' + x)));
      fecha = i?.fecha || 0; modelos = m || {};
      recebidas = Object.entries(r || {}).map(([id, x]) => ({ id, ...x, respostas: Object.values(x.respostas || {}) })).sort((a, b) => b.enviado - a.enviado);
      for (const x of recebidas) x.busca = simples([formatar(x.id), ...x.respostas.map((y) => y.r)].join(' '));
      if (!guardar) { colocar(i?.form); salvo = texto(); }
      $('inscCarga').textContent = ''; $('inscCorpo').hidden = false;
      if (fecha > Date.now() && !$('inscData').value) {
        const d = new Date(fecha - 3 * 3600000).toISOString(); $('inscData').value = d.slice(0, 10); $('inscHora').value = d.slice(11, 16);
      }
      pintarModelos(); pintarPrazo(); pintarRecebidas();
    } catch (e) { console.error(e); $('inscCarga').textContent = falhaBanco(e); }
  }
  function iniciar() {
    $('inscPrazo').onsubmit = abrirInscricao; $('inscFechar').onclick = fechar;
    $('inscMais').onclick = () => { perguntas.push(nova()); pintarPerguntas(); $(`inscP${perguntas.length - 1}Texto`).focus(); };
    $('inscSalvar').onclick = () => { const f = conferido(); if (f) gravar($('inscSalvar'), { form: f }, fecha > Date.now() ? 'Formulário salvo. A página do candidato já mostra a versão nova.' : 'Formulário salvo.'); };
    $('inscZero').onclick = async () => { if (temAlgo() && !await ask({ title: 'Começar do zero?', text: 'As perguntas que estão na tela saem. Nada muda para o candidato até você salvar.', ok: 'Começar do zero', danger: true })) return; erro(''); colocar(null); $('inscTitulo').focus(); };
    $('inscUsar').onclick = usar; $('inscGuardar').onclick = guardarModelo; $('inscApagar').onclick = apagarModelo; $('inscDeTexto').onclick = modeloDeTexto;
    for (const b of document.querySelectorAll('[data-insc-aba]')) b.onclick = () => { aba = b.dataset.inscAba; pintarRecebidas(); };
    for (const b of document.querySelectorAll('[data-insc-filtro]')) b.onclick = () => { filtro = b.dataset.inscFiltro; pintarRecebidas(); };
    $('inscBusca').oninput = pintarRecebidas; $('inscAtualizar').onclick = abrir;
    addEventListener('beforeunload', (e) => { if (Auth.current() && mudou()) e.preventDefault(); });
  }
  return { abrir, iniciar, mudou };
})();
