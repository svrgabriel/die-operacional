/* Integrantes da DIE: a página inicial mostra a lista a qualquer visitante; o admin edita no Operacional.
   No banco (die/integrantes) cada grupo é um texto com um nome por linha. */
const Integrantes = (() => {
  const GRUPOS = { responsaveis: 'Responsáveis pela Divisão', membros: 'Membros da Divisão', alunos: 'Alunos da Divisão' };
  const PADRAO = { responsaveis: 'Subcomandante Tigrino\nPrimeiro Tenente Totoia', membros: '', alunos: '' };   // vale até o admin salvar pela primeira vez
  const nomes = (t) => t.split('\n').map((n) => n.trim()).filter(Boolean);
  async function ler() {
    const r = await fetch(`${BANCO}/die/integrantes.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error('banco ' + r.status);
    return await r.json() || PADRAO;
  }

  /* ---------- página inicial ---------- */
  async function mostrar(onde) {
    let lista;
    try { lista = await ler(); } catch (e) { console.warn('integrantes', e); }
    for (const g of Object.keys(GRUPOS)) {
      const itens = lista ? nomes(lista[g]) : ['Não foi possível carregar. Atualize a página.'];
      onde.querySelector(`[data-grupo=${g}]`).replaceChildren(...(itens.length ? itens : ['N/A']).map((n) => { const li = document.createElement('li'); li.textContent = n; if (!lista || !itens.length) li.className = 'vazio'; return li; }));
    }
  }

  /* ---------- Operacional, só o admin ---------- */
  const campo = (g) => $('int-' + g), valores = () => Object.fromEntries(Object.keys(GRUPOS).map((g) => [g, nomes(campo(g).value).join('\n')]));
  let salvo = null;   // o que está no banco; null enquanto não carregou
  const mudou = () => !!salvo && Object.keys(GRUPOS).some((g) => valores()[g] !== salvo[g]);
  const erro = (t) => { $('intErro').textContent = t; };
  async function abrir() {
    if (mudou()) return;   // não apaga o que está sendo escrito
    salvo = null; erro(''); $('intSalvar').disabled = true;
    for (const g of Object.keys(GRUPOS)) campo(g).disabled = true;
    try {
      const l = await ler();
      for (const g of Object.keys(GRUPOS)) { campo(g).value = l[g]; campo(g).disabled = false; }
      salvo = valores(); $('intSalvar').disabled = false;
    } catch (e) { console.error(e); erro('Não foi possível carregar a lista. Confira sua internet e abra esta página de novo.'); }
  }
  function iniciar() {
    $('intForm').onsubmit = async (e) => {
      e.preventDefault();
      const b = $('intSalvar'), v = valores();
      if (b.disabled) return;
      erro(''); b.disabled = true;
      try { await Equipe.pedir('PUT', 'die/integrantes', v); salvo = v; toast('Lista salva. A página inicial já mostra a versão nova.'); }
      catch (x) { console.error(x); erro(x.message === 'negado' ? 'O banco recusou a mudança. Confira se as regras do Firebase estão atualizadas.' : SEM_BANCO); }
      b.disabled = false;
    };
  }
  return { mostrar, abrir, iniciar, mudou };
})();
