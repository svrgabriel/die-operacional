/* A lista de promoção, aberta pelo link do /upamento: upamento.html#<código>. Sem conta: quem tem o link promove em nome de quem usou o comando.
   O bot monta os dados, confere tudo de novo e faz a promoção (bot/upamento.mjs). */
(() => {
  const codigo = location.hash.slice(1), onde = 'upamento/' + codigo, envio = 'upamentoEnvio/' + codigo, LETRAS = 32;
  let dados, enviando = false; const escolhidos = new Map();   // id -> apelido novo
  addEventListener('hashchange', () => location.reload());
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const limpa = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const P = (n) => dados.patentes[n], passo = (m) => `${P(m.de).nome} > ${P(m.para).nome}`;
  const botao = (t, fn, cls = '') => { const b = el('button', 'btn ' + cls, t); b.type = 'button'; b.onclick = fn; return b; };
  function avisar(tit, ...nos) { $('tela').hidden = true; $('aviso').hidden = false; $('aviso').replaceChildren(el('h1', '', tit), ...nos.map((n) => (n instanceof Node ? n : el('p', '', n)))); }
  const pessoa = (nome, nos, acao) => { const l = el('div', 'pessoa'), d = el('div'); d.append(el('strong', '', nome), ...nos.filter(Boolean)); l.append(d); if (acao) l.append(acao); return l; };

  function problema(m, apelido) {
    if (m.dono) return '';
    const a = apelido.match(/^\[([^\]]{1,30})\] (.{1,40}?) \[(\d{1,8})\]$/), sigla = P(m.para).sigla, rg = m.nome.match(/\[\s*(\d{1,8})\s*\]\s*$/)?.[1];
    if (!a || a[1] !== sigla || (m.apelido && a[3] !== rg)) return `O apelido precisa ficar assim: [${sigla}] Nome [${m.apelido ? rg : 'RG'}]`;
    if (apelido.length > LETRAS) return `Tem ${apelido.length} letras, e o Discord só aceita ${LETRAS}. Abrevie o nome.`;
    return '';
  }
  function mostrarMembros() {
    const q = limpa($('busca').value.trim()), f = $('filtro').value;
    const ms = Object.entries(dados.membros || {}).filter(([id, m]) => !escolhidos.has(id) && (f === '' ? q || !m.erro : f === 'x' ? m.erro : m.de === +f) && limpa(`${m.nome} ${m.usuario}`).includes(q))
      .sort(([, a], [, b]) => !!a.erro - !!b.erro || (b.de ?? -1) - (a.de ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR'));
    $('membros').replaceChildren(...(ms.length ? ms.map(([id, m]) => pessoa(m.nome, [el('p', '', m.usuario), m.erro ? el('p', 'nao', m.erro) : el('p', '', passo(m))],
      m.erro ? null : botao('Adicionar', () => { if (escolhidos.size >= dados.maximo) return void ($('erro').textContent = `Cada lista leva até ${dados.maximo} pessoas. Promova estas e use /upamento de novo.`); escolhidos.set(id, m.apelido || ''); tudo(); }))) : [el('p', 'vazio', 'Nenhum membro encontrado.')]));
  }
  const conferirBotao = () => { const ruins = [...escolhidos].filter(([id, a]) => problema(dados.membros[id], a)).length; $('conferir').disabled = !escolhidos.size || !!ruins; $('conta').textContent = `Lista de promoção (${escolhidos.size})`; };
  function mostrarLista() {
    $('lista').replaceChildren(...(escolhidos.size ? [...escolhidos].map(([id, apelido]) => {
      const m = dados.membros[id], nos = [el('p', 'passo', passo(m)), m.extra && el('p', '', `Recebe também: ${m.extra}`)];
      if (m.dono) nos.push(el('p', '', 'É o dono do servidor: o Discord não deixa o bot mudar o apelido, só a própria pessoa.'));
      else {
        const l = el('label', '', 'Apelido novo'), i = el('input'), e = el('p', 'error', problema(m, apelido)); l.htmlFor = i.id = 'a_' + id; i.value = apelido; i.autocomplete = 'off'; i.spellcheck = false; i.placeholder = `[${P(m.para).sigla}] Nome [RG]`;
        i.oninput = () => { const v = i.value.trim().replace(/\s+/g, ' '); escolhidos.set(id, v); e.textContent = problema(m, v); conferirBotao(); };
        nos.push(l, i, e);
      }
      return pessoa(m.nome, nos, botao('Tirar', () => { escolhidos.delete(id); tudo(); }));
    }) : [el('p', 'vazio', 'Adicione os membros que vão ser promovidos.')]));
  }
  function tudo() { $('erro').textContent = ''; mostrarMembros(); mostrarLista(); conferirBotao(); }

  $('busca').oninput = $('filtro').onchange = mostrarMembros;
  $('conferir').onclick = () => {
    const d = $('dlg'), f = $('dlgForm'), a = el('div', 'acoes'), ls = el('div', 'final'), n = escolhidos.size;
    ls.append(...[...escolhidos].map(([id, apelido]) => { const m = dados.membros[id]; return pessoa(m.nome, [el('p', 'passo', passo(m)), apelido && el('p', '', `Apelido novo: ${apelido}`), m.extra && el('p', '', `Recebe também: ${m.extra}`)]); }));
    a.append(botao('Voltar', () => d.close()), el('button', 'btn red', n === 1 ? 'Promover 1 pessoa' : `Promover ${n} pessoas`));
    f.replaceChildren(el('h3', '', 'Confira antes de promover'), el('p', '', 'Vale na hora, e o bot posta o boletim no Discord.'), ls, a); f.onsubmit = () => { enviar(); }; d.showModal();
  };
  async function enviar() {
    if (enviando) return; enviando = true; $('conferir').disabled = true; $('conferir').textContent = 'Enviando...'; $('erro').textContent = '';
    try {
      await pedir('PUT', envio, { criado: AGORA, lista: Object.fromEntries(escolhidos) }, true);
      if (await acompanhar()) return;
      $('erro').textContent = 'O bot não respondeu, e ninguém foi promovido. Ele pode estar reiniciando: tente de novo em um minuto.';
    } catch (x) { $('erro').textContent = x.message === 'negado' ? 'Este link venceu ou já foi usado. Use /upamento de novo no Discord.' : mensagem(x); }
    enviando = false; $('conferir').textContent = 'Conferir e promover'; conferirBotao();
  }
  /* true: terminou. false: o bot não pegou a lista em 12 segundos, e ela foi retirada. */
  async function acompanhar(pego) {
    for (const t0 = Date.now(); ;) {
      const s = await pedir('GET', onde + '/situacao', undefined, true).catch(() => null);
      if (s === 'feito') { mostrarFim(await pedir('GET', onde, undefined, true)); return true; }
      if (s === 'fazendo') { if (!pego) avisar('Promovendo...', 'O bot está trocando as patentes. Com muita gente, leva cerca de um minuto.'); pego = true; }
      if (pego && Date.now() - t0 > 180000) { avisar('Está demorando mais que o normal', 'O bot pode ter reiniciado no meio. Ele termina a lista sozinho em até 15 minutos. Depois, confira em Promoções, no Sistema, ou no canal do Discord.'); return true; }
      if (!pego && Date.now() - t0 > 12000) try { await pedir('DELETE', envio, undefined, true); return false; } catch (e) { if (e.message === 'negado') pego = true; }   // negado: o bot acabou de pegar
      await espera(1000);
    }
  }
  function mostrarFim(d) {
    const rs = Object.values(d.resultado || {}), ok = rs.filter((r) => r.ok), ruins = rs.filter((r) => !r.ok), nos = [];
    if (d.aviso) nos.push(d.aviso);
    nos.push(...ok.map((r) => pessoa(r.nome, [el('p', 'passo', r.texto)])));
    if (ruins.length) nos.push(el('h2', '', `Não promovidos (${ruins.length})`), ...ruins.map((r) => pessoa(r.nome, [el('p', 'nao', r.texto)])));
    nos.push('Para promover mais gente, use /upamento de novo no Discord. Para desfazer, entre no Sistema e abra Promoções.');
    avisar(ok.length ? `${ok.length} ${ok.length === 1 ? 'pessoa promovida' : 'pessoas promovidas'}` : 'Ninguém foi promovido', ...nos);
  }

  const semLink = () => avisar('Link vencido ou não encontrado', 'Cada link vale 30 minutos e uma lista só. Use /upamento de novo no Discord.');
  (async () => {
    if (!/^[0-9a-f]{32}$/.test(codigo)) return semLink();
    try {
      dados = await pedir('GET', onde, undefined, true);
      if (!dados) return semLink();
      if (dados.situacao === 'feito') return mostrarFim(dados);
      if (dados.situacao === 'fazendo') return void await acompanhar();
      $('quem').textContent = `Promovendo como ${dados.quem}. O link vale até ${new Date(dados.ate).toLocaleTimeString('pt-BR', { ...BR, hour: '2-digit', minute: '2-digit' })}.`;
      const tem = new Set(Object.values(dados.membros || {}).map((m) => m.de));
      $('filtro').append(new Option('Quem pode subir', ''), ...dados.patentes.map((p, n) => [p, n]).filter(([, n]) => tem.has(n)).map(([p, n]) => new Option(p.nome, n)), new Option('Quem não pode subir', 'x'));
      $('aviso').hidden = true; $('tela').hidden = false; tudo();
    } catch (x) { if (x.message === 'negado') semLink(); else avisar('Não foi possível abrir', mensagem(x)); }
  })();
})();
