/* Lê a chave da conta de serviço no secret FIREBASE_CHAVE do GitHub e troca por um acesso temporário.
   Sem dependências, para a chave não passar por código de terceiros. */
import { createSign } from 'node:crypto';

export const PROJETO = 'die-bope';

export function parar(texto) {
  console.log(`::error::${texto}`);
  process.exit(1);
}

function lerChave() {
  const texto = (process.env.FIREBASE_CHAVE || '').trim();
  if (!texto) parar('Falta o secret FIREBASE_CHAVE em Settings > Secrets and variables > Actions.');
  let chave;
  // O erro do JSON.parse repete parte do texto; não pode ir para o log, que é público.
  try { chave = JSON.parse(texto); } catch { parar('O secret FIREBASE_CHAVE está incompleto. Cole o conteúdo inteiro do arquivo .json, da primeira { até a última }.'); }
  if (chave?.type !== 'service_account' || !chave.private_key || !chave.client_email) {
    parar('O secret FIREBASE_CHAVE não é uma chave de conta de serviço do Firebase.');
  }
  if (chave.project_id !== PROJETO) parar(`A chave é de outro projeto do Firebase. Gere a chave no projeto ${PROJETO}.`);
  return chave;
}

export async function pedirToken(escopo) {
  const chave = lerChave();
  const parte = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const corpo = parte({ alg: 'RS256', typ: 'JWT' }) + '.' + parte({
    iss: chave.client_email,
    scope: escopo,
    aud: chave.token_uri,
    iat: agora,
    exp: agora + 600,
  });
  let assinatura;
  try { assinatura = createSign('RSA-SHA256').update(corpo).sign(chave.private_key, 'base64url'); } catch { parar('O secret FIREBASE_CHAVE está com a chave cortada. Cole o conteúdo inteiro do arquivo .json de novo.'); }
  const r = await fetch(chave.token_uri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${corpo}.${assinatura}` }),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok || !dados.access_token) parar(`O Google recusou a chave (${r.status} ${dados.error || ''}). Se ela foi apagada no Firebase, gere outra e troque o secret.`);
  return dados.access_token;
}
