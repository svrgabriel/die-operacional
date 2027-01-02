/* /blacklist (imagem no canal) e /advertencia (mensagem e cargos). As duas ficam registradas no site. */
import { fileURLToPath } from 'node:url';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, CheckboxBuilder, EmbedBuilder, LabelBuilder, PermissionFlagsBits, StringSelectMenuBuilder, UserSelectMenuBuilder } from 'discord.js';
import { AGORA, gravar, ler, mudar } from './banco.mjs';
import { INFRACOES } from './atos.mjs';
import { Aviso, campo, campoRG, canal, citado, contaDe, estado, ficha, formulario, quemE, servidor, soChefe, temCargo, texto, trava, VERMELHO } from './base.mjs';
import { lerApelido, lista, novoId } from './regras.mjs';

/* ---------- assinatura: "Nome, Posto". Fica guardada para a próxima vez. ---------- */
function campoAssina(m) {
  const a = lerApelido(m.displayName);
  return texto('assina', 'Quem assina', { max: 80, valor: estado.assina[m.id] || (a ? `${a.nome}, ${a.posto}` : ''), dica: 'Nome e posto, separados por vírgula', exemplo: 'Nome, Posto' });
}
async function lerAssina(i) {
  const t = campo(i, 'assina'), m = t.match(/^(.{1,40}?)\s*,\s*(.{1,40})$/);
  if (!m) throw new Aviso('Em "Quem assina", escreva o nome e o posto separados por vírgula. Exemplo: `Nome, Posto`.');
  if (estado.assina[i.user.id] !== t) { await mudar({ [`bot/assina/${i.user.id}`]: t }); estado.assina[i.user.id] = t; }
  return { assina: m[1], assinaPosto: m[2] };
}
const BANNER = { attachment: fileURLToPath(new URL('blacklist.png', import.meta.url)), name: 'blacklist.png' };
/* O canal é conferido antes do banco: sem ele, nada fica registrado pela metade. No site, a blacklist continua com o documento completo. */
async function publicar(onde, d, cartao) {
  const c = await canal('punicoes');
  await gravar(onde, d);
  try { await c.send({ embeds: [cartao.setColor(VERMELHO).setImage('attachment://' + BANNER.name)], files: [BANNER] }); }
  catch (e) { console.error(e); throw new Aviso(`O registro foi salvo no site, mas o bot não conseguiu escrever em <#${c.id}>. Confira as permissões dele no canal. A imagem pode ser baixada pelo site.`); }
  return c;
}

/* ---------- blacklist ---------- */
export function formBlacklist(i) {
  soChefe(i.member);
  const m = i.options.getMember('usuario'), a = m && lerApelido(m.displayName);
  return formulario('blacklist', 'Incluir na blacklist', [
    texto('nome', 'Nome', { max: 60, valor: a?.nome ?? m?.displayName }), texto('rg', 'RG', { max: 8, valor: a?.rg }), texto('posto', 'Posto', { max: 30, valor: a?.posto ?? 'RCT' }),
    texto('motivo', 'Motivo', { max: 400, longo: true }), campoAssina(i.member)]);
}
export async function blacklist(i) {
  soChefe(i.member);
  const rg = campoRG(i), d = { nome: campo(i, 'nome'), rg, posto: campo(i, 'posto'), motivo: campo(i, 'motivo').replace(/\s+/g, ' ') };
  if (!d.nome || !d.posto || !d.motivo) throw new Aviso('Preencha todos os campos.');
  Object.assign(d, await lerAssina(i), { criado: AGORA, por: quemE(i.member), origem: 'bot' });
  return trava('blacklist', async () => {
    const ja = lista(await ler('blacklist')).find((b) => b.rg === rg);
    if (ja) throw new Aviso(`O RG ${rg} já está na blacklist (${ja.nome}).`);
    const c = await publicar('blacklist/' + novoId(), d, new EmbedBuilder().setTitle('⛔ BLACKLIST BOPE ⛔')
      .setDescription(`**NICK:** ${d.nome}\n**ID:** ${rg}\n**PATENTE:** ${d.posto}\n**MOTIVO:** ${d.motivo}`));
    return `${d.nome} (RG ${rg}) entrou na blacklist. A mensagem está em <#${c.id}>.`;
  });
}

/* ---------- desligamento: a mensagem no canal e a expulsão do servidor, depois de quem usou conferir a pessoa. Sem registro no site. ---------- */
export function formDesligamento(i) {
  soChefe(i.member);
  const m = i.options.getMember('usuario'), a = m && lerApelido(m.displayName);
  return formulario('desligamento' + (m ? ':' + m.id : ''), 'Desligamento de efetivo', [texto('nome', 'QRA', { max: 60, valor: a?.nome ?? m?.displayName, exemplo: 'Nome Sobrenome' }), texto('rg', 'RG', { max: 8, valor: a?.rg, exemplo: '00000' }), texto('motivo', 'Motivo', { max: 400, longo: true })]);
}
const esperando = new Map();   // desligamentos à espera da confirmação; some se o bot reiniciar
const botoesDesligar = (id, expulsa) => [new ActionRowBuilder().addComponents(...(expulsa ? [['sim', 'Postar e expulsar', ButtonStyle.Danger]] : []).concat([['so', 'Só postar', ButtonStyle.Secondary], ['nao', 'Cancelar', ButtonStyle.Secondary]]).map(([q, nome, estilo]) => new ButtonBuilder().setCustomId(`desligar:${id}:${q}`).setLabel(nome).setStyle(estilo)))];
/* Por que o bot não pode expulsar, ou null */
function impede(quem, m) {
  const g = servidor();
  if (m.id === g.ownerId) return 'é o dono do servidor, e ninguém pode expulsar o dono';
  if (m.user.bot) return 'é um bot';
  if (m.id === quem.id) return 'é você';
  if (quem.id !== g.ownerId && m.roles.highest.comparePositionTo(quem.roles.highest) >= 0) return 'tem um cargo igual ou acima do seu';
  if (!g.members.me.permissions.has(PermissionFlagsBits.KickMembers)) return 'não pode ser expulso por mim: ligue "Expulsar membros" no cargo do bot, em Configurações do servidor > Cargos';
  return m.kickable ? null : 'tem um cargo igual ou acima do meu: suba o cargo do bot em Configurações do servidor > Cargos';
}
async function postarDesligamento({ nome, rg, motivo }) {
  const c = await canal('desligamentos');
  try { await c.send({ content: `## 📋 DESLIGAMENTO DE EFETIVO — BOPE\n${ficha(['QRA', nome], ['RG', rg])}\n\n### ⚖️ MOTIVO\n${citado(motivo)}`, allowedMentions: { parse: [] } }); }
  catch (e) { console.error(e); throw new Aviso(`O bot não consegue escrever em <#${c.id}>. Confira as permissões dele no canal.`); }
  return `Desligamento postado em <#${c.id}>.`;
}
export async function desligamento(i, uid) {
  soChefe(i.member);
  await canal('desligamentos');
  const d = { nome: campo(i, 'nome'), rg: campoRG(i), motivo: campo(i, 'motivo').replace(/\s+/g, ' ') }, g = servidor();
  if (!d.nome || !d.motivo) throw new Aviso('Preencha todos os campos.');
  let achados;
  if (uid) achados = [await g.members.fetch(uid).catch(() => null)].filter(Boolean);
  else {
    if (g.members.cache.size < g.memberCount) await g.members.fetch().catch((e) => console.error('membros:', e.message));
    // O número inteiro em qualquer lugar do apelido, porque nem todos seguem o formato
    achados = [...g.members.cache.filter((m) => !m.user.bot && (m.displayName.match(/\d+/g) || []).includes(d.rg)).values()];
  }
  if (achados.length > 1) throw new Aviso(`Nada foi postado: mais de uma pessoa tem o RG ${d.rg} no apelido (${achados.slice(0, 5).map((m) => `<@${m.id}>`).join(', ')}). Use \`/desligamento\` de novo e escolha a pessoa em \`usuario\`.`);
  const [m] = achados;
  if (!m) return `${await postarDesligamento(d)} ${uid ? 'A pessoa já tinha saído do servidor.' : `Não achei ninguém com o RG ${d.rg} no apelido, então não expulsei ninguém. Se a pessoa ainda estiver no servidor, expulse à mão.`}`;
  const id = novoId(), nao = impede(i.member, m);
  esperando.set(id, { ...d, uid: m.id, autor: i.user.id }); setTimeout(() => esperando.delete(id), 15 * 60000).unref();
  return { content: nao ? `<@${m.id}> (${m.displayName}) ${nao}. Quer só postar a mensagem?` : `Confira antes: **<@${m.id}>** (${m.displayName}) vai ser expulso do servidor.\n${ficha(['QRA', d.nome], ['RG', d.rg], ['Motivo', d.motivo])}`, components: botoesDesligar(id, !nao), allowedMentions: { parse: [] } };
}
export const confirmarDesligamento = (i, id, resposta) => trava('desligar:' + id, async () => {
  soChefe(i.member);
  const d = esperando.get(id);
  if (!d || d.autor !== i.user.id) throw new Aviso('Este desligamento já foi respondido ou venceu. Use `/desligamento` de novo.');
  if (resposta === 'nao') { esperando.delete(id); return 'Cancelado. Nada foi postado, e ninguém foi expulso.'; }
  if (resposta === 'so') { const t = await postarDesligamento(d); esperando.delete(id); return `${t} Ninguém foi expulso.`; }
  await canal('desligamentos');
  const m = await servidor().members.fetch({ user: d.uid, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; });
  if (m) {
    const nao = impede(i.member, m); if (nao) throw new Aviso(`Não expulsei: <@${m.id}> ${nao}. Nada foi postado. Se quiser, use **Só postar**.`);
    try { await m.kick(`Desligamento por ${quemE(i.member)}: ${d.motivo}`.slice(0, 400)); }
    catch (e) { console.error('expulsar:', e); throw new Aviso(`O Discord não deixou expulsar <@${m.id}>. Nada foi postado. Confira se o cargo do bot tem "Expulsar membros" e está acima do cargo da pessoa. Se quiser, use **Só postar**.`); }
  }
  esperando.delete(id);
  const fez = m ? `<@${d.uid}> foi expulso do servidor.` : 'A pessoa já tinha saído do servidor.';
  try { return `${await postarDesligamento(d)} ${fez}`; } catch (e) { if (e instanceof Aviso) throw new Aviso(`${fez} Mas a mensagem não saiu. ${e.message}`); throw e; }
});

/* ---------- advertência ---------- */
export function formAdvertencia(i, grau) {
  soChefe(i.member);
  const g = INFRACOES[grau], corta = (t) => (t.length > 100 ? t.slice(0, 99) + '…' : t);
  return formulario('advertencia:' + grau, `Advertência ${g.nome.toLowerCase()}`, [
    new LabelBuilder().setLabel('Militar').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('quem')),
    new LabelBuilder().setLabel('Infração').setStringSelectMenuComponent(new StringSelectMenuBuilder().setCustomId('item').setPlaceholder('Escolha na tabela').addOptions(g.itens.map((t, n) => ({ label: corta(`${n + 1}. ${t}`), value: String(n + 1) })))),
    texto('observacao', 'Observação', { max: 400, longo: true, opcional: true }),
    ...(grau === 'grave' ? [new LabelBuilder().setLabel('Exoneração imediata').setDescription('Marque se a conduta foi comprovada e a pessoa será exonerada').setCheckboxComponent(new CheckboxBuilder().setCustomId('exoneracao'))] : []),
    campoAssina(i.member)]);
}
/* ---------- cargos das advertências ---------- */
const citar = (ids) => ids.map((id) => `<@&${id}>`).join(', ');
const ACIMA = 'Em Configurações do servidor > Cargos, o cargo do bot precisa ficar acima, com a permissão "Gerenciar cargos".';
/* Os cargos para n advertências de um grau ou de "todas". Com cargos por quantidade, vale o do número atual (ou o maior abaixo dele); sem eles, o da gravidade. */
function cargosDe(grau, n) {
  const passos = [1, 2, 3, 4, 5].map((x) => estado.config[grau + x] || []);
  if (!passos.some((p) => p.length)) return n ? estado.config[grau] || [] : [];
  return passos.slice(0, n).findLast((p) => p.length) || [];
}
const contar = (as, grau) => as.filter((a) => a.grau === grau).length;
const desejados = (as) => [...new Set([...Object.keys(INFRACOES).flatMap((g) => cargosDe(g, contar(as, g))), ...cargosDe('todas', as.length)])];
const registradas = async () => Object.entries(await ler('advertencias') || {}).flatMap(([mid, l]) => lista(l).map((a) => ({ ...a, mid })));
const dela = (todas, mid, rg) => todas.filter((a) => a.rg === rg || (a.mid === mid && mid !== 'externo'));
/* bot/punidos/<discord>: mid e rg de quem levou, "cargos" que o bot deu (a pessoa não tinha antes, e por isso ele pode tirar) e "quer", o que valia na última vez.
   Antes era um registro por gravidade. */
const guardado = (p) => (!p || p.rg ? p : Object.values(p).reduce((t, x) => ({ mid: x.mid, rg: x.rg, cargos: [...new Set([...(t.cargos || []), ...(x.cargos || [])])] }), {}));
async function guardar(uid, p) {
  if (p) estado.punidos[uid] = p; else delete estado.punidos[uid];
  await mudar({ [`bot/punidos/${uid}`]: p || null });
}
/* Deixa a pessoa só com os cargos que as advertências ativas pedem */
async function acertar(m, antes, mid, rg, ativas) {
  const quer = desejados(ativas), tinha = antes?.cargos || [], novos = quer.filter((id) => !m.roles.cache.has(id)), falhas = [], presos = [], tirados = [];
  const cargos = [...new Set([...tinha, ...novos])];
  await guardar(m.id, { ...antes, mid, rg, cargos });   // antes de mexer: se o bot cair no meio, ele sabe o que tirar
  for (const id of novos) try { await m.roles.add(id); } catch (e) { console.error('dar cargo:', e.message); falhas.push(id); }
  for (const id of cargos.filter((x) => !quer.includes(x))) try { await m.roles.remove(id); tirados.push(id); } catch (e) { if (e.code !== 10011) { console.error('tirar cargo:', e.message); presos.push(id); } }   // 10011: cargo apagado
  const ficam = cargos.filter((id) => quer.includes(id) || presos.includes(id)), ruim = falhas.length + presos.length > 0;
  // Com falha, "quer" fica de fora, e a próxima volta tenta de novo
  await guardar(m.id, ativas.length || ficam.length ? { mid, rg, cargos: ficam, ...(ruim ? { avisou: true } : { quer }) } : null);
  return { quer, falhas, presos, tirados };
}
const problema = ({ falhas, presos }) => [falhas.length && `Não consegui dar ${citar(falhas)}.`, presos.length && `Não consegui tirar ${citar(presos)}.`].filter(Boolean).join(' ');
/* Logo depois de registrar. Uma falha aqui não desfaz a advertência: o comando só fica sabendo. */
const cargosNaHora = (m, mid, rg) => trava('cargos:' + m.id, async () => {
  try {
    const r = await acertar(m, guardado(estado.punidos[m.id]), mid, rg, dela(await registradas(), mid, rg)), dados = r.quer.filter((id) => !r.falhas.includes(id));
    if (!r.quer.length) return '\nNenhum cargo foi entregue, porque falta escolher o dela em `/configurar advertencias` ou `/configurar quantidade`.';
    return (dados.length ? `\n${dados.length > 1 ? 'Cargos' : 'Cargo'} de advertência: ${citar(dados)}.` : '') + (r.tirados.length ? ` Saiu: ${citar(r.tirados)}.` : '') + (problema(r) ? `\n⚠️ ${problema(r)} Vou continuar tentando. ${ACIMA}` : '');
  } catch (e) { console.error('cargos da advertência:', e); return '\n⚠️ Não consegui conferir os cargos da advertência. Entregue à mão.'; }
});
/* De 10 em 10 minutos: advertência excluída no site, configuração trocada ou cargo que não deu para mexer. Se nada mudou, não toca na pessoa: um cargo tirado à mão continua fora. */
export async function conferirCargos() {
  const fila = Object.entries(estado.punidos); if (!fila.length) return;
  const todas = await registradas();
  for (const [uid, visto] of fila) await trava('cargos:' + uid, async () => {
    if (estado.punidos[uid] !== visto) return;   // recebeu outra agora: fica para a próxima volta
    const p = guardado(visto), ativas = dela(todas, p.mid, p.rg), quer = desejados(ativas), igual = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
    if (!p.avisou && ativas.length && igual(quer, p.quer || [])) return;
    const m = await servidor().members.fetch({ user: uid, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; });   // 10007: saiu do servidor
    if (!m) return guardar(uid, null);
    const r = await acertar(m, p, p.mid, p.rg, ativas);
    if (problema(r) && !p.avisou) await (await canal('punicoes')).send({ content: `⚠️ As advertências de <@${uid}> mudaram. ${problema(r)} Vou continuar tentando. ${ACIMA}`, allowedMentions: { parse: [] } });
  }).catch((e) => console.error('cargos', uid, e));
}
/* O cargo da patente, achado pela sigla no nome: posto "SD" acha "「SD」 Soldado". Sem ele, vai só a sigla. */
function patente(m, posto) {
  const limpo = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase(), partes = (t) => limpo(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');
  const sigla = partes(posto), c = sigla && m.roles.cache.filter((r) => r.id !== m.guild.id && ` ${partes(r.name)} `.includes(` ${sigla} `)).sort((x, y) => y.comparePositionTo(x)).first();
  return c ? `<@&${c.id}>` : posto;
}
/* O texto da advertência, no canal escolhido em /configurar advertencias. A imagem fica só no site. */
async function mandarTexto(m, d, ativas) {
  const id = estado.config.mensagem?.[0]; if (!id) return '\n⚠️ Nada foi postado no Discord, porque falta escolher o canal da mensagem em `/configurar advertencias`.';
  const n = contar(ativas, d.grau), dele = cargosDe(d.grau, n), classe = citar(dele.length ? dele : cargosDe('todas', ativas.length)) || `${n}ª advertência ${INFRACOES[d.grau].nome.toLowerCase()}`;
  try {
    await servidor().channels.cache.get(id).send({ content: `## ⚠️ ADVERTÊNCIA — BOPE ⚠️\n> **QRA:** <@${m.id}>\n> **Passaporte:** ${d.rg}\n> **Patente:** ${patente(m, d.posto)}\n> **Classificação:** ${classe}${d.exoneracao ? ' (**exoneração imediata**)' : ''}\n\n### ⚖️ MOTIVO\n> ${d.infracao}\n\n### 📝 DESCRIÇÃO\n> ${d.observacao || 'Sem descrição.'}`, allowedMentions: { users: [m.id] } });
    return `\nA mensagem está em <#${id}>.`;
  } catch (e) { console.error('texto da advertência:', e.message); return `\n⚠️ Não consegui escrever a mensagem em <#${id}>. Confira se o canal existe e se o bot pode ver e enviar mensagens nele.`; }
}
export async function advertencia(i, grau) {
  soChefe(i.member);
  const u = i.fields.getSelectedUsers('quem', true).first(), m = servidor().members.cache.get(u.id) || await servidor().members.fetch(u.id).catch(() => null);
  const a = m && lerApelido(m.displayName);
  if (!a) throw new Aviso(`O apelido de <@${u.id}> precisa estar no formato \`[POSTO] Nome [RG]\`, porque o nome, o posto e o RG vêm dele.`);
  const n = +i.fields.getStringSelectValues('item')[0], obs = campo(i, 'observacao').replace(/\s+/g, ' '), g = INFRACOES[grau], exonera = grau === 'grave' && i.fields.getCheckbox('exoneracao');
  const d = { ...a, grau, item: n, infracao: g.itens[n - 1], ...(obs && { observacao: obs }), ...(exonera && { exoneracao: true }), ...await lerAssina(i), criado: AGORA, por: quemE(i.member), origem: 'bot' };
  // Quem é militar recebe na própria conta, e assim vê a advertência no site. Os outros ficam em "externo".
  const mid = temCargo(m, 'militar') ? (await contaDe(m)).id : lista(await ler('contas')).find((c) => !c.excluida && c.rg === a.rg)?.id || 'externo';
  const ativas = [...dela(await registradas(), mid, a.rg), d], total = (k) => contar(ativas, k);
  await gravar(`advertencias/${mid}/${novoId()}`, d);
  const cargos = await cargosNaHora(m, mid, a.rg), texto = await mandarTexto(m, d, ativas);
  return `Advertência aplicada em <@${u.id}> e registrada no site. Total: leves ${total('leve')}, médias ${total('media')}, graves ${total('grave')}.${cargos}${texto}`;
}
