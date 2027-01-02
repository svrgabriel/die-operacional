/* A lista de promoção ou de rebaixamento, aberta pelo link do /upamento ou do /rebaixamento: upamento.html#<código>. Sem conta: quem tem o link promove em nome de quem usou o comando.
   O bot monta os dados, confere tudo de novo e faz a promoção (bot/upamento.mjs). */
(() => {
  const codigo = location.hash.slice(1), onde = 'upamento/' + codigo, envio = 'upamentoEnvio/' + codigo, LETRAS = 32;
  let dados, enviando = false; const escolhidos = new Map();   // id -> { apelido, para, motivo }, o último só no rebaixamento
  addEventListener('hashchange', () => location.reload());
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const limpa = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const baixa = (sim, nao) => (dados?.baixar ? sim : nao), comando = () => baixa('/rebaixamento', '/upamento');
  const P = (n) => dados.patentes[n], passo = (m, para = m.para) => `${P(m.de).nome} > ${P(para).nome}`;
  /* Os cargos a mais que vêm com a promoção, ou os que saem das patentes perdidas (igual a "ganhos" e "perdidos", no bot) */
  function extras(m, para) {
    const de = (a, b) => dados.patentes.slice(a, b).flatMap((p) => Object.values(p.extras || {}));
    if (!dados.baixar) { const vem = [...new Set(de(m.de + 1, para + 1))].filter((x) => !Object.values(m.tem || {}).includes(x)); return vem.length ? `Recebe também: ${vem.join(', ')}` : ''; }
    const ficam = de(0, para + 1), saem = [...new Set(de(para + 1, m.de + 1))].filter((x) => Object.values(m.tem || {}).includes(x) && !ficam.includes(x));
    return saem.length ? `Perde também: ${saem.join(', ')}` : '';
  }
  const botao = (t, fn, cls = '') => { const b = el('button', 'btn ' + cls, t); b.type = 'button'; b.onclick = fn; return b; };
  function avisar(tit, ...nos) { $('tela').hidden = true; $('aviso').hidden = false; $('aviso').replaceChildren(el('h1', '', tit), ...nos.map((n) => (n instanceof Node ? n : el('p', '', n)))); }
  const pessoa = (nome, nos, acao) => { const l = el('div', 'pessoa'), d = el('div'); d.append(el('strong', '', nome), ...nos.filter(Boolean)); l.append(d); if (acao) l.append(acao); return l; };

  function problema(m, { apelido, para }) {
    if (m.dono) return '';
    const a = apelido.match(/^\[([^\]]{1,30})\] (.{1,40}?) \[(\d{1,8})\]$/), sigla = P(para).sigla, rg = m.nome.match(/\[\s*(\d{1,8})\s*\]\s*$/)?.[1];
    if (!a || a[1] !== sigla || (m.apelido && a[3] !== rg)) return `O apelido precisa ficar assim: [${sigla}] Nome [${m.apelido ? rg : 'RG'}]`;
    if (apelido.length > LETRAS) return `Tem ${apelido.length} letras, e o Discord só aceita ${LETRAS}. Abrevie o nome.`;
    return '';
  }
  function mostrarMembros() {
    const q = limpa($('busca').value.trim()), f = $('filtro').value;
    const ms = Object.entries(dados.membros || {}).filter(([id, m]) => !escolhidos.has(id) && (f === '' ? q || !m.erro : f === 'x' ? m.erro : m.de === +f) && limpa(`${m.nome} ${m.usuario}`).includes(q))
      .sort(([, a], [, b]) => !!a.erro - !!b.erro || (b.de ?? -1) - (a.de ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR'));
    $('membros').replaceChildren(...(ms.length ? ms.map(([id, m]) => pessoa(m.nome, [el('p', '', m.usuario), m.erro ? el('p', 'nao', m.erro) : el('p', '', passo(m))],
      m.erro ? null : botao('Adicionar', () => { if (escolhidos.size >= dados.maximo) return void ($('erro').textContent = `Cada lista leva até ${dados.maximo} pessoas. Termine esta e use ${comando()} de novo.`); escolhidos.set(id, { apelido: m.apelido || '', para: m.para, motivo: '' }); tudo(); }))) : [el('p', 'vazio', 'Nenhum membro encontrado.')]));
  }
  const conferirBotao = () => { const ruins = [...escolhidos].filter(([id, x]) => problema(dados.membros[id], x) || (dados.baixar && !x.motivo)).length; $('conferir').disabled = !escolhidos.size || !!ruins; $('conta').textContent = `Lista de ${baixa('rebaixamento', 'promoção')} (${escolhidos.size})`; };
  function mostrarLista() {
    $('lista').replaceChildren(...(escolhidos.size ? [...escolhidos].map(([id, x]) => {
      const m = dados.membros[id], nos = [el('p', 'passo', passo(m, x.para)), el('p', dados.baixar ? 'aviso' : '', extras(m, x.para))];
      const rotulo = (texto, campo, qual) => { const l = el('label', '', texto); l.htmlFor = campo.id = qual + id; nos.push(l, campo); };
      {
        const s = el('select'), ops = dados.patentes.map((p, n) => [p, n]).filter(([p, n]) => (dados.baixar ? n < m.de : n > m.de && n < dados.teto) && !p.falta);   // a mais perto primeiro
        s.append(...(dados.baixar ? ops.reverse() : ops).map(([p, n]) => new Option(p.nome, n))); s.value = x.para;
        s.onchange = () => { x.para = +s.value; x.apelido = x.apelido.replace(/^\[[^\]]*\]/, `[${P(x.para).sigla}]`); mostrarLista(); conferirBotao(); $('p_' + id).focus(); };
        rotulo('Nova patente', s, 'p_');
      }
      if (m.dono) nos.push(el('p', '', 'É o dono do servidor: o Discord não deixa o bot mudar o apelido, só a própria pessoa.'));
      else {
        const i = el('input'), e = el('p', 'error', problema(m, x)); i.value = x.apelido; i.autocomplete = 'off'; i.spellcheck = false; i.placeholder = `[${P(x.para).sigla}] Nome [RG]`;
        i.oninput = () => { x.apelido = i.value.trim().replace(/\s+/g, ' '); e.textContent = problema(m, x); conferirBotao(); };
        rotulo('Apelido novo', i, 'a_'); nos.push(e);
      }
      if (dados.baixar) { const t = el('input'); t.value = x.motivo; t.maxLength = 300; t.autocomplete = 'off'; t.placeholder = 'Como falta de atividade'; t.oninput = () => { x.motivo = t.value.trim().replace(/\s+/g, ' '); conferirBotao(); }; rotulo('Motivo, que sai no comunicado', t, 'm_'); }
      return pessoa(m.nome, nos, botao('Tirar', () => { escolhidos.delete(id); tudo(); }));
    }) : [el('p', 'vazio', `Adicione os membros que vão ser ${baixa('rebaixados', 'promovidos')}.`)]));
  }
  function tudo() { $('erro').textContent = ''; mostrarMembros(); mostrarLista(); conferirBotao(); }

  $('busca').oninput = $('filtro').onchange = mostrarMembros;
  $('conferir').onclick = () => {
    const d = $('dlg'), f = $('dlgForm'), a = el('div', 'acoes'), ls = el('div', 'final'), n = escolhidos.size;
    ls.append(...[...escolhidos].map(([id, x]) => { const m = dados.membros[id]; return pessoa(m.nome, [el('p', 'passo', passo(m, x.para)), ...[x.apelido && `Apelido novo: ${x.apelido}`, extras(m, x.para), x.motivo && `Motivo: ${x.motivo}`].filter(Boolean).map((t) => el('p', '', t))]); }));
    a.append(botao('Voltar', () => d.close()), el('button', 'btn red', `${baixa('Rebaixar', 'Promover')} ${n} ${n === 1 ? 'pessoa' : 'pessoas'}`));
    f.replaceChildren(el('h3', '', `Confira antes de ${baixa('rebaixar', 'promover')}`), el('p', '', `Vale na hora, e o bot posta ${baixa('um comunicado por pessoa', 'o boletim')} no Discord.`), ls, a); f.onsubmit = () => { enviar(); }; d.showModal();
  };
  async function enviar() {
    if (enviando) return; enviando = true; $('conferir').disabled = true; $('conferir').textContent = 'Enviando...'; $('erro').textContent = '';
    const campo = (k) => Object.fromEntries([...escolhidos].map(([id, x]) => [id, String(x[k])]));
    try {
      await pedir('PUT', envio, { criado: AGORA, lista: campo('apelido'), para: campo('para'), ...(dados.baixar && { motivos: campo('motivo') }) }, true);
      if (await acompanhar()) return;
      $('erro').textContent = 'O bot não respondeu, e ninguém mudou de patente. Ele pode estar reiniciando: tente de novo em um minuto.';
    } catch (x) { $('erro').textContent = x.message === 'negado' ? 'Este link venceu ou já foi usado. Use o comando de novo no Discord.' : mensagem(x); }
    enviando = false; $('conferir').textContent = baixa('Conferir e rebaixar', 'Conferir e promover'); conferirBotao();
  }
  /* true: terminou. false: o bot não pegou a lista em 12 segundos, e ela foi retirada. */
  async function acompanhar(pego) {
    for (const t0 = Date.now(); ;) {
      const s = await pedir('GET', onde + '/situacao', undefined, true).catch(() => null);
      if (s === 'feito') { mostrarFim(await pedir('GET', onde, undefined, true)); return true; }
      if (s === 'fazendo') { if (!pego) avisar(baixa('Rebaixando...', 'Promovendo...'), 'O bot está trocando as patentes. Com muita gente, leva até dois minutos.'); pego = true; }
      if (pego && Date.now() - t0 > 180000) { avisar('Está demorando mais que o normal', 'O bot pode ter reiniciado no meio. Ele termina a lista sozinho em até 15 minutos. Depois, confira em Promoções, no Sistema, ou no canal do Discord.'); return true; }
      if (!pego && Date.now() - t0 > 12000) try { await pedir('DELETE', envio, undefined, true); return false; } catch (e) { if (e.message === 'negado') pego = true; }   // negado: o bot acabou de pegar
      await espera(1000);
    }
  }
  function mostrarFim(d) {
    dados = d; const rs = Object.values(d.resultado || {}), ok = rs.filter((r) => r.ok), ruins = rs.filter((r) => !r.ok), nos = [];
    if (d.aviso) nos.push(d.aviso);
    nos.push(...ok.map((r) => pessoa(r.nome, [el('p', 'passo', r.texto)])));
    if (ruins.length) nos.push(el('h2', '', `Não ${baixa('rebaixados', 'promovidos')} (${ruins.length})`), ...ruins.map((r) => pessoa(r.nome, [el('p', 'nao', r.texto)])));
    nos.push(`Para ${baixa('rebaixar', 'promover')} mais gente, use ${comando()} de novo no Discord. Para desfazer, entre no Sistema e abra Promoções.`);
    avisar(ok.length ? `${ok.length} ${ok.length === 1 ? baixa('pessoa rebaixada', 'pessoa promovida') : baixa('pessoas rebaixadas', 'pessoas promovidas')}` : `Ninguém foi ${baixa('rebaixado', 'promovido')}`, ...nos);
  }

  const semLink = () => avisar('Link vencido ou não encontrado', 'Cada link vale 30 minutos e uma lista só. Use o comando de novo no Discord.');
  (async () => {
    if (!/^[0-9a-f]{32}$/.test(codigo)) return semLink();
    try {
      dados = await pedir('GET', onde, undefined, true);
      if (!dados) return semLink();
      if (dados.situacao === 'feito') return mostrarFim(dados);
      if (dados.situacao === 'fazendo') return void await acompanhar();
      $('quem').textContent = `${baixa('Rebaixando', 'Promovendo')} como ${dados.quem}. O link vale até ${new Date(dados.ate).toLocaleTimeString('pt-BR', { ...BR, hour: '2-digit', minute: '2-digit' })}.`;
      const tem = new Set(Object.values(dados.membros || {}).map((m) => m.de));
      $('filtro').append(new Option(`Quem pode ${baixa('descer', 'subir')}`, ''), ...dados.patentes.map((p, n) => [p, n]).filter(([, n]) => tem.has(n)).map(([p, n]) => new Option(p.nome, n)), new Option(`Quem não pode ${baixa('descer', 'subir')}`, 'x'));
      if (dados.baixar) { $('titulo').textContent = 'Rebaixamentos'; document.title = 'Corregedoria - Rebaixamentos'; $('conferir').textContent = 'Conferir e rebaixar'; }
      $('aviso').hidden = true; $('tela').hidden = false; tudo();
    } catch (x) { if (x.message === 'negado') semLink(); else avisar('Não foi possível abrir', mensagem(x)); }
  })();
})();
