/* Dados no banco, sempre em dia. Cada pessoa tem o que é dela (die/pessoal/<conta>) e o que foi compartilhado com ela
   (die/comp/<id>, com a lista de quem participa). Um canal ao vivo traz o que é próprio e os "convites": um número por
   documento compartilhado, que muda a cada edição. O documento compartilhado aberto na tela tem um segundo canal;
   os outros são buscados de novo quando o número muda.

   No banco, cada documento é dividido em partes (um item do quadro, um bloco do relatório), e só as partes que
   mudaram são enviadas. Assim duas pessoas mexem no mesmo quadro sem uma apagar o que a outra fez; na mesma
   parte, vale a última mudança. As imagens ficam à parte, com a impressão digital (hash) como nome: são
   enviadas e baixadas uma vez só. No documento em memória, "ref:<hash>" é uma imagem que ainda não chegou. */
const Equipe = (() => {
  const LISTAS = ['items', 'links', 'blocos'];
  const colecoes = {};           // nome -> { pegar(id), ler(id, arvore), escrever(doc), colocar(id, doc, mudancas), ocupado(id) }
  let mid = null;                // conta de quem entrou
  let proprio = {};              // cópia de die/pessoal/<conta>/docs: colecao -> id -> árvore
  const comp = new Map();        // cópia dos compartilhados: id -> { tipo, criado, quem, corpo }
  const deOutro = new Set();     // conteúdo próprio de um membro, aberto pelo admin só para ver
  let links = {}, convites = {}; // links públicos criados por esta conta; convites recebidos
  const visto = new Map();       // "colecao/id" -> partes da versão do banco que este navegador já juntou
  const enviando = new Map();    // "colecao/id" -> partes em trânsito
  const sujos = new Set(), chegaram = new Set(), movendo = new Set();
  const espaco = (id) => (comp.has(id) ? 'comp' : deOutro.has(id) ? 'outro' : 'proprio');
  const podeEditar = (id) => (comp.has(id) ? me.cargo !== 'aluno' : !deOutro.has(id));
  const arvoreDe = (nome, id) => (comp.has(id) ? comp.get(id).corpo : proprio[nome]?.[id]);
  const caminho = (nome, id) => (comp.has(id) ? `die/comp/${id}/corpo` : `die/pessoal/${mid}/docs/${nome}/${id}`);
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
  const imagensDe = (doc) => [doc, ...(doc.items || doc.blocos || [])].filter((x) => typeof x.img === 'string');

  async function subirImagens(doc) {
    for (const x of imagensDe(doc)) {
      const img = x.img;
      if (REF.test(img)) continue;
      let h = hashDe.get(img);
      if (!h) { h = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(img)))).slice(0, 40); conhecer(h, img); }
      if (noBanco.has(h)) continue;
      await pedir('PUT', 'equipe/img/' + h, img);
      noBanco.add(h); guardarLocal(h, img);
    }
  }
  function baixar(h) {
    if (imagemDe.has(h)) return Promise.resolve();
    if (!baixando.has(h)) baixando.set(h, (async () => {
      let img = cofre && await req(cofre.transaction('img').objectStore('img').get(h)).catch(() => null);
      if (!img) { img = await pedir('GET', 'equipe/img/' + h); if (img) guardarLocal(h, img); }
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
  async function pedir(metodo, onde, corpo, extra = '') {
    for (let vez = 0; ; vez++) {
      const t = await Auth.token(vez > 0);
      let r;
      try { r = await fetch(`${BANCO}/${onde}.json?auth=${t}${extra}`, { method: metodo, cache: 'no-store', body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
      catch { throw new Error('rede'); }
      if (r.ok) return r.status === 204 ? null : r.json();
      if (r.status !== 401 && r.status !== 403) throw new Error('rede');
      if (vez) throw new Error('negado');   // com crachá novo e ainda assim recusado: é regra, não validade
    }
  }

  /* ---------- receber ---------- */
  function porEm(raiz, p, valor) {   // grava em raiz/p; apagar limpa também os pais que ficaram vazios
    const trilha = [raiz];
    for (const k of p.slice(0, -1)) { const o = trilha.at(-1); if (valor == null && !(k in o)) return; trilha.push(o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}); }
    if (valor != null) { trilha.at(-1)[p.at(-1)] = valor; return; }
    delete trilha.at(-1)[p.at(-1)];
    for (let i = trilha.length - 1; i > 0 && !Object.keys(trilha[i]).length; i--) delete trilha[i - 1][p[i - 1]];
  }
  function chegouProprio(onde, valor) {
    const p = onde.split('/').filter(Boolean), raiz = { docs: proprio, links, convites };
    const antes = { docs: Object.fromEntries(Object.entries(proprio).map(([c, x]) => [c, { ...x }])), links: { ...links } };
    if (p.length) porEm(raiz, p, valor); else Object.assign(raiz, { docs: null, links: null, convites: null }, valor);
    proprio = raiz.docs || {}; links = raiz.links || {}; convites = raiz.convites || {};
    if (p.length > 2 && p[0] === 'docs') chegaram.add(p[1] + '/' + p[2]);
    else if (!p.length || p[0] === 'docs') for (const a of [antes.docs, proprio]) for (const c in a) for (const id in a[c]) chegaram.add(c + '/' + id);
    if (!p.length || p[0] === 'links') for (const id of new Set([...Object.keys(antes.links), ...Object.keys(links)])) colecoes.relatorios.ligar(id, links[id] || null);
    if (!p.length || p[0] === 'convites') verConvites();
    if (p[0] === 'aviso') conta().then((c) => { if (c?.cargo !== me.cargo) caiu(true); }, () => {});   // o admin mexeu nesta conta
  }

  /* ---------- compartilhados ---------- */
  const buscado = new Map(), hora = new Map(), marcada = new Map();   // id -> convite já buscado, quando foi, busca agendada
  function verConvites() {
    for (const id of [...comp.keys()]) if (!(id in convites)) sumiu(id);
    for (const [id, n] of Object.entries(convites)) if (buscado.get(id) !== n && seguido !== id && !marcada.has(id)) {
      const falta = comp.has(id) ? Math.max(0, 15000 - (Date.now() - (hora.get(id) || 0))) : 0;
      marcada.set(id, setTimeout(() => { marcada.delete(id); buscar(id).catch(() => {}); }, falta));
    }
  }
  function sumiu(id) {
    const c = comp.get(id);
    if (!c) return;
    buscado.delete(id); chegaram.add(c.tipo + '/' + id); comp.delete(id);
    if (seguido === id) acompanhar(null);
    juntarChegadas(); aoMudarLista();
  }
  function guardarComp(id, d) {
    if (!d?.corpo || !colecoes[d.tipo]) return;
    comp.set(id, { quem: {}, ...d }); chegaram.add(d.tipo + '/' + id);
  }
  async function buscar(id) {
    const n = convites[id];
    hora.set(id, Date.now());
    let d;
    try { d = await pedir('GET', 'die/comp/' + id); }
    catch (e) { if (e.message === 'negado') return; setTimeout(verConvites, 16000); throw e; }
    if (!(id in convites)) return;
    buscado.set(id, n); enviando.delete((d?.tipo || '') + '/' + id);
    guardarComp(id, d); juntarChegadas(); aoMudarLista();
  }
  let seguido = null, canalDoc = null, esperaDoc = 1000, timerDoc = null, aoMudarLista = () => {};
  /* Segundo canal: o documento compartilhado que está aberto na tela */
  function acompanhar(id) {
    if (seguido === id && canalDoc) return;
    clearTimeout(timerDoc); canalDoc?.close(); canalDoc = null; seguido = id;
    if (id) abrirDoc();
  }
  async function abrirDoc() {
    const id = seguido;
    let t;
    try { t = await Auth.token(); } catch { return; }
    if (seguido !== id) return;
    canalDoc?.close();
    const c = canalDoc = new EventSource(`${BANCO}/die/comp/${id}.json?auth=${t}`);
    const recebe = (e, juntando) => {
      if (c !== canalDoc) return;
      const { path, data } = JSON.parse(e.data), aqui = comp.get(id);
      const p = path.split('/').filter(Boolean);
      if (!p.length && !juntando) { if (!data) return; esperaDoc = 1000; enviando.delete(data.tipo + '/' + id); guardarComp(id, data); }
      else if (aqui) {
        const quem = JSON.stringify(aqui.quem);
        if (juntando) for (const [k, v] of Object.entries(data)) porEm(aqui, [...p, ...k.split('/')], v); else porEm(aqui, p, data);
        aqui.quem ||= {}; aqui.corpo ||= {};
        chegaram.add(aqui.tipo + '/' + id);
        if (JSON.stringify(aqui.quem) !== quem) aoMudarLista();
      }
      buscado.set(id, convites[id]); juntarChegadas(); avisar();
    };
    c.addEventListener('put', (e) => recebe(e, false)); c.addEventListener('patch', (e) => recebe(e, true));
    const cai = () => { if (c !== canalDoc) return; c.close(); canalDoc = null; clearTimeout(timerDoc); timerDoc = setTimeout(() => { if (seguido === id) abrirDoc(); }, esperaDoc); esperaDoc = Math.min(esperaDoc * 2, 30000); };
    for (const n of ['auth_revoked', 'cancel']) c.addEventListener(n, cai);
    c.onerror = cai;
  }

  function juntarChegadas() {
    for (const chave of [...chegaram]) {
      const [nome, id] = chave.split('/'), col = colecoes[nome];
      if (!col) { chegaram.delete(chave); continue; }
      if (movendo.has(id) || col.ocupado(id)) continue;   // alguém arrastando ou escrevendo: junta quando terminar
      chegaram.delete(chave);
      const arvore = arvoreDe(nome, id), local = col.pegar(id), antes = visto.get(chave);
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
        else if (podeEditar(id)) sujos.add(chave);  // mexi: a minha segue para o banco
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
    const c = canal = new EventSource(`${BANCO}/die/pessoal/${mid}.json?auth=${t}`);
    const recebe = (e, juntando) => {
      if (c !== canal) return;
      const { path, data } = JSON.parse(e.data);
      if (juntando) for (const [k, v] of Object.entries(data)) chegouProprio(path + '/' + k, v); else chegouProprio(path, data);
      if (!juntando && path === '/') { ligado = true; espera = 1000; for (const k of [...enviando.keys()]) if (!comp.has(k.split('/')[1])) enviando.delete(k); primeira?.(); }
      juntarChegadas(); if (sujos.size) agendar(); avisar();
    };
    c.addEventListener('put', (e) => recebe(e, false));
    c.addEventListener('patch', (e) => recebe(e, true));
    c.addEventListener('auth_revoked', () => { if (c === canal) caiu(); });
    c.addEventListener('cancel', () => { if (c === canal) conta().then((x) => caiu(!x), (e) => caiu(e.message === 'negado')); });   // conta excluída ou senha trocada
    c.onerror = () => { if (c === canal) caiu(); };
    clearTimeout(abrirCanal.t);
    abrirCanal.t = setTimeout(() => { abrirCanal(); if (seguido) abrirDoc(); }, Math.max(30000, Auth.validade() - 170000));   // antes de o crachá vencer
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
      if (!doc || !podeEditar(id)) continue;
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
        await pedir('PATCH', caminho(nome, id), corpo, '&print=silent');
        espera = 1000;
        if (comp.has(id)) avisarOutros(id);
      } catch (e) {
        const t = enviando.get(chave);
        if (t && transito) for (const k of transito.keys()) t.delete(k);
        if (e.message === 'negado') { if (arvoreDe(nome, id) || !visto.has(chave)) toast('O banco recusou uma mudança. Atualize a página; se continuar, avise o admin.'); continue; }   // excluído por outra pessoa: o aviso de exclusão resolve
        sujos.add(chave);
        if (e.message === 'sessao') return avisar('sessao');
        clearTimeout(timerEnvio); timerEnvio = setTimeout(enviar, espera); espera = Math.min(espera * 2, 30000);
        return;
      }
    }
    if (sujos.size) agendar();
  }

  /* Muda o convite dos outros participantes, para o navegador deles saber que há novidade */
  function avisarOutros(id) {
    const d = comp.get(id), corpo = {};
    for (const m of ['admin', ...Object.keys(d.quem || {})]) if (m !== mid) corpo[`${m}/convites/${id}`] = { '.sv': 'timestamp' };
    if (Object.keys(corpo).length) pedir('PATCH', 'die/pessoal', corpo, '&print=silent').catch(() => {});
    if (seguido !== id || !canalDoc) buscar(id).catch(() => {});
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
    const chave = nome + '/' + id, c = comp.get(id);
    if (c) await pedir('PATCH', 'die', Object.fromEntries([['comp/' + id, null], ...['admin', ...Object.keys(c.quem || {})].map((m) => [`pessoal/${m}/convites/${id}`, null])]), '&print=silent');
    else await pedir('DELETE', caminho(nome, id));
    sujos.delete(chave); visto.delete(chave); enviando.delete(chave);
    if (c) { comp.delete(id); if (seguido === id) acompanhar(null); aoMudarLista(); } else if (proprio[nome]) delete proprio[nome][id];
  }

  /* Só o admin: põe um documento no conteúdo compartilhado */
  async function criarCompartilhado(nome, doc, quem) {
    await subirImagens(doc);
    const d = { tipo: nome, criado: Date.now(), quem, corpo: JSON.parse(estavel(colecoes[nome].escrever(doc))) };
    await pedir('PATCH', 'die', { ['comp/' + doc.id]: d, ...convidar(doc.id, ['admin', ...Object.keys(quem)]) }, '&print=silent');
    convites[doc.id] ??= 0; guardarComp(doc.id, d); juntarChegadas(); aoMudarLista();
  }
  const convidar = (id, ms) => Object.fromEntries(ms.map((m) => [`pessoal/${m}/convites/${id}`, { '.sv': 'timestamp' }]));
  /* O que era só do admin passa a ser compartilhado, com o mesmo id: numa gravação só, sai de um lugar e entra no outro */
  async function mover(nome, id, quem) {
    if (!await esperar()) throw new Error('rede');
    const doc = colecoes[nome].pegar(id);
    await subirImagens(doc);
    const d = { tipo: nome, criado: Date.now(), quem, corpo: JSON.parse(estavel(colecoes[nome].escrever(doc))) };
    movendo.add(id); setTimeout(() => movendo.delete(id), 8000);
    await pedir('PATCH', 'die', { ['comp/' + id]: d, [`pessoal/${mid}/docs/${nome}/${id}`]: null, ...convidar(id, ['admin', ...Object.keys(quem)]) }, '&print=silent');
    convites[id] ??= 0; if (proprio[nome]) delete proprio[nome][id];
    movendo.delete(id); guardarComp(id, d); juntarChegadas(); aoMudarLista();
  }
  async function mudarPessoas(id, quem) {
    const antes = Object.keys(comp.get(id).quem || {}), corpo = { [`comp/${id}/quem`]: quem, ...convidar(id, Object.keys(quem)) };
    for (const m of antes) if (!quem[m]) corpo[`pessoal/${m}/convites/${id}`] = null;
    await pedir('PATCH', 'die', corpo, '&print=silent');
    if (comp.has(id)) comp.get(id).quem = quem;
    aoMudarLista();
  }
  const compartilhados = () => [...comp].map(([id, d]) => ({ id, ...d })).sort((a, b) => b.criado - a.criado);

  /* Só o admin: o que um membro criou para si. Fica fora da sincronização. */
  async function verDe(m) {
    const docs = await pedir('GET', `die/pessoal/${m}/docs`) || {}, r = [];
    for (const nome of ['investigacoes', 'relatorios', 'mapas']) for (const [id, a] of Object.entries(docs[nome] || {})) { const doc = colecoes[nome].ler(id, a); if (doc) r.push({ id, tipo: nome, doc }); }
    return r;
  }

  /* Link público de um relatório: fica com quem criou */
  async function guardarLink(id, p) { await pedir(p ? 'PUT' : 'DELETE', `die/pessoal/${mid}/links/${id}`, p || undefined); if (p) links[id] = p; else delete links[id]; }

  /* ---------- contas ---------- */
  async function conta() {
    const s = Auth.current();
    if (s.admin) return { mid: 'admin', cargo: 'admin' };
    const m = await pedir('GET', 'die/uids/' + s.uid), c = m && await pedir('GET', 'die/contas/' + m);
    return c ? { mid: m, cargo: c.cargo } : null;
  }
  const contas = async () => Object.entries(await pedir('GET', 'die/contas') || {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.usuario.localeCompare(b.usuario));
  async function criarConta(usuario, senha, cargo) {
    if (usuario === 'admin' || await Auth.emailDe(usuario)) throw new Error('existe');
    const a = await Auth.criarAcesso(senha), m = 'm' + hex(crypto.getRandomValues(new Uint8Array(8)));
    await pedir('PATCH', 'die', { [`contas/${m}`]: { usuario, cargo, criado: Date.now(), uid: a.uid }, [`logins/${usuario}`]: a.email, [`uids/${a.uid}`]: m }, '&print=silent');
  }
  async function trocarSenha(c, senha) {
    const a = await Auth.criarAcesso(senha);
    await pedir('PATCH', 'die', { [`contas/${c.id}/uid`]: a.uid, [`logins/${c.usuario}`]: a.email, [`uids/${a.uid}`]: c.id, [`uids/${c.uid}`]: null, [`pessoal/${c.id}/aviso`]: Date.now() }, '&print=silent');
  }
  const mudarCargo = (c, cargo) => pedir('PATCH', 'die', { [`contas/${c.id}/cargo`]: cargo, [`pessoal/${c.id}/aviso`]: Date.now() }, '&print=silent');
  /* O acesso acaba na hora; o que a pessoa criou continua guardado e o admin ainda consegue ver */
  async function excluirConta(c) {
    const corpo = { [`contas/${c.id}/excluida`]: true, [`logins/${c.usuario}`]: null, [`uids/${c.uid}`]: null, [`pessoal/${c.id}/aviso`]: Date.now() };
    for (const d of compartilhados()) if (d.quem[c.id]) { corpo[`comp/${d.id}/quem/${c.id}`] = null; corpo[`pessoal/${c.id}/convites/${d.id}`] = null; }
    await pedir('PATCH', 'die', corpo, '&print=silent');
    for (const d of comp.values()) delete d.quem[c.id];
    aoMudarLista();
  }

  /* ---------- entrada ---------- */
  /* Até 29/12/2026 tudo ficava em equipe/docs, igual para admin e membrodie. Na primeira entrada do admin, isso vira
     conteúdo compartilhado com membrodie. O original em equipe/docs não é apagado. */
  async function migrar() {
    const docs = await pedir('GET', 'equipe/docs') || {}, uid = 'H4M1nfpv8NdP2ZFh16YhVCuKHnD3', agora = Date.now(), corpo = { pronto: agora };
    let n = 0;
    corpo['contas/membrodie'] = { usuario: 'membrodie', cargo: 'membro', criado: agora, uid };
    corpo['logins/membrodie'] = 'membrodie@die-operacional.example.com'; corpo[`uids/${uid}`] = 'membrodie';
    for (const tipo of ['investigacoes', 'relatorios']) for (const [id, { partilha, ...d }] of Object.entries(docs[tipo] || {})) {
      corpo['comp/' + id] = { tipo, criado: d.criado || agora - n++, quem: { membrodie: true }, corpo: d };
      Object.assign(corpo, convidar(id, ['admin', 'membrodie']));
      if (partilha) corpo[`pessoal/admin/links/${id}`] = partilha;
    }
    for (const [id, i] of Object.entries(docs.icones || {})) corpo[`pessoal/admin/docs/icones/${id}`] = i;
    await pedir('PATCH', 'die', corpo, '&print=silent');
  }
  /* Devolve a conta de quem entrou, ou null se ela não existe mais. Erro "espera": o admin ainda não entrou no formato novo */
  async function entrar(aoMudar, listaMudou) {
    avisar = aoMudar; aoMudarLista = listaMudou;
    await abrirCofre();
    if (await pedir('GET', 'die/pronto') == null) { if (!Auth.current().admin) throw new Error('espera'); await migrar(); }
    const c = await conta();
    mid = c?.mid;
    return c;
  }
  async function ligar() {
    await new Promise((ok) => { primeira = ok; abrirCanal(); });
    // os compartilhados chegam antes de a tela abrir
    const fila = Object.keys(convites);
    for (const t of marcada.values()) clearTimeout(t);
    marcada.clear();
    await Promise.all(Array.from({ length: 6 }, async () => { for (let id; (id = fila.pop());) await buscar(id).catch(() => {}); }));
  }

  return { colecoes, entrar, ligar, salvar, enviar, esperar, excluir, resolver, pendente, espaco, podeEditar, acompanhar, criarCompartilhado, mover, mudarPessoas, compartilhados,
    comp: (id) => comp.get(id), link: (id) => links[id], guardarLink, verDe, marcarDeOutro: (id) => deOutro.add(id), contas, criarConta, trocarSenha, mudarCargo, excluirConta,
    pedir, conta,
    lerLink: (id) => pedir('GET', `die/pessoal/${mid}/links/${id}`),
    ligado: () => ligado, estavel, emLista, emObjeto, refDe, comImagem, REF };
})();
