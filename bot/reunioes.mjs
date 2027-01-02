/* /reuniao: marca a reunião, posta o aviso com ✅ e ❌ e, passada a tolerância, manda a lista de faltas no privado de quem marcou.
   Fica tudo em corregedoria/bot/reunioes, para o bot poder reiniciar entre o aviso e a reunião. Apagar o aviso cancela a reunião. */
import { ChannelSelectMenuBuilder, ChannelType, EmbedBuilder, LabelBuilder } from 'discord.js';
import { ler, mudar } from './banco.mjs';
import { admin, Aviso, campo, canal, cliente, contaNoSite, estado, formulario, NAO, precisa, servidor, SIM, temCargo, texto, VERMELHO } from './base.mjs';
import { ausente, DIA, HORA, lerData, lerHora, MINUTO, novoId } from './regras.mjs';

const TOLERANCIA = 15 * MINUTO;   // para chegar na call
const ATRASO = 30 * MINUTO;       // se o bot voltar depois disso, a presença na call já não diz nada
const CALLS = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];

const podeMarcar = (m) => { if (!admin(m) && !temCargo(m, 'marcar')) throw new Aviso('Você não tem o cargo que marca reuniões. Um administrador escolhe esse cargo em `/configurar reuniao`.'); };
export const formReuniao = (i) => { podeMarcar(i.member); return formulario('reuniao', 'Marcar reunião', [
  texto('dia', 'Dia', { max: 10, exemplo: 'dd/mm/aaaa' }), texto('hora', 'Horário', { max: 5, exemplo: '19h30', dica: 'Horário de Brasília' }), texto('nome', 'Nome da reunião', { max: 100 }), texto('descricao', 'Descrição', { max: 1000, longo: true }),
  new LabelBuilder().setLabel('Call da reunião').setDescription('Onde a presença é conferida, 15 minutos depois do horário').setChannelSelectMenuComponent(new ChannelSelectMenuBuilder().setCustomId('call').setChannelTypes(...CALLS))]); };

const BR = { timeZone: 'America/Sao_Paulo' };
const quandoE = (t) => `${new Date(t).toLocaleDateString('pt-BR', { ...BR, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}, às ${horaDe(t)}`;
const horaDe = (t) => new Date(t).toLocaleTimeString('pt-BR', { ...BR, hour: '2-digit', minute: '2-digit' });

export async function marcar(i) {
  podeMarcar(i.member);
  const cargos = precisa('esperados'), c = await canal('reuniao'), dia = lerData(campo(i, 'dia')), hora = lerHora(campo(i, 'hora')), nome = campo(i, 'nome'), descricao = campo(i, 'descricao');
  if (dia === null) throw new Aviso('Não entendi o dia. Escreva no formato dia/mês/ano, como `28/12/2026`.');
  if (hora === null) throw new Aviso('Não entendi o horário. Escreva como `19h`, `19h30` ou `19:30`.');
  if (!nome || !descricao) throw new Aviso('Preencha o nome e a descrição.');
  const quando = dia + 3 * HORA + hora;   // o dia vem como meia-noite UTC; Brasília fica 3 horas atrás
  if (quando <= Date.now()) throw new Aviso('Esse dia e horário já passaram.');
  if (quando - Date.now() > 366 * DIA) throw new Aviso('A reunião está a mais de um ano. Confira o ano.');
  const call = servidor().channels.cache.get(i.fields.getSelectedChannels('call', true).firstKey());
  if (!call?.viewable) throw new Aviso('O bot não consegue ver essa call. Libere "Ver canal" para ele ou escolha outra.');
  const seg = quando / 1000;
  let msg;
  try {
    msg = await c.send({
      content: cargos.map((x) => `<@&${x}>`).join(' '), allowedMentions: { roles: cargos },
      embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle(`📅 ${nome}`).setDescription(descricao).addFields(
        { name: 'Quando', value: `${quandoE(quando)}, no horário de Brasília (<t:${seg}:R>)` }, { name: 'Onde', value: `<#${call.id}>`, inline: true }, { name: 'Marcada por', value: `<@${i.user.id}>`, inline: true },
        { name: 'Você vai?', value: `${SIM} Confirmo a participação\n${NAO} Não vou conseguir comparecer\n\nA presença na call é conferida às ${horaDe(quando + TOLERANCIA)}.` })],
    });
  } catch (e) { console.error(e); throw new Aviso(`O bot não consegue escrever em <#${c.id}>. Confira as permissões dele no canal.`); }
  const id = novoId(), r = { quando, nome, call: call.id, canal: c.id, msg: msg.id, autor: i.user.id };
  try { await mudar({ [`bot/reunioes/${id}`]: r }); } catch (e) { await msg.delete().catch(() => {}); throw e; }
  estado.reunioes[id] = r;
  let fim = '';
  try { await msg.react(SIM); await msg.react(NAO); } catch (e) { console.error('reações da reunião:', e.message); fim = '\n⚠️ Não consegui pôr as reações. Libere "Adicionar reações" e "Ver histórico de mensagens" para o bot no canal, ou ponha ✅ e ❌ você mesmo.'; }
  return `Reunião marcada em <#${c.id}>. Às ${horaDe(quando + TOLERANCIA)} eu confiro a call e mando a lista de faltas no seu privado. Para cancelar, apague o aviso.${fim}`;
}

/* Pelo site. No Discord, basta apagar o aviso. */
export async function cancelarReuniao(i, id) {
  podeMarcar(i.member);
  const r = Object.hasOwn(estado.reunioes, id) && estado.reunioes[id];
  if (!r || r.quando <= Date.now()) throw new Aviso('Esta reunião já começou ou foi cancelada.');
  if (r.autor !== i.user.id && !admin(i.member)) throw new Aviso('Só quem marcou a reunião ou um administrador pode cancelar.');
  try { await servidor().channels.cache.get(r.canal)?.messages.delete(r.msg); }
  catch (e) { if (e.code !== 10008) { console.error('cancelar reunião:', e.message); throw new Aviso(`Não consegui apagar o aviso em <#${r.canal}>. Apague à mão, e a reunião fica cancelada.`); } }   // 10008: já apagado
  await mudar({ [`bot/reunioes/${id}`]: null }); delete estado.reunioes[id];
  return `Reunião ${r.nome} cancelada, e o aviso foi apagado.`;
}

/* Guarda a última resposta de cada um, para quem muda de ideia e deixa as duas reações */
export async function respondeu({ guild_id, user_id, message_id, emoji }) {
  if (guild_id !== estado.servidor || user_id === cliente.user.id || ![SIM, NAO].includes(emoji.name)) return;
  const id = Object.keys(estado.reunioes).find((x) => estado.reunioes[x].msg === message_id); if (!id) return;
  (estado.reunioes[id].resp ||= {})[user_id] = emoji.name === SIM;
  await mudar({ [`bot/reunioes/${id}/resp/${user_id}`]: emoji.name === SIM });
}
/* Todos que reagiram com um emoji, de 100 em 100 */
async function reacoes(r, nome) {
  const ids = [];
  for (let depois = '0'; ;) {
    const us = await cliente.rest.get(`/channels/${r.canal}/messages/${r.msg}/reactions/${encodeURIComponent(nome)}`, { query: new URLSearchParams({ limit: '100', after: depois }) });
    ids.push(...us.filter((u) => !u.bot).map((u) => u.id));
    if (us.length < 100) return new Set(ids);
    depois = us.at(-1).id;
  }
}

async function faltas(r) {
  const naCall = new Set(servidor().voiceStates.cache.filter((v) => v.channelId === r.call).keys());   // antes de tudo, para valer a hora certa
  const [sim, nao, membros, aus, contas] = [await reacoes(r, SIM), await reacoes(r, NAO), await servidor().members.fetch(), await ler('ausencias'), await ler('contas')];
  const acha = contaNoSite(contas), confirmou = [], calado = [];
  for (const [id, m] of membros) {
    if (m.user.bot || naCall.has(id) || !(sim.has(id) || temCargo(m, 'esperados')) || ausente(aus?.[acha(m)])) continue;
    const vai = sim.has(id) && nao.has(id) ? r.resp?.[id] ?? true : sim.has(id) ? true : nao.has(id) ? false : null;
    if (vai !== false) (vai ? confirmou : calado).push(`<@${id}> (${m.displayName})`);
  }
  return { confirmou, calado };
}
/* Parte o texto em mensagens de até 2000 letras, sem cortar linhas */
function partes(linhas) {
  const ps = ['']; for (const l of linhas) { if (ps.at(-1).length + l.length > 1900) ps.push(''); ps[ps.length - 1] += l + '\n'; }
  return ps;
}
async function conferir(id, r) {
  const atraso = Date.now() - r.quando - TOLERANCIA, titulo = `**${r.nome}**, ${quandoE(r.quando)}`;
  if (atraso > ATRASO) return [`${titulo}\nNão consegui conferir a presença: eu estava desligado no horário.`];
  let f;
  try { f = await faltas(r); } catch (e) { if (e.code === 10008 || e.code === 10003) return null; throw e; }   // aviso ou canal apagado: reunião cancelada
  const bloco = (t, ls) => (ls.length ? [`\n**${t} (${ls.length})**`, ...ls] : []);
  return partes([titulo, `Quem não estava em <#${r.call}> às ${horaDe(Date.now())}:`, ...(f.confirmou.length + f.calado.length ? [] : ['\nNinguém faltou.']), ...bloco('Confirmou e não veio', f.confirmou), ...bloco('Não reagiu e não veio', f.calado)]);
}
/* De 30 em 30 segundos. A lista é guardada antes do envio: se o privado estiver fechado, tenta de novo por um dia sem conferir outra vez. */
export async function conferirReunioes() {
  if (!servidor()?.available) return;
  for (const [id, r] of Object.entries(estado.reunioes)) {
    if (Date.now() < (r.tentar || r.quando + TOLERANCIA)) continue;
    try {
      if (!r.lista) {
        const lista = await conferir(id, r);
        if (!lista) { await mudar({ [`bot/reunioes/${id}`]: null }); delete estado.reunioes[id]; continue; }
        await mudar({ [`bot/reunioes/${id}/lista`]: lista }); r.lista = lista;
      }
      try { const u = await cliente.users.fetch(r.autor); while (r.lista.length) { await u.send({ content: r.lista[0], allowedMentions: { parse: [] } }); r.lista.shift(); } }
      catch (e) {
        if (e.code !== 50007) throw e;   // 50007: privado fechado
        if (!r.tentar) await servidor().channels.cache.get(r.canal)?.send({ content: `<@${r.autor}>, não consegui mandar a lista da reunião **${r.nome}**: seu privado está fechado para este servidor. Abra em Configurações de privacidade do servidor, e eu tento de novo a cada 10 minutos.`, allowedMentions: { users: [r.autor] } }).catch((x) => console.error('aviso da reunião:', x.message));
        if (Date.now() < r.quando + DIA) { r.tentar = Date.now() + 10 * MINUTO; await mudar({ [`bot/reunioes/${id}/tentar`]: r.tentar }); continue; }
      }
      await mudar({ [`bot/reunioes/${id}`]: null }); delete estado.reunioes[id];
    } catch (e) { console.error('reunião', id, e); }
  }
}
