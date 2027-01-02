/* /configurar: os canais e cargos que o bot usa, escolhidos dentro do Discord. Ficam em corregedoria/bot/config. */
import { ChannelSelectMenuBuilder, ChannelType, LabelBuilder, RoleSelectMenuBuilder } from 'discord.js';
import { mudar } from './banco.mjs';
import { admin, Aviso, estado, formulario, servidor } from './base.mjs';

const CAMPOS = {
  canais: [
    ['patrulha', 'Calls de patrulhamento', 'O ponto só funciona nelas', 25, [ChannelType.GuildVoice, ChannelType.GuildStageVoice]],
    ['aviso', 'Avisos de quem está sem ponto', 'De preferência, um canal fechado', 1, [ChannelType.GuildText]],
    ['ausencias', 'Ausências', 'Onde os pedidos aparecem e são respondidos', 1, [ChannelType.GuildText]],
    ['punicoes', 'Blacklist e advertências', 'Onde as imagens são postadas', 1, [ChannelType.GuildText]],
    ['tags', 'Pedidos de tag', 'De preferência, um canal só do comando', 1, [ChannelType.GuildText]],
  ],
  cargos: [
    ['militar', 'Militar', 'Quem bate ponto, pede ausência e é cobrado', 25],
    ['recruta', 'Recruta', 'Os cargos que o /tag entrega, todos de uma vez', 25],
    ['comando', 'Comando', 'Quem aprova pedidos e aplica punições', 25],
    ['pontos', 'Vê os pontos de todos', 'Administradores sempre veem', 25],
  ],
  // À parte porque o Discord só aceita 5 campos por formulário
  reuniao: [
    ['reuniao', 'Avisos de reunião', 'Onde o aviso é postado, com as reações', 1, [ChannelType.GuildText]],
    ['esperados', 'Esperados nas reuniões', 'Quem entra na lista de faltas se não aparecer', 25],
    ['marcar', 'Pode marcar reuniões', 'Quem usa o /reuniao. Administradores sempre podem', 25],
  ],
  advertencias: [
    ['leve', 'Advertência leve', 'Os cargos que a pessoa recebe', 25],
    ['media', 'Advertência média', 'Os cargos que a pessoa recebe', 25],
    ['grave', 'Advertência grave', 'Os cargos que a pessoa recebe', 25],
  ],
};
const ENTREGA = ['recruta', 'leve', 'media', 'grave'];   // cargos que o bot dá às pessoas
const REAGE = ['tags', 'reuniao'];   // canais em que o bot põe reações
const soAdmin = (m) => { if (!admin(m)) throw new Aviso('Só um administrador pode fazer isso.'); };
/* marcados=false: sem mostrar o que já está escolhido, caso o Discord recuse */
export function formConfig(i, parte, marcados = true) {
  soAdmin(i.member);
  const g = servidor();
  return formulario('configurar:' + parte, `Configurar ${{ reuniao: 'reunião', advertencias: 'advertências' }[parte] || parte}`, CAMPOS[parte].map(([id, nome, dica, max, tipos]) => {
    const l = new LabelBuilder().setLabel(nome).setDescription(dica), onde = tipos ? g.channels.cache : g.roles.cache, ja = marcados ? (estado.config[id] || []).filter((x) => onde.has(x)) : [];
    if (tipos) return l.setChannelSelectMenuComponent(new ChannelSelectMenuBuilder().setCustomId(id).setChannelTypes(...tipos).setMaxValues(max).setRequired(false).setDefaultChannels(ja));
    return l.setRoleSelectMenuComponent(new RoleSelectMenuBuilder().setCustomId(id).setMaxValues(max).setRequired(false).setDefaultRoles(ja));
  }));
}
export async function configurar(i, parte) {
  soAdmin(i.member);
  const novo = {}, linhas = [], alertas = [], eu = servidor().members.me;
  for (const [id, nome, , , tipos] of CAMPOS[parte]) {
    const v = [...((tipos ? i.fields.getSelectedChannels(id) : i.fields.getSelectedRoles(id))?.keys() || [])];
    if (!tipos && v.includes(servidor().id)) throw new Aviso('Escolha um cargo de verdade, não o @everyone.');
    novo[id] = v; linhas.push(`**${nome}:** ${v.map((x) => (tipos ? `<#${x}>` : `<@&${x}>`)).join(', ') || 'não escolhido'}`);
    for (const x of v) {
      if (tipos) { const p = servidor().channels.cache.get(x)?.permissionsFor(eu); if (!p?.has(id === 'patrulha' ? ['ViewChannel'] : ['ViewChannel', 'SendMessages', 'AttachFiles', ...(REAGE.includes(id) ? ['AddReactions', 'ReadMessageHistory'] : [])])) alertas.push(`⚠️ O bot não tem acesso a <#${x}>. Libere "Ver canal"${id === 'patrulha' ? '' : ', "Enviar mensagens", "Anexar arquivos"' + (REAGE.includes(id) ? ', "Adicionar reações" e "Ver histórico de mensagens"' : '')} para ele.`); }
      else if (ENTREGA.includes(id) && !servidor().roles.cache.get(x)?.editable) alertas.push(`⚠️ Para entregar <@&${x}>, o cargo do bot precisa ficar acima dele em Configurações do servidor > Cargos, com a permissão "Gerenciar cargos".`);
    }
  }
  await mudar(Object.fromEntries(Object.entries(novo).map(([k, v]) => [`bot/config/${k}`, v.length ? v : null])));
  Object.assign(estado.config, novo);
  return ['Configuração salva.', ...linhas, ...alertas].join('\n');
}
