/* O que alguém pede e o comando responde: /ausencia e /tag. E a /licenca, que o comando registra direto. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, UserSelectMenuBuilder } from 'discord.js';
import { AGORA, gravar, ler, mudar } from './banco.mjs';
import { Aviso, campo, campoRG, canal, chefe, cliente, contaDe, estado, ficha, formulario, NAO, precisa, privado, quemE, servidor, SIM, soChefe, soMilitar, temCargo, texto, trava } from './base.mjs';
import { fotoDoRecruta } from './fotos.mjs';
import { apelido, choque, DIA, diaUTC, hojeUTC, lerData, lista, MIN_AUSENCIA, novoId, PRAZO_AUSENCIA, sitAusencia } from './regras.mjs';

const botoes = (id, ok) => [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`${id}:ok`).setLabel(ok).setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId(`${id}:nao`).setLabel('Recusar').setStyle(ButtonStyle.Danger))];
const chamarComando = () => { const ids = estado.config.comando || []; return { texto: ids.map((c) => `<@&${c}>`).join(' '), roles: ids }; };
export async function postar(c, corpo) {
  try { return await c.send(corpo); } catch (e) { console.error(e); throw new Aviso(`O bot não consegue escrever em <#${c.id}>. Avise um administrador para conferir as permissões dele no canal.`); }
}
/* Troca o texto da mensagem do pedido. Se alguém a apagou, segue em frente. */
export async function trocar(ref, content) {
  try { await servidor().channels.cache.get(ref.canal).messages.edit(ref.msg, { content, components: [], allowedMentions: { parse: [] } }); } catch (e) { console.error('mensagem do pedido:', e.message); }
}

/* ---------- ausência ---------- */
const textoAusencia = (quem, a, fim, titulo = 'PEDIDO DE AUSÊNCIA') => `## 🗓️ ${titulo} — BOPE\n${ficha(['QRA', `<@${quem}>`], ['Data de início', diaUTC(a.ida)], ['Data de retorno', diaUTC(a.retorno)], ['Motivo', a.motivo])}\n\n### ${fim}`;
const datas = () => [texto('ida', 'Data de ida', { max: 10, exemplo: '28/12/2026' }), texto('retorno', 'Data de retorno', { max: 10, exemplo: '05/01/2027', dica: `A ausência mínima é de ${MIN_AUSENCIA} dias` }), texto('motivo', 'Motivo', { max: 300, longo: true })];
function lerDatas(i, passado) {
  const ida = lerData(campo(i, 'ida')), retorno = lerData(campo(i, 'retorno')), motivo = campo(i, 'motivo');
  if (ida === null || retorno === null) throw new Aviso('Não entendi a data. Escreva no formato dia/mês/ano, como `28/12/2026`.');
  if (!passado && ida < hojeUTC()) throw new Aviso('A data de ida já passou.');
  if (retorno - ida < MIN_AUSENCIA * DIA) throw new Aviso(`A ausência precisa ser de pelo menos ${MIN_AUSENCIA} dias.`);
  if (retorno - hojeUTC() > 366 * DIA) throw new Aviso('A data de retorno está a mais de um ano. Confira o ano.');
  if (!motivo) throw new Aviso('Escreva o motivo.');
  return { ida, retorno, motivo };
}
async function semChoque(mid, a) {
  const c = choque(await ler('ausencias/' + mid), a.ida, a.retorno);
  if (c) throw new Aviso(`Já existe uma ausência de ${diaUTC(c.ida)} a ${diaUTC(c.retorno)}.`);
}
export const formAusencia = (i) => { soMilitar(i.member); return formulario('ausencia', 'Pedir ausência', datas()); };
export async function ausencia(i) {
  soMilitar(i.member);
  const a = lerDatas(i), c = await canal('ausencias'), mid = (await contaDe(i.member)).id;
  return trava(mid, async () => {
    await semChoque(mid, a);
    const id = novoId(), cmd = chamarComando(), onde = `ausencias/${mid}/${id}`, ate = Math.floor((Date.now() + PRAZO_AUSENCIA) / 1000);
    await gravar(onde, { ...a, situacao: 'analise', criado: AGORA, origem: 'bot' });
    let msg;
    try { msg = await postar(c, { content: textoAusencia(i.user.id, a, `🕒 EM ANÁLISE\nSem resposta até <t:${ate}:f>, é aprovada sozinha. ${cmd.texto}`), components: botoes(`ausencia:${mid}:${id}`, 'Aprovar'), allowedMentions: { roles: cmd.roles } }); }
    catch (e) { await gravar(onde, null); throw e; }
    const ref = { mid, discord: i.user.id, canal: c.id, msg: msg.id };
    estado.ausencias[id] = ref; await mudar({ [`bot/ausencias/${id}`]: ref });
    return `Pedido enviado em <#${c.id}>. O comando tem até 12 horas para responder.`;
  });
}
/* Mostra no Discord o que foi decidido, aqui ou no site */
async function encerrar(id, a) {
  const ref = estado.ausencias[id]; if (!ref) return;
  const s = a && sitAusencia(a), sozinha = s === 'aprovada' && a.situacao === 'analise';
  if (a) {
    await trocar(ref, textoAusencia(ref.discord, a, s === 'aprovada' ? `✅ APROVADA\n${sozinha ? 'Sozinha, sem resposta em 12 horas.' : `Por **${a.por}**.`}` : `❌ RECUSADA\nPor **${a.por}**.`));
    await privado(ref.discord, `### ${s === 'aprovada' ? '✅ AUSÊNCIA APROVADA' : '❌ AUSÊNCIA RECUSADA'}\nSua ausência de **${diaUTC(a.ida)}** a **${diaUTC(a.retorno)}** foi ${s}.`);
  } else await trocar(ref, `### 🚫 AUSÊNCIA CANCELADA\n~~Pedido de ausência de <@${ref.discord}>~~\nCancelado pelo site.`);
  await mudar({ [`bot/ausencias/${id}`]: null }); delete estado.ausencias[id];
}
export function responderAusencia(i, mid, id, resposta) {
  soChefe(i.member);
  return trava(mid, async () => {
    const a = await ler(`ausencias/${mid}/${id}`);
    if (!a || sitAusencia(a) !== 'analise') { await encerrar(id, a); throw new Aviso('Este pedido já foi respondido ou cancelado.'); }
    if (estado.discord[i.user.id] === mid) throw new Aviso('Você não pode responder o próprio pedido.');
    const situacao = resposta === 'ok' ? 'aprovada' : 'recusada', por = quemE(i.member);
    await mudar({ [`ausencias/${mid}/${id}/situacao`]: situacao, [`ausencias/${mid}/${id}/por`]: por });
    await encerrar(id, { ...a, situacao, por });
    return `Ausência ${situacao}.`;
  });
}
/* De minuto em minuto: o que foi respondido pelo site e o que passou de 12 horas */
export async function conferirAusencias() {
  for (const [id, { mid }] of Object.entries(estado.ausencias)) await trava(mid, async () => {
    const a = await ler(`ausencias/${mid}/${id}`);
    if (!a || sitAusencia(a) !== 'analise') await encerrar(id, a);
  }).catch((e) => console.error('ausência', id, e));
}

export const formLicenca = (i) => { soChefe(i.member); return formulario('licenca', 'Registrar licença', [new LabelBuilder().setLabel('Militar').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('quem')), ...datas()]); };
export async function licenca(i) {
  soChefe(i.member);
  const a = lerDatas(i, true), u = i.fields.getSelectedUsers('quem', true).first(), m = await servidor().members.fetch(u.id).catch(() => null), c = await canal('ausencias');
  if (!m || !temCargo(m, 'militar')) throw new Aviso(`<@${u.id}> não tem o cargo de militar.`);
  const mid = (await contaDe(m)).id, por = quemE(i.member);
  return trava(mid, async () => {
    await semChoque(mid, a);
    await gravar(`ausencias/${mid}/${novoId()}`, { ...a, situacao: 'aprovada', por, criado: AGORA, origem: 'bot' });
    await postar(c, { content: textoAusencia(u.id, a, `✅ REGISTRADA\nPor **${por}**.`, 'LICENÇA'), allowedMentions: { users: [u.id] } });
    return `Licença de <@${u.id}> registrada.`;
  });
}

/* ---------- tag de recruta ---------- */
const textoTag = (quem, novo) => `## 🪖 PEDIDO DE TAG DE RECRUTA\n${ficha(['Pessoa', quem], ['Apelido', `\`${novo}\``])}`;
const LIMITE = 32;   // do apelido, no Discord
export const APAGA_TAG = 5 * 60000;
/* Qualquer pessoa do servidor pode pedir, com ou sem cargo. Quem decide é o comando. */
export const formTag = () => formulario('tag', 'Pedir a tag de recruta', [texto('nome', 'Nome do personagem', { max: 26, exemplo: 'Nome Sobrenome' }), texto('rg', 'RG', { max: 8, exemplo: '00000' })]);
export async function tag(i) {
  precisa('recruta');
  const c = await canal('tags'), nome = campo(i, 'nome').replace(/[[\]]/g, '').trim(), rg = campoRG(i), novo = apelido({ posto: 'RCT', nome, rg });
  if (!nome) throw new Aviso('Escreva o nome do personagem.');
  if (novo.length > LIMITE) throw new Aviso(`O apelido ficaria com ${novo.length} letras, e o Discord só aceita ${LIMITE}. Abrevie o nome: com esse RG cabem ${LIMITE - 8 - rg.length}.`);
  return trava('tag:' + i.user.id, async () => {
    const antes = estado.tags[i.user.id];
    if (antes) {
      const existe = await servidor().channels.cache.get(antes.canal)?.messages.fetch(antes.msg).catch((e) => e.code !== 10008);   // 10008: mensagem apagada
      if (existe) throw new Aviso('Seu pedido já foi enviado. Espere a resposta do comando.');
      await mudar({ [`tags/${antes.id}/situacao`]: 'recusada', [`tags/${antes.id}/por`]: 'bot, pedido refeito', [`bot/tags/${i.user.id}`]: null });
      delete estado.tags[i.user.id];
    }
    const [bl, contas] = await Promise.all([ler('blacklist'), ler('contas')]), preso = lista(bl).find((b) => b.rg === rg), dono = lista(contas).find((x) => !x.excluida && x.rg === rg);
    const id = novoId(), cmd = chamarComando(), onde = 'tags/' + id;
    await gravar(onde, { nome, rg, discord: i.user.username, situacao: 'analise', criado: AGORA, origem: 'bot' });
    let msg;
    try {
      msg = await postar(c, { content: [textoTag(`<@${i.user.id}> (${i.user.username})`, novo), preso && `### ⛔ ESTE RG ESTÁ NA BLACKLIST\n${ficha(['Nome', preso.nome], ['Motivo', preso.motivo])}`, dono && `⚠️ **Este RG já é de** ${apelido(dono)}.`, (temCargo(i.member, 'recruta') || temCargo(i.member, 'militar')) && `⚠️ **Esta pessoa já tem cargo na corporação.** O apelido atual é \`${i.member.displayName}\`.`, `\nReaja com ${SIM} para aprovar ou ${NAO} para recusar. ${cmd.texto}`].filter(Boolean).join('\n'),
        allowedMentions: { roles: cmd.roles } });
    } catch (e) { await mudar({ [`${onde}/situacao`]: 'recusada', [`${onde}/por`]: 'bot, falha no envio' }); throw e; }
    const ref = { id, canal: c.id, msg: msg.id };
    estado.tags[i.user.id] = ref; await mudar({ [`bot/tags/${i.user.id}`]: ref });
    try { await msg.react(SIM); await msg.react(NAO); } catch (e) { console.error('reações do pedido:', e.message); }   // sem elas, o comando ainda pode reagir por conta própria
    return 'Pedido enviado. Você recebe a tag quando o comando aprovar.';
  });
}
/* m: quem do comando reagiu; quem: o recruta */
function responderTag(m, quem, sim) {
  return trava('tag:' + quem, async () => {
    const ref = estado.tags[quem]; if (!ref) return;   // outra pessoa respondeu antes
    const p = await ler('tags/' + ref.id), por = quemE(m), recruta = await servidor().members.fetch(quem).catch((e) => { if (e.code === 10007) return null; throw e; });
    const novo = apelido({ posto: 'RCT', ...p }), situacao = sim && recruta ? 'aprovada' : 'recusada';
    const presos = [], dono = quem === servidor().ownerId;   // o Discord não deixa nenhum bot mudar o apelido do dono do servidor
    if (situacao === 'aprovada') {
      const onde = 'Em Configurações do servidor > Cargos, o cargo do bot precisa ficar acima de';
      for (const cargo of precisa('recruta')) try { await recruta.roles.add(cargo); } catch (e) { console.error(e); throw new Aviso(`Não consegui dar o cargo <@&${cargo}> para <@${quem}>. ${onde} <@&${cargo}> e ter a permissão "Gerenciar cargos".`); }
      if (!dono) try { await recruta.setNickname(novo); } catch (e) { console.error(e); throw new Aviso(`Dei a tag, mas não consegui mudar o apelido de <@${quem}>. ${onde} <@&${recruta.roles.highest.id}>, que é o maior cargo dessa pessoa, e ter a permissão "Gerenciar apelidos".`); }
      // O cargo de entrada sai por último. Se não der, a tag vale do mesmo jeito, e a mensagem do pedido conta.
      for (const id of estado.config.tirar || []) if (recruta.roles.cache.has(id)) try { await recruta.roles.remove(id); } catch (e) { if (e.code !== 10011) { console.error('tirar cargo:', e.message); presos.push(`<@&${id}>`); } }   // 10011: cargo apagado
    }
    // Com algo para o comando resolver à mão, a mensagem fica
    const some = !presos.length && !(dono && situacao === 'aprovada') && { canal: ref.canal, em: Date.now() + APAGA_TAG };
    await mudar({ [`tags/${ref.id}/situacao`]: situacao, [`tags/${ref.id}/por`]: por, [`bot/tags/${quem}`]: null, ...(some && { [`bot/apagar/${ref.msg}`]: some }) }); delete estado.tags[quem];
    if (some) estado.apagar[ref.msg] = some;
    await trocar(ref, `${textoTag(`<@${quem}>`, novo)}\n\n### ${situacao === 'aprovada' ? '✅ APROVADO' : '❌ RECUSADO'}\nPor **${por}**${recruta ? '.' : ', porque a pessoa saiu do servidor.'}${dono && situacao === 'aprovada' ? '\n⚠️ O apelido não mudou: é o dono do servidor, e o Discord não deixa bots mudarem o apelido do dono. Só a própria pessoa pode mudar.' : ''}${presos.length ? `\n⚠️ Não consegui tirar ${presos.join(', ')}. Tire à mão. Para as próximas, em Configurações do servidor > Cargos, deixe o cargo do bot acima, com a permissão "Gerenciar cargos".` : ''}`);
    if (recruta) await privado(quem, situacao === 'aprovada' ? `### ✅ TAG DE RECRUTA APROVADA\n${dono ? `Como você é o dono do servidor, o Discord não me deixa mudar seu apelido. Mude você mesmo para` : 'Seu apelido agora é'} **${novo}**` : '### ❌ TAG DE RECRUTA RECUSADA\nSeu pedido foi recusado. Fale com o comando.');
    if (situacao === 'aprovada') await fotoDoRecruta(recruta, p);
  });
}
/* Recebe a reação direto do Discord, porque o bot não guarda as mensagens. Só conta a de quem é do comando. */
export async function reagiu({ guild_id, user_id, channel_id, message_id, emoji }, avisar = true) {
  if (guild_id !== estado.servidor || user_id === cliente.user.id || ![SIM, NAO].includes(emoji.name)) return;
  const quem = Object.keys(estado.tags).find((d) => estado.tags[d].msg === message_id); if (!quem) return;
  const m = await servidor().members.fetch(user_id).catch(() => null);
  if (!m || m.user.bot || !chefe(m)) return;
  try { await responderTag(m, quem, emoji.name === SIM); }
  catch (e) {
    console.error('tag', e);
    if (!avisar) return;
    const t = e instanceof Aviso ? e.message : 'Algo deu errado ao responder o pedido.';
    await servidor().channels.cache.get(channel_id)?.send({ content: `<@${user_id}> ${t} Depois, tire a sua reação e coloque de novo.`, allowedMentions: { users: [user_id] } }).catch((x) => console.error('aviso da tag:', x.message));
  }
}
/* De 30 em 30 segundos: as mensagens de pedidos respondidos há 5 minutos. O registro continua no site. */
export async function apagarRespondidas() {
  for (const [msg, { canal: c, em }] of Object.entries(estado.apagar)) {
    if (Date.now() < em) continue;
    try { await cliente.rest.delete(`/channels/${c}/messages/${msg}`); }
    catch (e) { if (![10003, 10008].includes(e.code)) { console.error('apagar pedido:', e.message); if (Date.now() < em + DIA) continue; } }   // já não existe: esquece. Outro problema: tenta por um dia
    await mudar({ [`bot/apagar/${msg}`]: null }); delete estado.apagar[msg];
  }
}
/* De 10 em 10 minutos: as reações feitas com o bot desligado e as que não deram certo. Não repete o aviso no canal. */
export async function conferirTags() {
  for (const { canal: c, msg } of Object.values(estado.tags)) for (const nome of [SIM, NAO]) {
    const us = await cliente.rest.get(`/channels/${c}/messages/${msg}/reactions/${encodeURIComponent(nome)}`).catch((e) => { if (e.code !== 10008) console.error('reações:', e.message); return []; });   // 10008: mensagem apagada
    for (const u of us) await reagiu({ guild_id: estado.servidor, user_id: u.id, channel_id: c, message_id: msg, emoji: { name: nome } }, false);
  }
}
