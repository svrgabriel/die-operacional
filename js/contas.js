/* Contas: só o admin entra aqui. Cria membros, alunos e militares, troca senhas, muda o tipo e exclui. */
const Contas = (() => {
  const CARGOS = { membro: 'Membro', aluno: 'Aluno', militar: 'Militar' };
  const MUDA = { membro: 'passa a criar conteúdo próprio e a editar o compartilhado em que foi adicionada.', aluno: 'passa a só visualizar o conteúdo compartilhado em que foi adicionada. O que ela criou continua guardado.', militar: 'passa a acessar só a página Registrar QRA. O que ela criou continua guardado.' };
  const senhaCurta = 'A senha precisa ter pelo menos 6 caracteres.';
  async function abrir() {
    $('contasLista').replaceChildren(el('p', '', 'Carregando...'));
    let cs;
    try { cs = await Equipe.contas(); } catch { return $('contasLista').replaceChildren(el('p', 'error', SEM_BANCO)); }
    if (area !== 'contas') return;
    const linha = (nome, detalhe, ...acoes) => { const l = el('div', 'conta'), a = el('div', 'conta-acoes'); a.append(...acoes); const t = el('div'); t.append(el('strong', '', nome), el('span', '', detalhe)); l.append(t, a); return l; };
    const botao = (t, fn, cls = '') => { const b = el('button', 'btn ' + cls, t); b.type = 'button'; b.onclick = fn; return b; };
    const feito = async (b, fn, aviso) => { b.disabled = true; try { await fn(); toast(aviso); } catch (e) { console.error(e); toast(SEM_BANCO); } abrir(); };
    $('contasLista').replaceChildren(
      linha('admin', 'Admin', botao('Trocar senha', minhaSenha)),
      ...cs.map((c) => {
        if (c.excluida) return linha(c.usuario, 'Conta excluída', ...(c.cargo === 'membro' ? [botao('Ver conteúdo', () => Conteudo.verMembro(c))] : []));
        return linha(c.usuario, CARGOS[c.cargo],
          ...(c.cargo === 'membro' ? [botao('Ver conteúdo', () => Conteudo.verMembro(c))] : []),
          botao('Trocar senha', async (e) => {
            const r = await ask({ title: `Nova senha de ${c.usuario}`, text: 'Quem estiver usando a conta precisa entrar de novo.', fields: [{ id: 'senha', label: 'Nova senha', type: 'password' }], ok: 'Trocar' });
            if (!r) return;
            if (r.senha.length < 6) return toast(senhaCurta);
            feito(e.target, () => Equipe.trocarSenha(c, r.senha), `Senha de ${c.usuario} trocada.`);
          }),
          ...Object.keys(CARGOS).filter((k) => k !== c.cargo).map((k) => botao('Tornar ' + k, async (e) => {
            if (await ask({ title: `Tornar ${c.usuario} ${k}?`, text: 'A conta ' + MUDA[k], ok: 'Mudar' }))
              feito(e.target, () => Equipe.mudarCargo(c, k), `${c.usuario} agora é ${k}.`);
          })),
          botao('Excluir', async (e) => {
            if (await ask({ title: `Excluir a conta ${c.usuario}?`, text: 'A pessoa perde o acesso na hora. O que ela criou continua guardado e você ainda consegue ver.', ok: 'Excluir', danger: true }))
              feito(e.target, () => Equipe.excluirConta(c), `Conta ${c.usuario} excluída.`);
          }, 'danger'));
      }));
  }
  async function minhaSenha() {
    const r = await ask({ title: 'Trocar a senha do admin', fields: [{ id: 'atual', label: 'Senha atual', type: 'password' }, { id: 'nova', label: 'Nova senha', type: 'password' }], ok: 'Trocar' });
    if (!r) return;
    if (r.nova.length < 6) return toast(senhaCurta);
    try { await Auth.trocarMinha(r.atual, r.nova); toast('Senha do admin trocada.'); } catch (e) { toast(e.message === 'senha' ? 'A senha atual está errada.' : 'Não foi possível trocar a senha. Tente de novo.'); }
  }
  function iniciar() {
    $('contaForm').onsubmit = async (e) => {
      e.preventDefault();
      const b = $('contaCriar'), u = $('contaUser').value.trim().toLowerCase(), s = $('contaSenha').value.trim(), erro = (t) => { $('contaErro').textContent = t; };
      if (b.disabled) return;
      erro('');
      if (!Auth.USUARIO.test(u)) return erro('No usuário, use de 3 a 20 letras sem acento, números, hífen ou sublinhado, sem espaço.');
      if (s.length < 6) return erro(senhaCurta);
      b.disabled = true;
      try {
        await Equipe.criarConta(u, s, $('contaForm').elements.cargo.value);
        $('contaUser').value = $('contaSenha').value = ''; toast(`Conta ${u} criada.`); abrir(); $('contaUser').focus();
      } catch (x) { console.error(x); erro(x.message === 'existe' ? 'Já existe uma conta com esse usuário.' : x.message === 'muitas' || /TOO_MANY/.test(x.message) ? 'O Firebase limitou a criação por agora. Espere um pouco e tente de novo.' : x.message === 'negado' ? 'O banco recusou. Confira se as regras do Firebase estão atualizadas.' : SEM_BANCO); }
      b.disabled = false;
    };
  }
  return { abrir, iniciar };
})();
