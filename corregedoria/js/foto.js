/* O recruta envia a foto por um link só dele, sem conta: foto.html#<código>. O bot cria o código, recebe o que for enviado e leva para a conferência (bot/fotos.mjs). */
(() => {
  const codigo = location.hash.slice(1), LIMITE = 150000;   // letras da imagem em base64, perto de 110 KB
  let imagem = '';
  addEventListener('hashchange', () => location.reload());
  function avisar(tit, texto) { $('form').hidden = true; $('aviso').hidden = false; $('aviso').replaceChildren(el('h1', '', tit), el('p', '', texto)); }

  /* Diminui até caber: primeiro a qualidade, depois o tamanho */
  async function reduzir(arquivo) {
    const url = URL.createObjectURL(arquivo), i = new Image();
    try { i.src = url; await i.decode(); } catch { throw new Error('imagem'); } finally { URL.revokeObjectURL(url); }
    for (let lado = Math.min(1000, Math.max(i.naturalWidth, i.naturalHeight)); ; lado *= 0.8) {
      const r = lado / Math.max(i.naturalWidth, i.naturalHeight), c = el('canvas'), x = c.getContext('2d');
      c.width = Math.max(1, Math.round(i.naturalWidth * r)); c.height = Math.max(1, Math.round(i.naturalHeight * r));
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height);
      for (const q of [0.88, 0.8, 0.7]) { const t = c.toDataURL('image/jpeg', q); if (t.length <= LIMITE) return t; }
    }
  }
  async function usar(arquivo) {
    if (!arquivo || $('form').hidden || $('enviar').disabled) return;
    $('erro').textContent = '';
    if (!arquivo.type.startsWith('image/')) { $('erro').textContent = 'Isso não é uma imagem. Copie o print e cole aqui.'; return; }
    try { imagem = await reduzir(arquivo); $('previa').src = imagem; $('previa').hidden = false; $('dica').hidden = true; }
    catch { $('erro').textContent = 'Não foi possível abrir essa imagem. Tente outra, em PNG ou JPG.'; }
  }
  $('arq').onchange = (e) => { usar(e.target.files[0]); e.target.value = ''; };
  addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); usar(f); } });
  for (const t of ['dragover', 'drop']) addEventListener(t, (e) => e.preventDefault());
  $('solta').ondragover = () => $('solta').classList.add('sobre'); $('solta').ondragleave = () => $('solta').classList.remove('sobre');
  $('solta').ondrop = (e) => { $('solta').classList.remove('sobre'); usar(e.dataTransfer.files[0]); };

  const enviada = () => avisar('Foto enviada', 'Seu responsável vai conferir. O bot avisa você no Discord quando ela for aprovada ou se precisar de outra. Já pode fechar esta página.');
  $('form').onsubmit = async (e) => {
    e.preventDefault(); if ($('enviar').disabled) return;
    if (!imagem) { $('erro').textContent = 'Falta a foto. Cole o print com Ctrl+V ou escolha um arquivo.'; return; }
    $('erro').textContent = ''; $('enviar').disabled = true; $('enviar').textContent = 'Enviando...';
    try { await pedir('PUT', 'fotosEnvio/' + codigo, { criado: AGORA, responsavel: $('resp').value, imagem }, true); return enviada(); }
    catch (x) { $('erro').textContent = x.message === 'negado' ? 'Este link já recebeu uma foto ou foi trocado. Atualize a página para conferir.' : mensagem(x); }
    $('enviar').disabled = false; $('enviar').textContent = 'Enviar foto';
  };

  const semLink = () => avisar('Link não encontrado', 'Ele pode estar incompleto ou ter sido trocado por um novo. No Discord, use /foto para pegar o seu link.');
  (async () => {
    if (!/^[0-9a-f]{32}$/.test(codigo)) return semLink();
    try {
      const l = await pedir('GET', 'fotosLink/' + codigo, undefined, true);
      if (!l) return semLink();
      if (l.situacao === 'aprovada') return avisar('Foto aprovada', 'Sua foto já foi aprovada. Para trocar, use /foto no Discord.');
      if (l.situacao === 'analise' || await pedir('GET', `fotosEnvio/${codigo}/criado`, undefined, true)) return enviada();
      const rs = Object.entries(await pedir('GET', 'fotosResponsaveis/' + l.chave, undefined, true) || {}).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
      if (!rs.length) return avisar('Ainda não dá para enviar', 'Nenhum responsável foi cadastrado. Avise o comando no Discord e abra o link de novo depois.');
      $('quem').textContent = `${l.nome}, RG ${l.rg}`;
      if (l.recado) { $('recado').textContent = `Precisa de outra foto: ${l.recado}`; $('recado').hidden = false; }
      $('resp').append(new Option('Escolha na lista', ''), ...rs.map(([id, n]) => new Option(n, id)));
      $('aviso').hidden = true; $('form').hidden = false;
    } catch (x) { avisar('Não foi possível abrir', mensagem(x)); }
  })();
})();
