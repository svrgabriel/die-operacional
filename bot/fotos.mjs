/* A foto de cada recruta. A tag aprovada (ou o /foto) gera um link só da pessoa para corregedoria/foto.html. Ela envia a foto por lá, sem conta,
   o responsável ou o comando confere, e só então o bot posta no canal das fotos.
   No banco: fotos/<discord> é a ficha, sem a imagem; fotosImg é a foto aprovada; fotosNova, a que está em conferência; fotosLink/<código> é o que a página lê;
   fotosEnvio/<código> é o que ela manda; fotosResponsaveis/<chave>, a lista para escolher. Em bot/fotos/<discord> fica o andamento. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { AGORA, ler, mudar, ouvir } from './banco.mjs';
import { admin, Aviso, campo, canal, chefe, citado, cliente, estado, ficha, formulario, privado, quemE, servidor, soChefe, temCargo, texto, trava } from './base.mjs';
import { APAGA_TAG, postar, trocar } from './pedidos.mjs';
import { DIA, hex, lerApelido } from './regras.mjs';

const SITE = 'https://corregedoria-bope.web.app/foto.html#';
const TAMANHO = 400000;   // letras da imagem em base64; o mesmo limite das regras do banco
const link = (ref) => `<${SITE}${ref.codigo}>`;
const linhaDe = (...bs) => [new ActionRowBuilder().addComponents(...bs)];
const botao = (id, nome, estilo) => new ButtonBuilder().setCustomId(id).setLabel(nome).setStyle(estilo);
const fila = (uid, fn) => trava('foto:' + uid, fn);
const apagarMsg = (m) => m && cliente.rest.delete(`/channels/${m.canal}/messages/${m.msg}`).catch((e) => { if (![10003, 10008].includes(e.code)) console.error('apagar mensagem da foto:', e.message); });
export const ligadas = () => !!estado.config.fotos?.length;

/* ---------- quem pode ser o responsável ---------- */
const ehResponsavel = (m) => !m.user.bot && temCargo(m, estado.config.responsavel?.length ? 'responsavel' : 'comando');
export const confere = (m) => chefe(m) || ehResponsavel(m);
let gravados;
/* De 30 em 30 segundos e antes de cada link. Quem não tem um link não sabe a chave, e por isso não lê a lista. */
export async function publicarResponsaveis() {
  const g = servidor(); if (!g?.available || !ligadas()) return;
  if (g.members.cache.size < g.memberCount) await g.members.fetch();
  if (!estado.chaveFotos) { const chave = hex(16); await mudar({ 'bot/chaveFotos': chave }); estado.chaveFotos = chave; }
  const l = Object.fromEntries(g.members.cache.filter(ehResponsavel).map((m) => [m.id, m.displayName])), t = estado.chaveFotos + JSON.stringify(l);
  if (t === gravados) return;
  await mudar({ [`fotosResponsaveis/${estado.chaveFotos}`]: l }); gravados = t;
}

/* ---------- o link ---------- */
async function guardar(uid, ref, lugares = {}) {
  await mudar({ [`bot/fotos/${uid}`]: ref, ...lugares });
  if (ref) estado.fotos[uid] = ref; else delete estado.fotos[uid];
}
/* Deixa o link da pessoa pronto para receber uma foto. Quem já tem foto fica com ela até a nova ser aprovada. */
async function abrir(m, { nome, rg }) {
  await publicarResponsaveis();
  const antes = estado.fotos[m.id], ficha = await ler('fotos/' + m.id);
  if (antes?.sit === 'analise') throw new Aviso(`A foto de <@${m.id}> já foi enviada e está esperando a conferência.`);
  const aberto = antes && antes.sit !== 'aprovada', codigo = aberto ? antes.codigo : hex(16), ref = { ...antes, codigo, sit: aberto ? antes.sit : 'pendente' };
  if (!ficha) ref.lembrar = Date.now() + DIA;
  await guardar(m.id, ref, {
    ...(antes && !aberto && { [`fotosLink/${antes.codigo}`]: null }),
    [`fotosLink/${codigo}/nome`]: nome, [`fotosLink/${codigo}/rg`]: rg, [`fotosLink/${codigo}/situacao`]: ref.sit, [`fotosLink/${codigo}/chave`]: estado.chaveFotos,
    [`fotos/${m.id}/nome`]: nome, [`fotos/${m.id}/rg`]: rg, [`fotos/${m.id}/discord`]: m.user.username, [`fotos/${m.id}/codigo`]: codigo,
    ...(!ficha && { [`fotos/${m.id}/situacao`]: 'pendente', [`fotos/${m.id}/criado`]: AGORA }),
  });
  return ref;
}
/* No privado. Com o privado fechado, marca a pessoa no canal das fotos, com um botão que mostra o link só para ela. */
async function entregar(uid, t) {
  const ref = estado.fotos[uid];
  if (await privado(uid, `### 📷 SUA FOTO\n${t}\n${link(ref)}\n\n*O link é só seu, não passe para ninguém.*`)) return true;
  try {
    const c = await canal('fotos'), velho = ref.aviso;
    const msg = await postar(c, { content: `### 📷 FOTO PENDENTE\n<@${uid}> ${t}\nSeu privado está fechado, então pegue o link pelo botão.`, components: linhaDe(botao('foto:link', 'Enviar minha foto', ButtonStyle.Primary)), allowedMentions: { users: [uid] } });
    await guardar(uid, { ...ref, aviso: { canal: c.id, msg: msg.id } }); await apagarMsg(velho);
  } catch (e) { console.error('link da foto:', e.message); }
  return false;
}
/* Ao aprovar a tag */
export const fotoDoRecruta = (m, quem) => ligadas() && fila(m.id, async () => { await abrir(m, quem); await entregar(m.id, 'Falta a sua foto de recruta. Envie por este link:'); }).catch((e) => console.error('foto do recruta:', e.message));

/* /foto: o próprio link ou, para o comando, pedir a foto de alguém */
async function dadosDe(m) {
  const d = lerApelido(m.displayName) || await ler('fotos/' + m.id);
  if (!d) throw new Aviso(`O apelido de <@${m.id}> no servidor precisa estar neste formato: \`[POSTO] Nome [RG]\`.`);
  return { nome: d.nome, rg: d.rg };
}
const daCorporacao = (m) => ['recruta', 'militar', 'comando', 'responsavel'].some((c) => temCargo(m, c)) || admin(m);
export async function foto(i) {
  await canal('fotos');
  const m = i.isButton?.() ? null : i.options.getMember('usuario');
  if (m && m.id !== i.user.id) return pedirFoto(i, m.id);
  if (!daCorporacao(i.member) && !estado.fotos[i.user.id]) throw new Aviso('Peça antes a sua tag, com `/tag`.');
  return fila(i.user.id, async () => `Envie a sua foto por este link, que é só seu:\n${link(await abrir(i.member, await dadosDe(i.member)))}`);
}
export async function pedirFoto(i, uid) {
  soChefe(i.member); await canal('fotos');
  const m = servidor().members.cache.get(uid);
  if (!m || m.user.bot || !daCorporacao(m)) throw new Aviso('Escolha uma pessoa do servidor com cargo na corporação.');
  return fila(uid, async () => {
    await abrir(m, await dadosDe(m));
    return await entregar(uid, 'O comando pediu a sua foto. Envie por este link:') ? `Pedido enviado no privado de <@${uid}>.` : `O privado de <@${uid}> está fechado. Marquei a pessoa em <#${estado.config.fotos[0]}>, com um botão para pegar o link.`;
  });
}

/* ---------- a foto chega ---------- */
function lerImagem(t) {
  const b = typeof t === 'string' && t.length <= TAMANHO && t.startsWith('data:image/jpeg;base64,') ? Buffer.from(t.slice(23), 'base64') : null;
  return b && b.length > 500 && b.readUInt16BE(0) === 0xffd8 ? b : null;
}
const anexo = (b) => [{ attachment: b, name: 'foto.jpg' }];
const dados = (f) => ficha(['Nome', f.nome], ['RG', f.rg], ['Responsável', `<@${f.responsavel}>`]);
async function postarConferencia(uid, f, imagem) {
  const c = await canal(estado.config.conferir?.length ? 'conferir' : 'tags');
  const msg = await postar(c, { content: `## 📷 FOTO PARA CONFERIR\n${ficha(['Enviada por', `<@${uid}>`])}\n${dados(f)}\n\nA foto só vai para <#${estado.config.fotos?.[0]}> depois de aprovada pelo responsável ou pelo comando.`, files: anexo(imagem),
    components: linhaDe(botao(`foto:ok:${uid}`, 'Aprovar e postar', ButtonStyle.Success), botao(`abrir:foto:${uid}`, 'Pedir outra foto', ButtonStyle.Danger)), allowedMentions: { users: [f.responsavel] } });
  await guardar(uid, { ...estado.fotos[uid], conferir: { canal: c.id, msg: msg.id } });
}
async function receber(codigo, d) {
  const uid = Object.keys(estado.fotos).find((u) => estado.fotos[u].codigo === codigo);
  if (!uid) return mudar({ [`fotosEnvio/${codigo}`]: null });
  return fila(uid, async () => {
    const ref = estado.fotos[uid];
    if (ref?.codigo !== codigo || !['pendente', 'refazer'].includes(ref.sit)) return mudar({ [`fotosEnvio/${codigo}`]: null });
    const imagem = lerImagem(d.imagem), r = /^\d{5,20}$/.test(d.responsavel) && await servidor().members.fetch(d.responsavel).catch((e) => { if (e.code === 10007) return null; throw e; });
    const problema = !imagem ? 'Não foi possível abrir a imagem. Envie de novo.' : !r || !ehResponsavel(r) ? 'O responsável escolhido não está mais na lista. Escolha outro e envie de novo.' : '';
    if (problema) {
      await guardar(uid, { ...ref, sit: 'refazer' }, { [`fotosEnvio/${codigo}`]: null, [`fotosLink/${codigo}/situacao`]: 'refazer', [`fotosLink/${codigo}/recado`]: problema });
      return void await entregar(uid, problema);
    }
    const { aviso, lembrar, conferir, ...resto } = ref, f = { ...await ler('fotos/' + uid), responsavel: r.id };
    await guardar(uid, { ...resto, sit: 'analise' }, {
      [`fotosEnvio/${codigo}`]: null, [`fotosNova/${uid}`]: 'data:image/jpeg;base64,' + imagem.toString('base64'),
      [`fotosLink/${codigo}/situacao`]: 'analise', [`fotosLink/${codigo}/recado`]: null,
      [`fotos/${uid}/situacao`]: 'analise', [`fotos/${uid}/enviado`]: AGORA, [`fotos/${uid}/responsavel`]: r.id, [`fotos/${uid}/responsavelNome`]: r.displayName, [`fotos/${uid}/recado`]: null, [`fotos/${uid}/por`]: null,
    });
    await apagarMsg(aviso);
    await postarConferencia(uid, f, imagem).catch((e) => console.error('conferência da foto:', e.message));   // conferirFotos tenta de novo, e o site já mostra
  });
}
export function atenderFotos() {
  ouvir('fotosEnvio', (caminho, v) => {
    const [codigo, resto] = caminho.split('/').filter(Boolean); if (resto || !v) return;
    for (const [c, d] of Object.entries(codigo ? { [codigo]: v } : v)) receber(c, d).catch((e) => console.error('foto recebida:', e));
  });
}

/* ---------- a conferência ---------- */
export const formOutraFoto = (i, uid) => formulario('foto-outra:' + uid, 'Pedir outra foto', [texto('recado', 'O que precisa mudar', { max: 200, longo: true, exemplo: 'De frente, com a boina e o colete' })]);
export const outraFoto = (i, uid) => responderFoto(i, uid, 'nao', campo(i, 'recado'));
export function responderFoto(i, uid, resposta, recado) {
  return fila(uid, async () => {
    const ref = Object.hasOwn(estado.fotos, uid) && estado.fotos[uid], f = ref && ref.sit === 'analise' && await ler('fotos/' + uid);
    if (!f) throw new Aviso('Esta foto já foi respondida ou apagada.');
    if (!chefe(i.member) && i.user.id !== f.responsavel) throw new Aviso('Só o responsável escolhido ou o comando pode conferir esta foto.');
    if (i.user.id === uid && !admin(i.member)) throw new Aviso('Você não pode conferir a própria foto.');
    const por = quemE(i.member), { conferir, ...resto } = ref, some = conferir && { canal: conferir.canal, em: Date.now() + APAGA_TAG }, limpa = some && { [`bot/apagar/${conferir.msg}`]: some };
    let fim;
    if (resposta === 'ok') {
      const img = await ler('fotosNova/' + uid), imagem = lerImagem(img), c = await canal('fotos');
      if (!imagem) throw new Aviso('Não achei a imagem. Peça outra foto.');
      const msg = await postar(c, { content: `## 📷 REGISTRO DE FOTO — BOPE\n${dados(f)}`, files: anexo(imagem), allowedMentions: { parse: [] } });
      await guardar(uid, { codigo: ref.codigo, sit: 'aprovada', post: { canal: c.id, msg: msg.id } }, { ...limpa, [`fotosNova/${uid}`]: null, [`fotosImg/${uid}`]: img, [`fotosLink/${ref.codigo}/situacao`]: 'aprovada',
        [`fotos/${uid}/situacao`]: 'aprovada', [`fotos/${uid}/por`]: por, [`fotos/${uid}/temFoto`]: true, [`fotos/${uid}/msg`]: `https://discord.com/channels/${estado.servidor}/${c.id}/${msg.id}` });
      await apagarMsg(ref.post);   // a foto antiga, quando é uma troca
      await privado(uid, '### ✅ FOTO APROVADA\nSua foto foi aprovada. Obrigado!');
      fim = `Foto aprovada e postada em <#${c.id}>.`;
    } else {
      if (!recado) throw new Aviso('Escreva o que precisa mudar na foto.');
      await guardar(uid, { ...resto, sit: 'refazer', lembrar: Date.now() + DIA }, { ...limpa, [`fotosNova/${uid}`]: null, [`fotosLink/${ref.codigo}/situacao`]: 'refazer', [`fotosLink/${ref.codigo}/recado`]: recado,
        [`fotos/${uid}/situacao`]: 'refazer', [`fotos/${uid}/recado`]: recado, [`fotos/${uid}/por`]: por });
      await entregar(uid, `**Sua foto precisa ser refeita:**\n${citado(recado)}\nEnvie outra por este link:`);
      fim = `Pedi outra foto para <@${uid}>.`;
    }
    if (some) { estado.apagar[conferir.msg] = some; await trocar(conferir, `## 📷 FOTO PARA CONFERIR\n${ficha(['Enviada por', `<@${uid}>`])}\n${dados(f)}\n\n### ${resposta === 'ok' ? `✅ APROVADA\nPor **${por}**.` : `🔁 OUTRA FOTO PEDIDA\nPor **${por}**.\n${citado(recado)}`}`); }
    return fim;
  });
}
/* A ficha e a imagem somem do site. A mensagem já postada no canal fica. */
async function esquecer(uid) {
  const ref = estado.fotos[uid];
  await guardar(uid, null, { ...(ref && { [`fotosLink/${ref.codigo}`]: null, [`fotosEnvio/${ref.codigo}`]: null }), [`fotos/${uid}`]: null, [`fotosImg/${uid}`]: null, [`fotosNova/${uid}`]: null });
  await apagarMsg(ref?.aviso); await apagarMsg(ref?.conferir);
}
export function apagarFoto(i, uid) {
  soChefe(i.member);
  if (!/^\d{5,20}$/.test(uid)) throw new Aviso('Escolha uma ficha da lista.');
  return fila(uid, async () => { await esquecer(uid); return 'Ficha apagada do site. Se a foto já foi postada no Discord, a mensagem continua lá.'; });
}
/* De 10 em 10 minutos: o que chegou ou falhou com o bot desligado e o lembrete de 24 horas, uma vez só */
export async function conferirFotos() {
  if (!servidor()?.available || !ligadas()) return;
  for (const [c, d] of Object.entries(await ler('fotosEnvio') || {})) await receber(c, d);
  for (const uid of Object.keys(estado.fotos)) await fila(uid, async () => {
    const ref = estado.fotos[uid]; if (!ref) return;
    if (ref.sit === 'analise' && !ref.conferir) {
      const [f, img] = await Promise.all([ler('fotos/' + uid), ler('fotosNova/' + uid)]), b = lerImagem(img);
      if (f && b) await postarConferencia(uid, f, b);
    } else if (ref.lembrar && Date.now() >= ref.lembrar) {
      const m = await servidor().members.fetch({ user: uid, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; }), f = await ler('fotos/' + uid);
      if (!m && !f?.temFoto) return esquecer(uid);   // saiu do servidor sem mandar
      const { lembrar, ...resto } = ref; await guardar(uid, resto);
      if (m) await entregar(uid, 'Lembrete: você ainda não enviou a sua foto. Use este link:');
    }
  }).catch((e) => console.error('foto', uid, e.message));
}
/* O bot mudou de servidor: os links param de valer, e fica no site só quem já tem foto aprovada */
export async function zerarFotos() {
  const fichas = Object.entries(await ler('fotos') || {});
  await mudar({ 'bot/fotos': null, 'bot/chaveFotos': null, fotosLink: null, fotosEnvio: null, fotosNova: null, fotosResponsaveis: null, ...Object.fromEntries(fichas.map(([u, f]) => (f.temFoto ? [`fotos/${u}/situacao`, 'aprovada'] : [`fotos/${u}`, null]))) });
  estado.fotos = {}; estado.chaveFotos = null;
}
