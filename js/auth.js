/* Contas locais (localStorage). Aqui ficam só o sal e o hash (PBKDF2) de cada senha, nunca a senha.
   Para trocar uma senha neste navegador, entre como admin e use o botão "Contas". */
const CONTAS_INICIAIS = {
  admin: {
    cargo: 'admin',
    sal: '32c178ecb0c3eba2bf0cd096b6a98ec7',
    hash: '5a02f46274f0707faf2196f5a06fb33e64ed2f13a68410a74cb09f89c7f93124',
  },
  membrodie: {
    cargo: 'membro',
    sal: '39932dfbf48973077fbb7d43994c351a',
    hash: '10be54ba3180eaa93bf7543422b6984e2c144cfd72b943442059a392cc279f44',
  },
};

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function hashSenha(senha, sal) {
  const salt = Uint8Array.from(sal.match(/../g), (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, key, 256)));
}

const Auth = {
  KEY: 'die.contas.v2',
  accounts() {
    localStorage.removeItem('die.contas');   // versão antiga, com senha em texto puro
    try {
      const a = JSON.parse(localStorage.getItem(this.KEY));
      if (a?.admin?.hash && a?.membrodie?.hash) return a;
    } catch { /* cadastro corrompido: recria abaixo */ }
    localStorage.setItem(this.KEY, JSON.stringify(CONTAS_INICIAIS));
    return structuredClone(CONTAS_INICIAIS);
  },
  async login(user, pass) {
    user = user.trim().toLowerCase();
    const all = this.accounts();
    if (!Object.hasOwn(all, user) || await hashSenha(pass, all[user].sal) !== all[user].hash) return false;
    sessionStorage.setItem('die.sessao', user);
    return true;
  },
  logout() { sessionStorage.removeItem('die.sessao'); },
  current() {
    const u = sessionStorage.getItem('die.sessao');
    const all = this.accounts();
    return u && Object.hasOwn(all, u) ? { user: u, admin: all[u].cargo === 'admin' } : null;
  },
  async setPassword(user, pass) {
    const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashSenha(pass, sal);
    const all = this.accounts();
    Object.assign(all[user], { sal, hash });
    localStorage.setItem(this.KEY, JSON.stringify(all));
  },
};
