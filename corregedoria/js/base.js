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
  if (metodo !== 'GET') Vivo.marcar();
  let r;
  try { r = await fetch(`${BANCO}/corregedoria${onde ? '/' + onde : ''}.json${t}`, { method: metodo, cache: 'no-store', body: corpo === undefined ? undefined : JSON.stringify(corpo) }); }
  catch { throw new Error('rede'); }
  if (r.ok) return r.json();
  throw new Error(r.status === 401 || r.status === 403 ? 'negado' : 'servidor');
}

/* Listas ao vivo: o banco avisa cada mudança por um canal (EventSource), e só o que mudou é baixado.
   O plano grátis aceita 100 canais ao mesmo tempo: só ficam abertos os da tela em uso, e a aba escondida por 1 minuto fecha os dela. */
const Vivo = (() => {
  const fontes = new Map();   // onde -> { dados, es, pronta, espera, timer }
  let aoMudar = () => {}, aoCair = () => {}, n = 0, marca = 0, dormindo = false, sono, queda;
  function por(o, [k, ...resto], v) {
    if (k === undefined) return v;
    const b = { ...(o && typeof o === 'object' ? o : {}) }, x = por(b[k], resto, v);
    if (x == null || (typeof x === 'object' && !Object.keys(x).length)) delete b[k]; else b[k] = x;
    return Object.keys(b).length ? b : null;   // o banco não guarda vazios
  }
  const sinal = () => { const ruim = !dormindo && [...fontes.values()].some((f) => f.caiu); clearTimeout(queda); if (ruim) queda = setTimeout(() => aoCair(true), 5000); else aoCair(false); };
  function chegou(f, dados) { const antes = JSON.stringify(f.dados), novo = f.carregou; f.dados = dados; f.carregou = true; f.ok(); if (novo && JSON.stringify(dados) !== antes) { n++; aoMudar(); } }
  async function ligar(onde, f) {
    clearTimeout(f.timer);
    const cai = (es) => {
      if (f.es !== es || fontes.get(onde) !== f || dormindo) return;
      es?.close(); f.es = null; f.caiu = true; sinal();
      f.timer = setTimeout(() => ligar(onde, f), f.espera); f.espera = Math.min(f.espera * 2, 30000);
      // sem canal logo na abertura: busca uma vez, do jeito comum, para a tela não ficar esperando
      if (!f.carregou) pedir('GET', onde).then((d) => { if (!f.carregou) chegou(f, d); }, f.erro);
    };
    let t;
    try { t = await Auth.token(); } catch (e) { if (e.message === 'sessao') f.erro(e); return cai(f.es); }
    if (fontes.get(onde) !== f || dormindo || f.es) return;
    const es = f.es = new EventSource(`${BANCO}/corregedoria/${onde}.json?auth=${t}`);
    const recebe = (e, juntar) => {
      if (f.es !== es) return;
      const { path, data } = JSON.parse(e.data), p = path.split('/').filter(Boolean);
      let d = f.dados;
      if (juntar) for (const [k, v] of Object.entries(data)) d = por(d, [...p, ...k.split('/')], v); else d = por(d, p, data);
      f.espera = 1000; f.caiu = false; sinal(); chegou(f, d);
    };
    es.addEventListener('put', (e) => recebe(e, false)); es.addEventListener('patch', (e) => recebe(e, true));
    for (const x of ['auth_revoked', 'cancel', 'error']) es.addEventListener(x, () => cai(es));
  }
  const desligar = (f) => { clearTimeout(f.timer); f.es?.close(); f.es = null; };
  /* Diz quais listas a tela usa: abre as que faltam e fecha as outras */
  function usar(quais) {
    for (const [onde, f] of fontes) if (!quais.includes(onde)) { fontes.delete(onde); desligar(f); }
    for (const onde of quais) if (!fontes.has(onde)) {
      const f = { dados: null, espera: 1000 }; f.pronta = new Promise((ok, no) => { f.ok = ok; f.erro = no; }); f.pronta.catch(() => {});
      fontes.set(onde, f); ligar(onde, f);
    }
    sinal();
  }
  document.addEventListener('visibilitychange', () => {
    clearTimeout(sono);
    if (document.hidden) sono = setTimeout(() => { dormindo = true; fontes.forEach(desligar); sinal(); }, 60000);
    else if (dormindo) { dormindo = false; fontes.forEach((f, onde) => { f.espera = 1000; ligar(onde, f); }); }
  });
  addEventListener('online', () => { if (!dormindo) fontes.forEach((f, onde) => { if (!f.es) { f.espera = 1000; ligar(onde, f); } }); });
  return {
    usar, agora: (onde) => fontes.get(onde)?.dados ?? null,
    async ler(onde) { const f = fontes.get(onde); await f.pronta; return f.dados; },
    marcar() { marca = n; },
    /* Depois de gravar, espera o aviso do banco, para a tela já sair com a mudança */
    async mudou() { for (let i = 0; i < 30 && n === marca; i++) await new Promise((ok) => setTimeout(ok, 50)); },
    ouvir(mudar, cair) { aoMudar = mudar; aoCair = cair; },
  };
})();
const mensagem = (e) => ({ negado: 'O banco recusou. Atualize a página e tente de novo.', sessao: 'Sua sessão terminou. Entre de novo.', muitas: 'Muitas tentativas. Espere um pouco e tente de novo.' })[e.message] || SEM_BANCO;

let toastT;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 4000); }
async function copiar(t, aviso = 'Copiado.') { try { await navigator.clipboard.writeText(t); toast(aviso); } catch { toast('O navegador não deixou copiar.'); } }
