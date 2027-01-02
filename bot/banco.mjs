/* Login e acesso ao banco, em corregedoria/. O bot entra com a conta "bot", criada pelo admin no site da Corregedoria:
   as regras do banco limitam o que ela pode fazer, e nada da DIE fica ao alcance dela. */
const BANCO = process.env.BANCO_TESTE || 'https://die-bope-default-rtdb.firebaseio.com';
const CONTAS = process.env.CONTAS_TESTE || 'https://';
const CHAVE_API = 'AIzaSyBFqii6PwFRqeFBI0A3V-iMzjZ-vcPYM2M';   // pública, a mesma dos sites
const USUARIO = 'bot';
export const AGORA = { '.sv': 'timestamp' };

let sessao, entrando;
async function conta(caminho, corpo) {
  const r = await fetch(`${CONTAS}${caminho}?key=${CHAVE_API}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`login recusado: ${j.error?.message || r.status}`);
  return j;
}
async function entrar() {
  const r = await fetch(`${BANCO}/corregedoria/logins/${USUARIO}.json`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`o banco respondeu ${r.status} ao procurar a conta "${USUARIO}"`);
  const email = await r.json();
  if (!email) throw new Error(`falta criar a conta "${USUARIO}" no site da Corregedoria, com acesso de corregedor`);
  const j = await conta('identitytoolkit.googleapis.com/v1/accounts:signInWithPassword', { email, password: process.env.BOT_SENHA.trim(), returnSecureToken: true });
  sessao = { token: j.idToken, ate: Date.now() + j.expiresIn * 1000 };
}
async function token() {
  if (!sessao || sessao.ate - Date.now() < 180000) await (entrando ||= entrar().finally(() => { entrando = null; }));
  return sessao.token;
}

async function pedir(metodo, onde, corpo, denovo = true) {
  const r = await fetch(`${BANCO}/corregedoria${onde && '/' + onde}.json?auth=${await token()}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(20000) });
  if (r.ok) return r.json();
  if (r.status === 401 && denovo) { sessao = null; return pedir(metodo, onde, corpo, false); }   // senha trocada ou acesso vencido
  throw new Error(`o banco recusou ${metodo} ${onde || Object.keys(corpo).join(', ')} (${r.status})`);
}
export const ler = (onde) => pedir('GET', onde);
export const gravar = (onde, corpo) => pedir('PUT', onde, corpo);
/* Vários lugares de uma vez: ou grava tudo, ou nada */
export const mudar = (lugares) => pedir('PATCH', '', lugares);
/* Recebe cada mudança de um lugar na hora em que acontece, por um canal que fica aberto. Se cair, abre de novo. */
export async function ouvir(onde, fn) {
  for (let espera = 1000; ; espera = Math.min(espera * 2, 60000)) {
    const corta = new AbortController(); let vigia;
    const vivo = () => { clearTimeout(vigia); vigia = setTimeout(() => corta.abort(), 90000); };   // o banco dá sinal a cada 30 segundos
    try {
      vivo();
      const r = await fetch(`${BANCO}/corregedoria/${onde}.json?auth=${await token()}`, { headers: { Accept: 'text/event-stream' }, signal: corta.signal });
      if (!r.ok) { if (r.status === 401) sessao = null; throw new Error(`o banco respondeu ${r.status}`); }
      let resto = '';
      for await (const t of r.body.pipeThrough(new TextDecoderStream())) {
        vivo(); const blocos = (resto + t).split('\n\n'); resto = blocos.pop();
        for (const b of blocos) {
          const tipo = b.match(/^event: (.*)$/m)?.[1], dados = b.match(/^data: (.*)$/m)?.[1];
          if (tipo === 'auth_revoked' || tipo === 'cancel') { sessao = null; throw new Error(tipo); }
          if (tipo === 'put') { espera = 500; const { path, data } = JSON.parse(dados); fn(path, data); }
        }
      }
    } catch (e) { if (espera > 4000) console.error(`canal de ${onde}:`, e.message); }
    clearTimeout(vigia); corta.abort();
    await new Promise((ok) => setTimeout(ok, espera));
  }
}
