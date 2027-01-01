/* Pedido de tag do recruta, sem login. O número do pedido fica neste navegador, para consultar a situação. */
(() => {
  const KEY = 'corregedoria.tag', LIMITE = 32;   // limite de letras do apelido no Discord
  const campos = () => ({ nome: $('nome').value.trim().replace(/\s+/g, ' '), rg: $('rg').value.trim(), discord: $('discord').value.trim().replace(/^@/, '') });
  const previa = () => { const c = campos(); $('previa').textContent = apelidoCompleto('RCT', c.nome || 'Nome', c.rg || 'RG'); };
  const guardado = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const formulario = () => { $('tagForm').hidden = false; $('situacao').hidden = true; previa(); };
  function quadro(titulo, texto, outro) { $('tagForm').hidden = true; $('situacao').hidden = false; $('sitTit').textContent = titulo; $('sitTxt').textContent = texto; $('novo').hidden = !outro; }
  async function situacao() {
    const g = guardado();
    if (!g?.id) return formulario();
    let s;
    try { s = await pedir('GET', `tags/${g.id}/situacao`, undefined, true); } catch { return quadro('Não foi possível consultar', SEM_BANCO, false); }
    if (s === 'analise') quadro('Pedido em análise', `${g.apelido}. Volte a esta página para ver a resposta.`, false);
    else if (s === 'aprovada') quadro('Tag aprovada', `Seu apelido no servidor é ${g.apelido}.`, true);
    else if (s === 'recusada') quadro('Pedido recusado', 'Procure a Corregedoria no Discord para saber o motivo.', true);
    else { localStorage.removeItem(KEY); formulario(); }
  }
  $('tagForm').oninput = () => { $('erro').textContent = ''; previa(); };
  $('novo').onclick = () => { localStorage.removeItem(KEY); formulario(); $('nome').focus(); };
  $('tagForm').onsubmit = async (e) => {
    e.preventDefault();
    const c = campos(), erro = (t) => { $('erro').textContent = t; }, apelido = apelidoCompleto('RCT', c.nome, c.rg);
    erro('');
    if (c.nome.length < 2) return erro('Escreva o nome do personagem.');
    if (!/^\d{1,8}$/.test(c.rg)) return erro('No RG, use só números, até 8.');
    if (c.discord.length < 2) return erro('Escreva seu usuário no Discord.');
    if (apelido.length > LIMITE) return erro(`O apelido passou do limite do Discord, de ${LIMITE} letras. Encurte o nome em ${apelido.length - LIMITE}.`);
    $('enviar').disabled = true;
    const id = hex(12);
    try {
      if (await pedir('GET', 'tagFechada', undefined, true)) erro('Os pedidos de tag estão fechados no momento.');
      else {
        await pedir('PUT', 'tags/' + id, { ...c, criado: AGORA, situacao: 'analise', origem: 'site' }, true);
        localStorage.setItem(KEY, JSON.stringify({ id, apelido }));
        await situacao();
      }
    } catch (x) { erro(mensagem(x)); }
    $('enviar').disabled = false;
  };
  situacao();
})();
