/* /blacklist e /advertencia: formulário, registro no site e imagem no canal */
import { CheckboxBuilder, LabelBuilder, StringSelectMenuBuilder, UserSelectMenuBuilder } from 'discord.js';
import { AGORA, gravar, ler, mudar } from './banco.mjs';
import { desenhar, INFRACOES } from './atos.mjs';
import { Aviso, campo, campoRG, canal, contaDe, estado, formulario, quemE, servidor, soChefe, temCargo, texto, trava } from './base.mjs';
import { lerApelido, lista, novoId } from './regras.mjs';

/* ---------- assinatura: "DJ, Comandante-Geral". Fica guardada para a próxima vez. ---------- */
function campoAssina(m) {
  const a = lerApelido(m.displayName);
  return texto('assina', 'Quem assina', { max: 80, valor: estado.assina[m.id] || (a ? `${a.nome}, ${a.posto}` : ''), dica: 'Nome e posto, separados por vírgula', exemplo: 'DJ, Comandante-Geral' });
}
async function lerAssina(i) {
  const t = campo(i, 'assina'), m = t.match(/^(.{1,40}?)\s*,\s*(.{1,40})$/);
  if (!m) throw new Aviso('Em "Quem assina", escreva o nome e o posto separados por vírgula. Exemplo: `DJ, Comandante-Geral`.');
  if (estado.assina[i.user.id] !== t) { await mudar({ [`bot/assina/${i.user.id}`]: t }); estado.assina[i.user.id] = t; }
  return { assina: m[1], assinaPosto: m[2] };
}
/* Primeiro a imagem, depois o banco, por último o canal: se o desenho falhar, nada fica registrado pela metade */
async function publicar(tipo, onde, d, mensagem, mencoes = []) {
  const c = await canal('punicoes'), png = await desenhar(tipo, { ...d, criado: Date.now() });
  await gravar(onde, d);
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
  const c = await publicar('advertencia', `advertencias/${mid}/${novoId()}`, d, `<@${u.id}> recebeu uma advertência ${g.nome.toLowerCase()}.\nTotal: leves ${total('leve')}, médias ${total('media')}, graves ${total('grave')}.`, [u.id]);
  return `Advertência aplicada em <@${u.id}>. A imagem está em <#${c.id}>.`;
}
