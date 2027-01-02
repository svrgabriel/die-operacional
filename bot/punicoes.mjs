/* /blacklist e /advertencia: formulário, registro no site e imagem no canal */
import { CheckboxBuilder, LabelBuilder, StringSelectMenuBuilder, UserSelectMenuBuilder } from 'discord.js';
import { AGORA, gravar, ler, mudar } from './banco.mjs';
import { desenhar, INFRACOES } from './atos.mjs';
import { Aviso, campo, campoRG, canal, contaDe, estado, formulario, quemE, servidor, soChefe, temCargo, texto, trava } from './base.mjs';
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
/* Primeiro a imagem, depois o banco, por último o canal: se o desenho falhar, nada fica registrado pela metade */
async function publicar(tipo, onde, d, mensagem, mencoes = [], aoGravar = async () => {}) {
  const c = await canal('punicoes'), png = await desenhar(tipo, { ...d, criado: Date.now() });
  await gravar(onde, d);
  await aoGravar();
  try { await c.send({ content: mensagem, files: [{ attachment: png, name: `${tipo}-${d.rg}.png` }], allowedMentions: { users: mencoes } }); }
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
    const c = await publicar('blacklist', 'blacklist/' + novoId(), d, '');
    return `${d.nome} (RG ${rg}) entrou na blacklist. A imagem está em <#${c.id}>.`;
  });
}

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
/* Entrega os cargos escolhidos em /configurar advertencias. Devolve o que o comando precisa saber: a advertência já está registrada, então uma falha aqui não a desfaz.
   Em bot/punidos fica o que tirar quando a advertência sair: só os cargos que a pessoa ainda não tinha. */
const darCargos = (m, grau, mid, rg) => trava('cargos:' + m.id, async () => {
  const ids = estado.config[grau] || [], falhas = [];
  if (!ids.length) return `\nNenhum cargo foi entregue, porque falta escolher o da advertência ${INFRACOES[grau].nome.toLowerCase()} em \`/configurar advertencias\`.`;
  const antes = estado.punidos[m.id] || {}, dele = Object.values(antes).flatMap((p) => p.cargos);
  const cargos = [...new Set([...(antes[grau]?.cargos || []), ...ids.filter((id) => dele.includes(id) || !m.roles.cache.has(id))])];
  if (cargos.length) {
    const p = { mid, rg, cargos };
    estado.punidos[m.id] = { ...antes, [grau]: p };
    await mudar({ [`bot/punidos/${m.id}/${grau}`]: p }).catch((e) => console.error('punidos:', e.message));
  }
  for (const id of ids) try { await m.roles.add(id); } catch (e) { console.error('cargo da advertência:', e.message); falhas.push(id); }
  const dados = ids.filter((id) => !falhas.includes(id));
  return (dados.length ? `\n${dados.length > 1 ? 'Cargos entregues' : 'Cargo entregue'}: ${citar(dados)}.` : '')
    + (falhas.length ? `\n⚠️ Não consegui dar ${citar(falhas)}. Entregue à mão. ${ACIMA}` : '');
});
const citar = (ids) => ids.map((id) => `<@&${id}>`).join(', ');
const ACIMA = 'Em Configurações do servidor > Cargos, o cargo do bot precisa ficar acima, com a permissão "Gerenciar cargos".';
/* De 10 em 10 minutos: o admin excluiu a advertência no site. O cargo sai se não sobrou outra da mesma gravidade. */
export async function conferirCargos() {
  const fila = Object.entries(estado.punidos); if (!fila.length) return;
  const todas = Object.entries(await ler('advertencias') || {}).flatMap(([mid, l]) => lista(l).map((a) => ({ ...a, mid })));
  for (const [uid, visto] of fila) await trava('cargos:' + uid, async () => {
    if (estado.punidos[uid] !== visto) return;   // recebeu outra agora: fica para a próxima volta
    const vale = ([grau, p]) => todas.some((a) => a.grau === grau && (a.rg === p.rg || (a.mid === p.mid && p.mid !== 'externo')));
    const saem = Object.entries(visto).filter((x) => !vale(x)); if (!saem.length) return;
    const ficam = Object.entries(visto).filter(vale), presos = ficam.flatMap(([, p]) => p.cargos);
    const m = await servidor().members.fetch(uid).catch((e) => { if (e.code === 10007) return null; throw e; });   // 10007: saiu do servidor
    for (const [grau, p] of saem) {
      const falhas = [];
      if (m) for (const id of p.cargos) if (!presos.includes(id)) try { await m.roles.remove(id); } catch (e) { if (e.code !== 10011) { console.error('tirar cargo:', e.message); falhas.push(id); } }   // 10011: cargo apagado
      if (!falhas.length) { await mudar({ [`bot/punidos/${uid}/${grau}`]: null }); delete visto[grau]; continue; }
      if (p.avisou) continue;
      await mudar({ [`bot/punidos/${uid}/${grau}/avisou`]: true }); p.avisou = true;
      await (await canal('punicoes')).send({ content: `⚠️ A advertência ${INFRACOES[grau].nome.toLowerCase()} de <@${uid}> foi excluída no site, mas não consegui tirar ${citar(falhas)}. Vou continuar tentando. ${ACIMA}`, allowedMentions: { parse: [] } });
    }
    if (!Object.keys(visto).length) delete estado.punidos[uid];
  }).catch((e) => console.error('cargos', uid, e));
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
  const antes = Object.values(await ler('advertencias') || {}).flatMap(lista).filter((x) => x.rg === a.rg), total = (k) => antes.filter((x) => x.grau === k).length + (k === grau);
  let cargos;
  const c = await publicar('advertencia', `advertencias/${mid}/${novoId()}`, d, `<@${u.id}> recebeu uma advertência ${g.nome.toLowerCase()}.\nTotal: leves ${total('leve')}, médias ${total('media')}, graves ${total('grave')}.`, [u.id], async () => { cargos = await darCargos(m, grau, mid, a.rg); });
  return `Advertência aplicada em <@${u.id}>. A imagem está em <#${c.id}>.${cargos}`;
}
