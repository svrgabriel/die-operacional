/* O recruta envia a foto por um link só dele, sem conta: foto.html#<código>. O bot cria o código, recebe o que for enviado e leva para a conferência (bot/fotos.mjs). */
(() => {
  const codigo = location.hash.slice(1), LIMITE = 150000;   // letras da imagem em base64, perto de 110 KB
  let imagem = '';
  addEventListener('hashchange', () => location.reload());
  function avisar(tit, texto) { $('form').hidden = true; $('aviso').hidden = false; $('aviso').replaceChildren(el('h1', '', tit), el('p', '', texto)); }

  /* A redução é feita aqui, conta por conta, e não no canvas: em alguns navegadores (aconteceu no Vivaldi), ler a imagem de volta do canvas
     dá listras no lugar da foto. O print colado é sempre PNG. O canvas só fica para os outros formatos, e só se ele estiver lendo certo. */
  async function lerPNG(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf), partes = []; let w, h, tipo, paleta;
    if (b.length < 33 || v.getUint32(0) !== 0x89504e47) return null;
    for (let p = 8; p + 12 <= b.length;) {
      const n = v.getUint32(p), nome = String.fromCharCode(...b.subarray(p + 4, p + 8)), d = b.subarray(p + 8, p + 8 + n);
      if (nome === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); tipo = d[9]; if (d[8] !== 8 || d[12]) return null; }   // só 8 bits e sem entrelaçar
      else if (nome === 'PLTE') paleta = d; else if (nome === 'IDAT') partes.push(d); else if (nome === 'IEND') break;
      p += n + 12;
    }
    const canais = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[tipo]; if (!canais || !w || !h || w * h > 5e7 || (tipo === 3 && !paleta)) return null;
    const x = new Uint8Array(await new Response(new Blob(partes).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), linha = w * canais;
    if (x.length < (linha + 1) * h) return null;
    const px = new Uint8Array(linha * h);
    for (let y = 0; y < h; y++) {
      const de = y * (linha + 1) + 1, para = y * linha, filtro = x[de - 1];
      for (let i = 0; i < linha; i++) {
        const esq = i >= canais ? px[para + i - canais] : 0, cima = y ? px[para + i - linha] : 0; let soma = 0;
        if (filtro === 1) soma = esq; else if (filtro === 2) soma = cima; else if (filtro === 3) soma = (esq + cima) >> 1;
        else if (filtro === 4) { const canto = y && i >= canais ? px[para + i - linha - canais] : 0, e = Math.abs(cima - canto), c = Math.abs(esq - canto), t = Math.abs(esq + cima - 2 * canto); soma = e <= c && e <= t ? esq : c <= t ? cima : canto; }
        px[para + i] = x[de + i] + soma;
      }
    }
    const data = new Uint8Array(w * h * 4);
    for (let i = 0, p = 0, q = 0; i < w * h; i++, p += canais, q += 4) {
      const cor = tipo === 3 ? paleta : px, o = tipo === 3 ? px[p] * 3 : p, cinza = tipo === 0 || tipo === 4, alfa = tipo === 6 ? px[p + 3] : tipo === 4 ? px[p + 1] : 255;
      for (let k = 0; k < 3; k++) data[q + k] = (cor[o + (cinza ? 0 : k)] * alfa + 255 * (255 - alfa)) / 255;   // transparente vira branco
      data[q + 3] = 255;
    }
    return { width: w, height: h, data };
  }
  const pincel = (w, h) => { const c = el('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
  function canvasConfiavel() {
    const x = pincel(32, 32); x.fillStyle = '#c86432'; x.fillRect(0, 0, 32, 32);
    return x.getImageData(0, 0, 32, 32).data.every((v, i) => Math.abs(v - [200, 100, 50, 255][i % 4]) <= 8);
  }
  async function lerComCanvas(arquivo) {
    const url = URL.createObjectURL(arquivo), i = new Image();
    try {
      i.src = url; await i.decode();
      const r = Math.min(1, 2000 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.max(1, Math.round(i.naturalWidth * r)), h = Math.max(1, Math.round(i.naturalHeight * r)), x = pincel(w, h);
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(i, 0, 0, w, h); return x.getImageData(0, 0, w, h);
    } finally { URL.revokeObjectURL(url); }
  }
  /* Cada ponto novo é a média dos pontos que ele cobre */
  function diminuir({ width: W, height: H, data }, w, h) {
    if (w === W && h === H) return data;
    const s = new Uint8Array(w * h * 4);
    for (let y = 0, q = 0; y < h; y++) {
      const y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h));
      for (let x = 0; x < w; x++, q += 4) {
        const x0 = Math.floor(x * W / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w)); let r = 0, g = 0, b = 0;
        for (let j = y0; j < y1; j++) for (let i = x0, p = (j * W + x0) * 4; i < x1; i++, p += 4) { r += data[p]; g += data[p + 1]; b += data[p + 2]; }
        const n = (y1 - y0) * (x1 - x0); s[q] = r / n; s[q + 1] = g / n; s[q + 2] = b / n; s[q + 3] = 255;
      }
    }
    return s;
  }
  const base64 = (b) => { let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(t); };
  async function reduzir(arquivo) {
    const buf = await arquivo.arrayBuffer(), jpeg = new DataView(buf).getUint16(0) === 0xffd8;
    const i = await lerPNG(buf).catch(() => null) || (canvasConfiavel() ? await lerComCanvas(arquivo) : jpeg ? Jpeg.decode(buf, { useTArray: true }) : null);
    if (!i) throw new Error('imagem');
    const maior = Math.max(i.width, i.height);
    for (let lado = Math.min(1000, maior); ; lado *= 0.8) {
      const w = Math.max(1, Math.round(i.width * lado / maior)), h = Math.max(1, Math.round(i.height * lado / maior)), data = diminuir(i, w, h);
      for (const q of [88, 80, 70]) { const t = 'data:image/jpeg;base64,' + base64(Jpeg.encode({ width: w, height: h, data }, q).data); if (t.length <= LIMITE) return t; }
    }
  }
  async function usar(arquivo) {
    if (!arquivo || $('form').hidden || $('enviar').disabled) return;
    $('erro').textContent = '';
    if (!arquivo.type.startsWith('image/')) { $('erro').textContent = 'Isso não é uma imagem. Copie o print e cole aqui.'; return; }
    try { imagem = await reduzir(arquivo); $('previa').src = imagem; $('previa').hidden = false; $('dica').hidden = true; }
    catch { $('erro').textContent = 'Não foi possível abrir essa imagem. Cole um print com Ctrl+V ou tente outra, em PNG ou JPG.'; }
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
