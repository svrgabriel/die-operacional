/* Dados da equipe: mantém investigações, relatórios e ícones iguais em todos os computadores.

   No banco, cada documento é dividido em partes (um item do quadro, um bloco do relatório), e só as partes que
   mudaram são enviadas. Assim duas pessoas mexem no mesmo quadro sem uma apagar o que a outra fez; na mesma
   parte, vale a última mudança. As imagens ficam à parte, com a impressão digital (hash) como nome: são
   enviadas e baixadas uma vez só. No documento em memória, "ref:<hash>" é uma imagem que ainda não chegou. */
const Equipe = (() => {
  const LISTAS = ['items', 'links', 'blocos'];
  const colecoes = {};           // nome -> { pegar(id), ler(id, arvore), escrever(doc), colocar(id, doc, mudancas), ocupado(id) }
  let servidor = {};             // cópia do que está no banco, sempre em dia
  const visto = new Map();       // "colecao/id" -> partes da versão do banco que este navegador já juntou
  const enviando = new Map();    // "colecao/id" -> partes em trânsito
  const sujos = new Set(), chegaram = new Set();
  let canal = null, ligado = false, primeira = null, espera = 1000, timerEnvio = null, enviandoAgora = null, avisar = () => {};

  /* ---------- texto estável, para comparar partes ---------- */
  function estavel(v) {
    if (v == null) return 'null';
    if (Array.isArray(v)) return '[' + v.map(estavel).join() + ']';
    if (typeof v !== 'object') return JSON.stringify(v);
    return '{' + Object.keys(v).sort().map((k) => [k, estavel(v[k])]).filter(([, t]) => !['null', '{}', '[]'].includes(t)).map(([k, t]) => JSON.stringify(k) + ':' + t).join() + '}';   // o banco não guarda vazios
  }
  function partes(arvore) {
    const p = new Map();
    for (const [k, v] of Object.entries(arvore)) {
      if (v == null) continue;
      if (LISTAS.includes(k)) for (const [id, x] of Object.entries(v)) p.set(k + '/' + id, estavel(x));
      else p.set(k, estavel(v));
    }
    return p;
  }
  function juntar(p) {
    const a = {};
    for (const [k, v] of p) { const [l, id] = k.split('/'); if (id) (a[l] ||= {})[id] = JSON.parse(v); else a[l] = JSON.parse(v); }
    return a;
  }

  /* ---------- ordem ----------
     Cada parte guarda um número de ordem. Só muda o número de quem saiu do lugar. */
  function ordenar(lista) {
    const n = lista.length, tam = Array(n).fill(0), ant = Array(n).fill(-1);
    let fim = -1;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(lista[i].o)) continue;
      tam[i] = 1;
      for (let j = 0; j < i; j++) if (tam[j] && lista[j].o < lista[i].o && tam[j] + 1 > tam[i]) { tam[i] = tam[j] + 1; ant[i] = j; }
      if (fim < 0 || tam[i] > tam[fim]) fim = i;
    }
    const fica = new Set();
    for (let i = fim; i >= 0; i = ant[i]) fica.add(i);
    for (let i = 0; i < n; i++) {
      if (fica.has(i)) continue;
      const a = i ? lista[i - 1].o : null;
      let j = i; while (j < n && !fica.has(j)) j++;
      const b = j < n ? lista[j].o : null;
      const o = a == null ? (b == null ? 0 : b - 1) : b == null ? a + 1 : (a + b) / 2;
      if ((a != null && o <= a) || (b != null && o >= b)) return lista.forEach((x, k) => { x.o = k; });
      lista[i].o = o;
    }
  }
  const emObjeto = (lista) => { ordenar(lista); return Object.fromEntries(lista.map(({ id, ...x }) => [id, x])); };
  const emLista = (obj) => Object.entries(obj && typeof obj === 'object' ? obj : {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => ({ ...v, id })).sort((a, b) => (a.o ?? 0) - (b.o ?? 0) || (a.id < b.id ? -1 : 1));

  /* ---------- imagens ---------- */
  const hashDe = new Map(), imagemDe = new Map(), noBanco = new Set(), baixando = new Map();
  const REF = /^ref:[0-9a-f]{40}$/;
  let cofre = null;
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function abrirCofre() {
    try { const r = indexedDB.open('die-equipe', 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); cofre = await req(r); }
    catch { cofre = null; }   // sem cópia local as imagens só são baixadas de novo
  }
  const guardarLocal = (h, img) => { try { cofre?.transaction('img', 'readwrite').objectStore('img').put(img, h); } catch { /* opcional */ } };
  function conhecer(h, img) { hashDe.set(img, h); imagemDe.set(h, img); }
  /* No banco vai só o hash. Uma imagem nova ainda sem hash aparece como "nova" e nunca é enviada assim. */
  const refDe = (img) => (REF.test(img) ? img : hashDe.has(img) ? 'ref:' + hashDe.get(img) : 'nova');
  const comImagem = (ref) => (REF.test(ref) ? imagemDe.get(ref.slice(4)) || ref : ref);
  const imagensDe = (doc) => (doc.items || doc.blocos || [doc]).filter((x) => typeof x.img === 'string');

  async function subirImagens(doc) {
    for (const x of imagensDe(doc)) {
      const img = x.img;
      if (REF.test(img)) continue;
      let h = hashDe.get(img);
      if (!h) { h = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(img)))).slice(0, 40); conhecer(h, img); }
      if (noBanco.has(h)) continue;
      await pedir('PUT', 'img/' + h, img);
      noBanco.add(h); guardarLocal(h, img);
    }
  }
  function baixar(h) {
    if (imagemDe.has(h)) return Promise.resolve();
    if (!baixando.has(h)) baixando.set(h, (async () => {
      let img = cofre && await req(cofre.transaction('img').objectStore('img').get(h)).catch(() => null);
      if (!img) { img = await pedir('GET', 'img/' + h); if (img) guardarLocal(h, img); }
      if (typeof img === 'string') { conhecer(h, img); noBanco.add(h); }
    })().finally(() => baixando.delete(h)));
    return baixando.get(h);
  }
  /* Troca as referências do documento pelas imagens. true: alguma imagem chegou agora */
  async function resolver(doc) {
    const faltam = [...new Set(imagensDe(doc).filter((x) => REF.test(x.img)).map((x) => x.img.slice(4)))];
    if (!faltam.length) return false;
    let mudou = false;
    const fila = [...faltam];
    await Promise.all(Array.from({ length: 6 }, async () => { for (let h; (h = fila.pop());) await baixar(h).catch(() => {}); }));
    for (const x of imagensDe(doc)) { const img = comImagem(x.img); if (img !== x.img) { x.img = img; mudou = true; } }
    return mudou;
  }

  /* ---------- conversa com o banco ---------- */
  async function pedir(metodo, caminho, corpo, extra = '') {
    for (let vez = 0; ; vez++) {
      const t = await Auth.token(vez > 0);
      let r;
      try { r = await fetch(`${BANCO}/equipe/${caminho}.json?auth=${t}${extra}`, { method: metodo, cache: 'no-store', body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
      catch { throw new Error('rede'); }
      if (r.ok) return r.status === 204 ? null : r.json();
      if (r.status !== 401 && r.status !== 403) throw new Error('rede');
      if (vez) throw new Error('negado');   // com crachá novo e ainda assim recusado: é regra, não validade
    }
  }

  /* ---------- receber ---------- */
  function gravarEm(caminho, valor) {
    const p = caminho.split('/').filter(Boolean);
    if (!p.length) {
      const antes = servidor; servidor = valor || {};
      for (const a of [antes, servidor]) for (const c in a) for (const id in a[c]) chegaram.add(c + '/' + id);
      return;
    }
    if (p.length === 1) { const antes = servidor[p[0]] || {}; servidor[p[0]] = valor || {}; for (const a of [antes, servidor[p[0]]]) for (const id in a) chegaram.add(p[0] + '/' + id); return; }
    const trilha = [servidor];
    for (const k of p.slice(0, -1)) { const o = trilha.at(-1); if (valor == null && !(k in o)) return; trilha.push(o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}); }
    if (valor == null) { delete trilha.at(-1)[p.at(-1)]; for (let i = trilha.length - 1; i > 1 && !Object.keys(trilha[i]).length; i--) delete trilha[i - 1][p[i - 1]]; }
    else trilha.at(-1)[p.at(-1)] = valor;
    chegaram.add(p[0] + '/' + p[1]);
  }

  function juntarChegadas() {
    for (const chave of [...chegaram]) {
      const [nome, id] = chave.split('/'), col = colecoes[nome];
      if (!col) { chegaram.delete(chave); continue; }
      if (col.ocupado(id)) continue;   // alguém arrastando ou escrevendo: junta quando terminar
      chegaram.delete(chave);
      const arvore = servidor[nome]?.[id], local = col.pegar(id), antes = visto.get(chave);
      if (!arvore) {
        if (!antes) continue;   // criado aqui e ainda não enviado
        visto.delete(chave); enviando.delete(chave); sujos.delete(chave);
        if (local) col.colocar(id, null);
        continue;
      }
      const lido = col.ler(id, arvore);
      if (!lido) continue;
      const novo = partes(col.escrever(lido));
      visto.set(chave, novo);
      if (enviando.has(chave)) for (const [k, v] of enviando.get(chave)) if ((novo.get(k) ?? null) === v || novo.get(k) !== antes?.get(k)) enviando.get(chave).delete(k);
      if (!local) { col.colocar(id, lido, null); continue; }
      const daqui = partes(col.escrever(local)), mudancas = new Map();
      for (const k of new Set([...daqui.keys(), ...novo.keys(), ...(antes?.keys() || [])])) {
        const meu = daqui.get(k), base = antes?.get(k), deles = novo.get(k);
        if (meu === deles) continue;
        if (meu === base) mudancas.set(k, deles);   // não mexi: vale a mudança que chegou
        else sujos.add(chave);                      // mexi: a minha segue para o banco
      }
      if (!mudancas.size) continue;
      for (const [k, v] of mudancas) if (v === undefined) daqui.delete(k); else daqui.set(k, v);
      const imagens = new Map(imagensDe(local).map((x) => [x.id, x.img])), junto = juntar(daqui);
      for (const l of LISTAS) for (const [i, x] of Object.entries(junto[l] || {})) if (x.img === 'nova') x.img = imagens.get(i);
      col.colocar(id, col.ler(id, junto), mudancas);
    }
    if (sujos.size) agendar();
  }
  setInterval(() => { if (chegaram.size && ligado) juntarChegadas(); }, 400);

  async function abrirCanal() {
    canal?.close();
    let t;
    try { t = await Auth.token(); } catch (e) { return caiu(e.message === 'sessao'); }
    const c = canal = new EventSource(`${BANCO}/equipe/docs.json?auth=${t}`);
    const recebe = (e, juntando) => {
      if (c !== canal) return;
      const { path, data } = JSON.parse(e.data);
      if (juntando) for (const [k, v] of Object.entries(data)) gravarEm(path + '/' + k, v); else gravarEm(path, data);
      if (!juntando && path === '/') { ligado = true; espera = 1000; enviando.clear(); primeira?.(); }
      juntarChegadas(); if (sujos.size) agendar(); avisar();
    };
    c.addEventListener('put', (e) => recebe(e, false));
    c.addEventListener('patch', (e) => recebe(e, true));
    for (const n of ['auth_revoked', 'cancel']) c.addEventListener(n, () => { if (c === canal) caiu(); });
    c.onerror = () => { if (c === canal) caiu(); };
    clearTimeout(abrirCanal.t);
    abrirCanal.t = setTimeout(abrirCanal, Math.max(30000, Auth.validade() - 170000));   // antes de o crachá vencer
  }
  function caiu(fim) {
    canal?.close(); canal = null; ligado = false; avisar();
    clearTimeout(abrirCanal.t);
    if (fim) return avisar('sessao');
    abrirCanal.t = setTimeout(abrirCanal, espera); espera = Math.min(espera * 2, 30000);
  }
  addEventListener('online', () => { if (canal === null && primeira) { espera = 1000; abrirCanal(); } });

  /* ---------- enviar ---------- */
  function agendar(ms = 50) { clearTimeout(timerEnvio); timerEnvio = setTimeout(enviar, ms); }
  function enviar() { return enviandoAgora ||= enviarTudo().finally(() => { enviandoAgora = null; avisar(); }); }
  async function enviarTudo() {
    avisar();
    for (const chave of [...sujos]) {
      const [nome, id] = chave.split('/'), col = colecoes[nome];
      sujos.delete(chave);
      const doc = col.pegar(id);
      if (!doc) continue;
      let transito = null;
      try {
        await subirImagens(doc);
        if (col.pegar(id) !== doc) { if (col.pegar(id)) sujos.add(chave); continue; }
        const daqui = partes(col.escrever(doc)), base = visto.get(chave) || new Map(), indo = enviando.get(chave) || new Map(), corpo = {};
        transito = new Map();
        for (const k of new Set([...daqui.keys(), ...base.keys()])) {
          const meu = daqui.get(k) ?? null, la = indo.has(k) ? indo.get(k) : base.get(k) ?? null;
          if (meu === la) continue;
          if (meu?.includes('"img":"nova"')) { sujos.add(chave); continue; }   // imagem que entrou agora: vai na próxima volta
          corpo[k] = meu === null ? null : JSON.parse(meu); transito.set(k, meu);
        }
        if (!transito.size) continue;
        enviando.set(chave, new Map([...indo, ...transito]));
        await pedir('PATCH', `docs/${nome}/${id}`, corpo, '&print=silent');
        espera = 1000;
      } catch (e) {
        const t = enviando.get(chave);
        if (t && transito) for (const k of transito.keys()) t.delete(k);
        if (e.message === 'negado') { if (servidor[nome]?.[id] || !visto.has(chave)) toast('O banco recusou uma mudança. Atualize a página; se continuar, avise o admin.'); continue; }   // excluído por outra pessoa: o aviso de exclusão resolve
        sujos.add(chave);
        if (e.message === 'sessao') return avisar('sessao');
        clearTimeout(timerEnvio); timerEnvio = setTimeout(enviar, espera); espera = Math.min(espera * 2, 30000);
        return;
      }
    }
    if (sujos.size) agendar();
  }

  function salvar(nome, id) { sujos.add(nome + '/' + id); agendar(); avisar(); return true; }
  const pendente = () => sujos.size > 0 || !!enviandoAgora;
  /* Espera as mudanças chegarem ao banco. false: não deu dentro do prazo */
  async function esperar(ms = 10000) {
    const fim = Date.now() + ms;
    clearTimeout(timerEnvio);
    while (pendente() && Date.now() < fim) { await Promise.race([enviar(), new Promise((ok) => setTimeout(ok, 300))]); if (pendente()) await new Promise((ok) => setTimeout(ok, 100)); }
    return !pendente();
  }
  async function excluir(nome, id) {
    const doc = colecoes[nome].pegar(id), chave = nome + '/' + id;
    await pedir('DELETE', `docs/${nome}/${id}`);
    sujos.delete(chave); visto.delete(chave); enviando.delete(chave);
    if (servidor[nome]) delete servidor[nome][id];
    // imagens que ninguém mais usa também saem do banco (só o admin pode apagar)
    if (doc && Auth.current()?.admin) {
      const resto = JSON.stringify(servidor);
      const minhas = new Set(imagensDe(doc).map((x) => refDe(x.img)).filter((r) => REF.test(r)));
      for (const r of minhas) if (!resto.includes(r)) { noBanco.delete(r.slice(4)); pedir('DELETE', 'img/' + r.slice(4)).catch(() => {}); }
    }
  }

  /* ---------- entrada ---------- */
  async function entrar(aoMudar) {
    avisar = aoMudar;
    await abrirCofre();
    return await pedir('GET', 'base') != null;
  }
  function ligar() { return new Promise((ok) => { primeira = ok; abrirCanal(); }); }
  /* Primeira carga, feita uma vez pelo admin. A marca "base" só entra depois que tudo chegou. */
  async function enviarBase(docs, passo) {
    let n = 0;
    const vao = new Set(docs.map(([nome, doc]) => nome + '/' + doc.id));
    for (const [nome, itens] of Object.entries(await pedir('GET', 'docs') || {})) for (const id in itens) if (!vao.has(nome + '/' + id)) await pedir('DELETE', `docs/${nome}/${id}`);   // sobra de um envio interrompido
    for (const [nome, doc] of docs) {
      passo(++n, docs.length);
      await subirImagens(doc);
      await pedir('PUT', `docs/${nome}/${doc.id}`, JSON.parse(estavel(colecoes[nome].escrever(doc))), '&print=silent');
    }
    const la = await pedir('GET', 'docs') || {};
    for (const [nome, doc] of docs) if (estavel(la[nome]?.[doc.id]) !== estavel(colecoes[nome].escrever(doc))) throw new Error('conferencia');
    await pedir('PUT', 'base', Date.now());
  }

  return { colecoes, entrar, ligar, enviarBase, salvar, enviar, esperar, excluir, resolver, pendente, ligado: () => ligado, emLista, emObjeto, refDe, comImagem, REF, juntar, partes };
})();
