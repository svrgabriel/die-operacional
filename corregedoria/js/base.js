/* Acesso ao banco, login e utilidades. O projeto do Firebase é o mesmo da DIE; os dados daqui ficam em corregedoria/.
   Nada neste arquivo é segredo: quem protege os dados são o login e as regras (firebase-regras.json). */
const BANCO = 'https://die-bope-default-rtdb.firebaseio.com';
const CHAVE_API = 'AIzaSyBFqii6PwFRqeFBI0A3V-iMzjZ-vcPYM2M';
const CONTAS_EM = 'https://';   // trocado só nos testes, para usar o simulador
const AGORA = { '.sv': 'timestamp' };
const DIA = 86400000, HORA = 3600000;
const MIN_AUSENCIA = 3;          // dias
const PRAZO_AUSENCIA = 12 * HORA; // sem resposta nesse prazo, a ausência vale como aprovada
const SEM_BANCO = 'Não foi possível falar com o banco. Confira a internet e tente de novo.';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, texto) => { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; };
const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const novoId = () => Date.now().toString(36) + hex(4);   // em ordem de criação
const lista = (o) => Object.entries(o || {}).map(([id, v]) => ({ ...v, id }));

const BR = { timeZone: 'America/Sao_Paulo' };
const dia = (t) => new Date(t).toLocaleDateString('pt-BR', BR);
const diaHora = (t) => new Date(t).toLocaleString('pt-BR', { ...BR, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
/* Datas sem hora (ausência) são guardadas como meia-noite UTC do dia escolhido */
const diaUTC = (t) => new Date(t).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const hojeUTC = () => Date.parse(new Date(Date.now() - 3 * HORA).toISOString().slice(0, 10));
const isoDe = (t) => new Date(t).toISOString().slice(0, 10);
const duracao = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`; };
const apelidoCompleto = (posto, nome, rg) => `[${posto}] ${nome} [${rg}]`;

const Auth = {
  ADMIN: 'admin@die-operacional.example.com',   // o mesmo admin do site da DIE
  USUARIO: /^[a-z0-9_-]{3,20}$/,
  KEY: 'corregedoria.sessao',
  renovando: null,
  async pedir(url, corpo) {
    let r;
    try { r = await fetch(`${CONTAS_EM}${url}?key=${CHAVE_API}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }); }
    catch { throw new Error('rede'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const m = String(j.error?.message || '');
    throw new Error(/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND)/.test(m) ? 'senha' : /^TOO_MANY/.test(m) ? 'muitas'
      : /^(TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_NOT_FOUND|USER_DISABLED|MISSING_REFRESH_TOKEN)/.test(m) ? 'sessao' : 'servidor');
  },
  sessao() { try { return JSON.parse(sessionStorage.getItem(this.KEY)); } catch { return null; } },
  guardar(s) { sessionStorage.setItem(this.KEY, JSON.stringify(s)); },
  sair() { sessionStorage.removeItem(this.KEY); },
  async emailDe(usuario) {
    if (usuario === 'admin') return this.ADMIN;
    return pedir('GET', 'logins/' + usuario, undefined, true);
  },
  /* true: entrou; false: usuário ou senha errados */
  async entrar(usuario, senha) {
    usuario = usuario.trim().toLowerCase();
    if (!this.USUARIO.test(usuario)) return false;
    const email = await this.emailDe(usuario);
    if (!email) return false;
    try {
      const r = await this.pedir('identitytoolkit.googleapis.com/v1/accounts:signInWithPassword', { email, password: senha, returnSecureToken: true });
      this.guardar({ usuario, uid: r.localId, id: r.idToken, refresh: r.refreshToken, ate: Date.now() + r.expiresIn * 1000 });
      return true;
    } catch (e) { if (e.message === 'senha') return false; throw e; }
  },
  async token() {
    const s = this.sessao();
    if (!s) throw new Error('sessao');
    if (s.ate - Date.now() > 180000) return s.id;
    this.renovando ||= this.pedir('securetoken.googleapis.com/v1/token', { grant_type: 'refresh_token', refresh_token: s.refresh })
      .then((r) => { if (this.sessao()) this.guardar({ ...s, id: r.id_token, refresh: r.refresh_token, ate: Date.now() + r.expires_in * 1000 }); return r.id_token; })
      .finally(() => { this.renovando = null; });
    return this.renovando;
  },
  /* Acesso novo para uma conta. Não mexe na sessão do admin. */
  async criarAcesso(senha) {
    const email = `c${hex(10)}@corregedoria.example.com`;
    const r = await this.pedir('identitytoolkit.googleapis.com/v1/accounts:signUp', { email, password: senha, returnSecureToken: true });
    return { email, uid: r.localId };
  },
};

/* Lê ou grava em corregedoria/<onde> */
async function pedir(metodo, onde, corpo, semLogin) {
  const t = semLogin ? '' : '?auth=' + await Auth.token();
  let r;
  try { r = await fetch(`${BANCO}/corregedoria${onde ? '/' + onde : ''}.json${t}`, { method: metodo, cache: 'no-store', body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
  catch { throw new Error('rede'); }
  if (r.ok) return r.json();
  throw new Error(r.status === 401 || r.status === 403 ? 'negado' : 'servidor');
}
const mensagem = (e) => ({ negado: 'O banco recusou. Atualize a página e tente de novo.', sessao: 'Sua sessão terminou. Entre de novo.', muitas: 'Muitas tentativas. Espere um pouco e tente de novo.' })[e.message] || SEM_BANCO;

let toastT;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 4000); }
async function copiar(t, aviso = 'Copiado.') { try { await navigator.clipboard.writeText(t); toast(aviso); } catch { toast('O navegador não deixou copiar.'); } }
