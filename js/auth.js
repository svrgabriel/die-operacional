/* Contas locais (localStorage).
   Para mudar as senhas iniciais, edite aqui ANTES do primeiro acesso.
   Depois disso, o admin troca pelo botão "Contas". */
const CONTAS_INICIAIS = {
  admin:     { senha: 'bope123', cargo: 'admin'  },
  membrodie: { senha: 'die123',  cargo: 'membro' },
};

const Auth = {
  KEY: 'die.contas',
  accounts() {
    try {
      const a = JSON.parse(localStorage.getItem(this.KEY));
      if (a && a.admin && a.membrodie) return a;
    } catch { /* cadastro corrompido: recria abaixo */ }
    localStorage.setItem(this.KEY, JSON.stringify(CONTAS_INICIAIS));
    return structuredClone(CONTAS_INICIAIS);
  },
  login(user, pass) {
    user = user.trim().toLowerCase();
    const all = this.accounts();
    if (!Object.hasOwn(all, user) || all[user].senha !== pass) return false;
    sessionStorage.setItem('die.sessao', user);
    return true;
  },
  logout() { sessionStorage.removeItem('die.sessao'); },
  current() {
    const u = sessionStorage.getItem('die.sessao');
    const all = this.accounts();
    return u && Object.hasOwn(all, u) ? { user: u, admin: all[u].cargo === 'admin' } : null;
  },
  setPassword(user, pass) {
    const all = this.accounts();
    all[user].senha = pass;
    localStorage.setItem(this.KEY, JSON.stringify(all));
  },
};
