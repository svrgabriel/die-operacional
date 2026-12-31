/* Link de relatório com código. O relatório é cifrado aqui no navegador com o código:
   o banco só guarda o texto embaralhado e nunca recebe o código. */
const Compartilhar = (() => {
  const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX = 9500000;   // sem 0/O e 1/I/L; MAX igual ao das regras
  const base = () => BANCO.trim().replace(/\/+$/, '');
  const aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n));
  const segredo = () => hex(aleatorio(16));

  function novoCodigo() {
    let c = '';
    while (c.length < 8) for (const b of aleatorio(16)) if (b < 248 && c.length < 8) c += LETRAS[b % 31];
    return c.slice(0, 4) + '-' + c.slice(4);
  }
  const normaliza = (c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

  async function para64(bytes) {
    const url = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(new Blob([bytes])); });
    return url.slice(url.indexOf(',') + 1);
  }
  const de64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  const passar = async (bytes, fluxo) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(fluxo)).arrayBuffer());
  async function chave(codigo, sal) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(normaliza(codigo)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function cifrar(obj, codigo) {
    const sal = aleatorio(16), iv = aleatorio(12);
    const claro = await passar(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip'));
    const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(codigo, sal), claro);
    return { sal: await para64(sal), iv: await para64(iv), dados: await para64(dados) };
  }
  async function decifrar(p, codigo) {
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(p.iv) }, await chave(codigo, de64(p.sal)), de64(p.dados));
    return JSON.parse(new TextDecoder().decode(await passar(claro, new DecompressionStream('gzip'))));
  }

  /* Relatório com muitas imagens: reduz só a cópia que vai para o link */
  async function reduzir(img, max, q) {
    const m = new Image(); m.src = img; await m.decode();
    const k = Math.min(1, max / Math.max(m.naturalWidth, m.naturalHeight)), c = el('canvas');
    c.width = Math.max(1, Math.round(m.naturalWidth * k)); c.height = Math.max(1, Math.round(m.naturalHeight * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(m, 0, 0, c.width, c.height);
    const novo = c.toDataURL('image/jpeg', q);
    return novo.length < img.length ? novo : img;
  }
  async function pacote(r, codigo) {
    const { partilha, ...copia } = r;
    for (const passo of [null, [2400, .8], [1600, .75], [1000, .7]]) {
      const v = passo ? { ...copia, blocos: await Promise.all(copia.blocos.map(async (b) => (b.tipo === 'imagem' ? { ...b, img: await reduzir(b.img, ...passo) } : b))) } : copia;
      const p = await cifrar(v, codigo);
      if (p.dados.length <= MAX) return p;
    }
    throw new Error('grande');
  }

  async function mandar(id, relatorio, chaves) {
    const r = await fetch(base() + '/.json?print=silent', { method: 'PATCH', body: JSON.stringify({ ['relatorios/' + id]: relatorio, ['chaves/' + id]: chaves }) });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'negado' : 'rede');
  }
  /* Devolve os dados do link, para guardar junto do relatório neste navegador */
  async function criar(r) {
    const s = { id: hex(aleatorio(12)), codigo: novoCodigo(), segredos: [segredo()] };
    await mandar(s.id, await pacote(r, s.codigo), { nova: s.segredos[0] });
    return s;
  }
  /* Cada troca gasta o segredo atual e deixa outro. Se a resposta se perder no caminho, não dá para saber
     se a troca valeu: por isso `anotar` guarda o segredo novo antes do envio, e todos os possíveis são tentados. */
  async function trocar(s, relatorio, anotar, denovo = true) {
    const nova = segredo(), possiveis = [...s.segredos, nova];
    await anotar({ ...s, segredos: possiveis });
    for (const velha of [...s.segredos].reverse()) {
      try { await mandar(s.id, relatorio, { nova, velha }); return { ...s, segredos: [nova] }; }
      catch (e) { if (e.message !== 'negado') throw e; }
    }
    if (denovo) return trocar({ ...s, segredos: possiveis }, relatorio, anotar, false);   // o navegador pode ter repetido o envio sozinho
    throw new Error('negado');
  }
  const atualizar = async (r, anotar) => trocar(r.partilha, await pacote(r, r.partilha.codigo), anotar);
  const desligar = (r, anotar) => trocar(r.partilha, null, anotar);

  const enderecoDe = (id) => location.href.split(/[?#]/)[0] + '#relatorio=' + id;
  const partes = () => location.hash.match(/^#relatorio=([a-f0-9]{24})(?:&quadro=([\w-]{1,40}))?$/) || [];
  const idDoLink = () => partes()[1] || null;
  const quadroDoLink = () => partes()[2] || null;   // link do PDF: abre direto neste quadro

  /* ---------- tela de quem recebeu o link ---------- */
  function telaCodigo(id) {
    $('codigoTela').hidden = false;
    const erro = $('codigoErro'), bt = $('codigoOk'), campo = $('codigo');
    let baixado = null;
    const semRelatorio = () => { $('codigoCampos').hidden = true; erro.textContent = 'Este link foi desligado ou não existe mais. Peça um novo a quem compartilhou.'; };
    const baixar = () => baixado ||= (async () => {
      if (!base()) return null;
      const r = await fetch(`${base()}/relatorios/${id}.json`, { cache: 'no-store' });
      if (!r.ok) throw new Error('rede');
      return r.json();
    })().catch((e) => { baixado = null; throw e; });
    baixar().then((p) => { if (!p) semRelatorio(); }, () => {});
    campo.focus();
    $('codigoForm').onsubmit = async (e) => {
      e.preventDefault();
      if (bt.disabled) return;
      erro.textContent = ''; bt.disabled = true; bt.textContent = 'Abrindo...';
      try {
        const p = await baixar();
        if (!p) return semRelatorio();
        let r;
        try { r = await decifrar(p, campo.value); } catch { erro.textContent = 'Código incorreto. Confira e tente de novo.'; campo.select(); return; }
        if (!Relatorios.mostrarCopia(r)) { erro.textContent = 'Não foi possível abrir este relatório.'; return; }
        $('codigoTela').hidden = true; seguir(id, campo.value, p.iv);
      } catch { erro.textContent = 'Não foi possível carregar o relatório. Confira sua internet e tente de novo.'; }
      finally { bt.disabled = false; bt.textContent = 'Ver relatório'; }
    };
  }
  /* Relatório aberto pelo link: quando sai uma versão nova, a folha muda sozinha. O iv é pequeno e muda a cada versão. */
  function seguir(id, codigo, visto) {
    let vez = Promise.resolve();
    const canal = new EventSource(`${base()}/relatorios/${id}/iv.json`);
    canal.addEventListener('put', (e) => { vez = vez.then(async () => {
      const iv = JSON.parse(e.data).data;
      if (iv === visto) return;
      if (!iv) { visto = iv; return toast('Este link foi desligado. O que está na tela não muda mais.'); }
      const p = await (await fetch(`${base()}/relatorios/${id}.json`, { cache: 'no-store' })).json();
      if (!p || p.iv === visto) return;
      if (Relatorios.mostrarCopia(await decifrar(p, codigo), true)) visto = p.iv;
    }).catch((x) => console.warn('nova versão', x)); });
  }
  addEventListener('hashchange', () => { if (idDoLink() || document.body.classList.contains('leitura') || !$('codigoTela').hidden) location.reload(); });

  return { ativo: () => !!base(), criar, atualizar, desligar, enderecoDe, idDoLink, quadroDoLink, telaCodigo };
})();
