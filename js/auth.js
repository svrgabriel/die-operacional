/* Contas no Firebase Authentication. As senhas ficam só lá, nunca no site nem no repositório.
   Para o Firebase cada conta é um e-mail fictício (example.com não recebe mensagens). O admin tem e-mail fixo; os outros,
   um e-mail sorteado, anotado em die/logins/<usuario>. Trocar a senha de alguém é criar outro acesso para a mesma conta,
   e assim o admin não precisa saber a senha antiga. */
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const Auth = {
  ADMIN: 'admin@die-operacional.example.com',
  USUARIO: /^[a-z0-9_-]{3,20}$/,
  KEY: 'die.sessao.v3',
  async pedir(url, corpo) {
    let r;
    try { r = await fetch(`${CONTAS_EM}${url}?key=${CHAVE_API}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); }
    catch { throw new Error('rede'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const m = String(j.error?.message || '');
    throw new Error(/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND)/.test(m) ? 'senha' : /^TOO_MANY/.test(m) ? 'muitas'
      : /^(TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_NOT_FOUND|USER_DISABLED|MISSING_REFRESH_TOKEN)/.test(m) ? 'sessao' : 'servidor ' + m);
  },
  sessao() { try { return JSON.parse(sessionStorage.getItem(this.KEY)); } catch { return null; } },
  guardar(s) { sessionStorage.setItem(this.KEY, JSON.stringify(s)); },
  entrar(email, senha) { return this.pedir('identitytoolkit.googleapis.com/v1/accounts:signInWithPassword', { email, password: senha, returnSecureToken: true }); },
  async emailDe(user) {
    if (user === 'admin') return this.ADMIN;
    let r;
    try { r = await fetch(`${BANCO}/die/logins/${user}.json`, { cache: 'no-store' }); } catch { throw new Error('rede'); }
    return (r.ok && await r.json()) || (user === 'membrodie' && !r.ok ? 'membrodie@die-operacional.example.com' : null);
  },
  /* true: entrou; false: usuário ou senha errados */
  async login(user, pass) {
    user = user.trim().toLowerCase();
    if (!this.USUARIO.test(user)) return false;
    const email = await this.emailDe(user);
    if (!email) return false;
    try {
      const r = await this.entrar(email, pass);
      this.guardar({ user, uid: r.localId, id: r.idToken, refresh: r.refreshToken, ate: Date.now() + r.expiresIn * 1000 });
      return true;
    } catch (e) { if (e.message === 'senha') return false; throw e; }
  },
  logout() { sessionStorage.removeItem(this.KEY); },
  current() { const s = this.sessao(); return s ? { user: s.user, uid: s.uid, admin: s.user === 'admin' } : null; },
  /* Crachá usado no banco. Vale uma hora e é renovado antes de vencer. */
  renovando: null,
  async token(forcar) {
    const s = this.sessao();
    if (!s) throw new Error('sessao');
    if (!forcar && s.ate - Date.now() > 180000) return s.id;
    this.renovando ||= this.pedir('securetoken.googleapis.com/v1/token', { grant_type: 'refresh_token', refresh_token: s.refresh })
      .then((r) => { if (this.sessao()) this.guardar({ ...s, id: r.id_token, refresh: r.refresh_token, ate: Date.now() + r.expires_in * 1000 }); return r.id_token; }).finally(() => { this.renovando = null; });
    return this.renovando;
  },
  validade() { return (this.sessao()?.ate || 0) - Date.now(); },
  /* Acesso novo para um membro, aluno ou militar. Não mexe na sessão do admin. */
  async criarAcesso(senha) {
    const email = `c${hex(crypto.getRandomValues(new Uint8Array(10)))}@die-operacional.example.com`;
    const r = await this.pedir('identitytoolkit.googleapis.com/v1/accounts:signUp', { email, password: senha, returnSecureToken: true });
    return { email, uid: r.localId };
  },
  async trocarMinha(atual, nova) {   // só o admin usa: o e-mail dele é fixo
    const e = await this.entrar(this.ADMIN, atual);
    const r = await this.pedir('identitytoolkit.googleapis.com/v1/accounts:update', { idToken: e.idToken, password: nova, returnSecureToken: true });
    this.guardar({ ...this.sessao(), id: r.idToken, refresh: r.refreshToken, ate: Date.now() + r.expiresIn * 1000 });
  },
};
