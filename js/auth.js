/* Contas no Firebase Authentication. As senhas ficam só lá, nunca no site nem no repositório.
   Cada usuário do site é um e-mail fictício (example.com não recebe mensagens). */
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

const Auth = {
  CONTAS: { admin: 'admin@die-operacional.example.com', membrodie: 'membrodie@die-operacional.example.com' },
  KEY: 'die.sessao.v2',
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
  guardar(user, id, refresh, segundos) { sessionStorage.setItem(this.KEY, JSON.stringify({ user, id, refresh, ate: Date.now() + segundos * 1000 })); },
  entrar(user, senha) { return this.pedir('identitytoolkit.googleapis.com/v1/accounts:signInWithPassword', { email: this.CONTAS[user], password: senha, returnSecureToken: true }); },
  /* true: entrou; false: usuário ou senha errados */
  async login(user, pass) {
    user = user.trim().toLowerCase();
    if (!Object.hasOwn(this.CONTAS, user)) return false;
    try { const r = await this.entrar(user, pass); this.guardar(user, r.idToken, r.refreshToken, +r.expiresIn); return true; }
    catch (e) { if (e.message === 'senha') return false; throw e; }
  },
  logout() { sessionStorage.removeItem(this.KEY); },
  current() {
    const s = this.sessao();
    return s && Object.hasOwn(this.CONTAS, s.user) ? { user: s.user, admin: s.user === 'admin' } : null;
  },
  /* Crachá usado no banco. Vale uma hora e é renovado antes de vencer. */
  renovando: null,
  async token(forcar) {
    const s = this.sessao();
    if (!s) throw new Error('sessao');
    if (!forcar && s.ate - Date.now() > 180000) return s.id;
    this.renovando ||= this.pedir('securetoken.googleapis.com/v1/token', { grant_type: 'refresh_token', refresh_token: s.refresh })
      .then((r) => { if (this.sessao()) this.guardar(s.user, r.id_token, r.refresh_token, +r.expires_in); return r.id_token; }).finally(() => { this.renovando = null; });
    return this.renovando;
  },
  validade() { return (this.sessao()?.ate || 0) - Date.now(); },
  async setPassword(user, atual, nova) {
    const e = await this.entrar(user, atual);
    const r = await this.pedir('identitytoolkit.googleapis.com/v1/accounts:update', { idToken: e.idToken, password: nova, returnSecureToken: true });
    if (this.sessao()?.user === user) this.guardar(user, r.idToken, r.refreshToken, +r.expiresIn);
  },
};
