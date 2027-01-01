/* Mapas salvos no banco. A tela fica em mapas/ (iframe) e usa este objeto por parent.Mapas.
   Mapa: { id, criado, nome, texto, img, items: [{ id, icone | img | seta (cor), x, y, size, rot, esp }] } */
const Mapas = window.Mapas = (() => {
  const todos = new Map();
  let aberto = null, timer = null, carregou = null;
  const tela = () => { try { return $('mapas').contentWindow?.MapasDIE || null; } catch { return null; } };
  const num = (v, d, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : d);
  const ehImagem = (v) => typeof v === 'string' && (Equipe.REF.test(v) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v));

  Equipe.colecoes.mapas = {
    pegar: (id) => todos.get(id),
    ocupado: (id) => aberto === id && !!tela()?.ocupado(),
    escrever(m) {
      const items = Equipe.emObjeto(m.items);
      for (const i of Object.values(items)) if (i.img) i.img = Equipe.refDe(i.img);
      return { criado: m.criado, nome: m.nome, texto: m.texto, img: Equipe.refDe(m.img), items };
    },
    ler(id, a) {
      if (!ehImagem(a.img)) return null;
      const m = { id, criado: +a.criado || 0, nome: String(a.nome || 'Mapa').slice(0, 80), texto: String(a.texto || '').slice(0, 5000), img: Equipe.comImagem(a.img), items: [] };
      for (const r of Equipe.emLista(a.items)) {
        const fig = typeof r.icone === 'string' && /^[a-z0-9-]{1,40}$/.test(r.icone) ? { icone: r.icone } : ehImagem(r.img) ? { img: Equipe.comImagem(r.img) } : /^#[0-9a-f]{6}$/i.test(r.seta) ? { seta: r.seta } : null;
        if (fig) m.items.push({ id: r.id, ...fig, x: num(r.x, .5, 0, 1), y: num(r.y, .5, 0, 1), size: num(r.size, 8, .5, fig.seta ? 150 : 40), rot: num(r.rot, 0, -180, 180), ...(r.esp && { esp: true }), ...(Number.isFinite(r.o) && { o: r.o }) });
      }
      return m;
    },
    colocar(id, m) {
      if (!m) {
        todos.delete(id);
        if (fora?.id === id) { openArea('compartilhado'); toast('Este mapa não está mais disponível para você.'); } else if (aberto === id) abrir();
        else tela()?.listar();
        return;
      }
      if (todos.has(id)) Object.assign(todos.get(id), m); else todos.set(id, m);
      const mostrar = () => { if (!pronto) return; if (aberto === id) tela()?.atualizar(); else tela()?.listar(); if (Equipe.espaco(id) !== 'proprio') Conteudo.mudou(); };
      mostrar(); Equipe.resolver(todos.get(id)).then((x) => { if (x) mostrar(); });
    },
  };

  const proprios = () => [...todos.values()].filter((m) => Equipe.espaco(m.id) === 'proprio').sort((a, b) => b.criado - a.criado);
  /* A tela só é carregada quando alguém precisa dela */
  function carregar() {
    return carregou ||= new Promise((ok) => { const f = $('mapas'); f.onload = () => { if (tela()) ok(tela()); }; f.src = 'mapas/index.html?v=54'; });
  }
  async function abrir(id) {
    const p = proprios(), ultimo = sessionStorage.getItem('die.mapa');
    aberto = id || (p.find((m) => m.id === aberto) || p.find((m) => m.id === ultimo) || p[0])?.id || null;
    if (aberto && !id) sessionStorage.setItem('die.mapa', aberto);
    (await carregar()).abrir();
  }
  function salvar(id) { sujo.add(id); clearTimeout(timer); timer = setTimeout(flush, 300); mostrarSituacao(); }
  const sujo = new Set();
  function flush() { clearTimeout(timer); timer = null; for (const id of sujo) if (todos.has(id) && Equipe.podeEditar(id)) Equipe.salvar('mapas', id); sujo.clear(); }

  async function lerArquivo(f) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { toast('Envie o mapa em PNG, JPG ou JPEG.'); return null; }
    if (f.size > 2000000) return shrink(f, 3200, 'image/jpeg');   // mapa grande: reduz para caber no banco grátis
    return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => { toast('Não foi possível abrir essa imagem.'); ok(null); }; r.readAsDataURL(f); });
  }
  const modelo = (nome, img) => ({ id: uid(), criado: Date.now(), nome, texto: '', img, items: [] });
  async function novo(f, nome = f.name.replace(/\.[^.]+$/, '').slice(0, 80)) {
    const img = await lerArquivo(f);
    if (!img) return;
    const m = modelo(nome || 'Mapa', img);
    todos.set(m.id, m); Equipe.salvar('mapas', m.id);
    if (fora) openArea('mapas');
    sessionStorage.setItem('die.mapa', m.id); aberto = m.id; tela()?.abrir();
  }
  /* Imagem copiada vira um mapa novo. aoColar: Ctrl+V na tela do mapa ou nesta página, com a aba aberta */
  const podeColar = () => area === 'mapas' && !fora && me.cargo !== 'aluno';
  function aoColar(e) {
    if (!podeColar() || document.querySelector('dialog[open]')) return;
    const d = e.clipboardData, f = [...d.files].find((x) => x.type.startsWith('image/'));
    if (e.target.closest?.('input, textarea') && (!f || d.types.includes('text/plain'))) return;   // texto colado em um campo
    e.preventDefault();
    f ? novo(f, 'Mapa') : toast(SEM_IMAGEM);
  }
  document.addEventListener('paste', (e) => { if (me) aoColar(e); });
  async function colar() {
    const { img, erro } = await imagemCopiada();
    if (!podeColar()) return;
    img ? novo(img, 'Mapa') : toast(erro);
  }
  async function excluir() {
    const m = todos.get(aberto);
    if (!m || !podeExcluir() || !await ask({ title: 'Excluir mapa?', text: `"${m.nome}" será apagado${fora ? ' para todos que participam dele' : ''}. Isso não pode ser desfeito.`, ok: 'Excluir', danger: true })) return;
    sujo.delete(m.id);
    try { await Equipe.excluir('mapas', m.id); } catch { return toast(SEM_BANCO); }
    todos.delete(m.id); aberto = null;
    if (fora) openArea('compartilhado'); else abrir();
  }
  async function novoIcone(f) {
    const img = await shrink(f, 400, 'image/png');
    if (!img) return;
    const i = { id: uid(), criado: Date.now(), nome: f.name.replace(/\.[^.]+$/, '').slice(0, 24), img, mapa: true };
    icons.push(i); Equipe.salvar('icones', i.id); tela()?.icones();
  }
  async function tirarIcone(id) { try { await Equipe.excluir('icones', id); icons = icons.filter((i) => i.id !== id); tela()?.icones(); } catch { toast(SEM_BANCO); } }

  return { abrir, carregar, salvar, flush, novo, colar, aoColar, modelo, lerArquivo, excluir, novoIcone, tirarIcone, VAZIA: () => VAZIA, avisar: (t) => toast(t), novoId: () => uid(),
    receber: (m) => { todos.set(m.id, m); Equipe.resolver(m).then((x) => { if (x && aberto === m.id) tela()?.atualizar(); }); },
    atual: () => todos.get(aberto) || null, escolher: (id) => { sessionStorage.setItem('die.mapa', id); abrir(); }, pegar: (id) => todos.get(id), proprios, todos: () => [...todos.values()].filter((m) => Equipe.espaco(m.id) !== 'outro'),
    podeEditar: () => !aberto || Equipe.podeEditar(aberto), ehFora: () => !!fora, podeExcluir: () => podeExcluir(), podeMover: () => me.admin && !fora, mover: () => Conteudo.mover('mapas', aberto),
    meusIcones: () => icons.filter((i) => i.mapa), icones: () => tela()?.icones(), pendente: () => sujo.size > 0 };
})();
