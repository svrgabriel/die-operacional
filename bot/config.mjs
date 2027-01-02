/* /configurar: os canais e cargos que o bot usa, escolhidos dentro do Discord. Ficam em corregedoria/bot/config. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, LabelBuilder, RoleSelectMenuBuilder } from 'discord.js';
import { mudar } from './banco.mjs';
import { admin, Aviso, estado, formulario, servidor } from './base.mjs';

const GRAUS = { leve: 'leve', media: 'média', grave: 'grave', todas: '' };
export const CAMPOS = {
  canais: [
    ['patrulha', 'Calls de patrulhamento', 'O ponto só funciona nelas', 25, [ChannelType.GuildVoice, ChannelType.GuildStageVoice]],
    ['aviso', 'Avisos de quem está sem ponto', 'De preferência, um canal fechado', 1, [ChannelType.GuildText]],
    ['ausencias', 'Ausências', 'Onde os pedidos aparecem e são respondidos', 1, [ChannelType.GuildText]],
    ['punicoes', 'Blacklist', 'Onde a imagem é postada e sai aviso de problema com cargos', 1, [ChannelType.GuildText]],
    ['tags', 'Pedidos de tag', 'De preferência, um canal só do comando', 1, [ChannelType.GuildText]],
  ],
  // A sexta do /configurar canais, aberta pelo botão da resposta
  desligamentos: [['desligamentos', 'Desligamentos', 'Onde a mensagem do /desligamento é postada', 1, [ChannelType.GuildText]]],
  cargos: [
    ['militar', 'Militar', 'Quem bate ponto, pede ausência e é cobrado', 25],
    ['recruta', 'Recruta', 'Os cargos que o /tag entrega, todos de uma vez', 25],
    ['tirar', 'Sai quando a tag é aprovada', 'O cargo que a pessoa ganha ao entrar no servidor. Opcional', 25],
    ['comando', 'Comando', 'Quem aprova pedidos e aplica punições', 25],
    ['pontos', 'Vê os pontos de todos', 'Administradores sempre veem', 25],
  ],
  // A sexta do /configurar cargos, aberta pelo botão da resposta
  horas: [['horas', 'Mexe nas horas do ponto', 'Adiciona, remove e zera pelo /pontos. Administradores sempre podem', 25]],
  // À parte porque o Discord só aceita 5 campos por formulário
  reuniao: [
    ['reuniao', 'Avisos de reunião', 'Onde o aviso é postado, com as reações', 1, [ChannelType.GuildText]],
    ['esperados', 'Esperados nas reuniões', 'Quem entra na lista de faltas se não aparecer', 25],
    ['marcar', 'Pode marcar reuniões', 'Quem usa o /reuniao. Administradores sempre podem', 25],
  ],
  fotos: [
    ['fotos', 'Canal das fotos', 'Onde a foto aprovada é postada. Sem ele, o bot não pede fotos', 1, [ChannelType.GuildText]],
    ['conferir', 'Canal da conferência', 'Onde o responsável aprova. Vazio: usa o canal dos pedidos de tag', 1, [ChannelType.GuildText]],
    ['responsavel', 'Pode ser responsável', 'Quem aparece para o recruta escolher. Vazio: o comando', 25],
  ],
  advertencias: [
    ['mensagem', 'Mensagem da advertência', 'Onde o texto com QRA, patente e motivo é postado', 1, [ChannelType.GuildText]],
    ...['leve', 'media', 'grave'].map((g) => [g, `Advertência ${GRAUS[g]}`, 'Os cargos que a pessoa recebe, seja qual for a quantidade', 25]),
  ],
  // /configurar quantidade: leve1 a leve5, e o mesmo para media, grave e todas (a soma das três)
  ...Object.fromEntries(Object.entries(GRAUS).map(([g, nome]) => ['quantidade-' + g, [1, 2, 3, 4, 5].map((n) => [g + n, `${n}ª advertência${nome && ' ' + nome}`, n === 5 ? 'E da 5ª em diante' : 'Troca o cargo do número anterior', 25])])),
};
const ENTREGA = /^(recruta|tirar|(leve|media|grave|todas)\d?)$/;   // cargos que o bot dá às pessoas
const CARTAO = ['punicoes', 'reuniao'];   // e em que posta cartões
const REAGE = ['tags', 'reuniao'];   // canais em que o bot põe reações
const soAdmin = (m) => { if (!admin(m)) throw new Aviso('Só um administrador pode fazer isso.'); };
/* marcados=false: sem mostrar o que já está escolhido, caso o Discord recuse */
export function formConfig(i, parte, marcados = true) {
  soAdmin(i.member);
  const g = servidor();
  return formulario('configurar:' + parte, `Configurar ${{ reuniao: 'reunião', horas: 'horas do ponto', fotos: 'fotos dos recrutas', advertencias: 'advertências' }[parte] || parte.replace('-', ', ').replace('media', 'média')}`, CAMPOS[parte].map(([id, nome, dica, max, tipos]) => {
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
      if (tipos) { const p = servidor().channels.cache.get(x)?.permissionsFor(eu); if (!p?.has(id === 'patrulha' ? ['ViewChannel'] : ['ViewChannel', 'SendMessages', 'AttachFiles', ...(CARTAO.includes(id) ? ['EmbedLinks'] : []), ...(REAGE.includes(id) ? ['AddReactions', 'ReadMessageHistory'] : [])])) alertas.push(`⚠️ O bot não tem acesso a <#${x}>. Libere "Ver canal"${id === 'patrulha' ? '' : ', "Enviar mensagens", "Anexar arquivos"' + (CARTAO.includes(id) ? ', "Inserir links"' : '') + (REAGE.includes(id) ? ', "Adicionar reações" e "Ver histórico de mensagens"' : '')} para ele.`); }
      else if (ENTREGA.test(id) && !servidor().roles.cache.get(x)?.editable) alertas.push(`⚠️ Para ${id === 'tirar' ? 'tirar' : 'entregar'} <@&${x}>, o cargo do bot precisa ficar acima dele em Configurações do servidor > Cargos, com a permissão "Gerenciar cargos".`);
    }
  }
  const dois = (novo.tirar || []).filter((x) => novo.recruta.includes(x));
  if (dois.length) throw new Aviso(`O cargo ${dois.map((x) => `<@&${x}>`).join(', ')} está em "Recruta" e em "Sai quando a tag é aprovada". Deixe em um só.`);
  await mudar(Object.fromEntries(Object.entries(novo).map(([k, v]) => [`bot/config/${k}`, v.length ? v : null])));
  Object.assign(estado.config, novo);
  const porQtd = (g) => [1, 2, 3, 4, 5].some((n) => estado.config[g + n]?.length);
  for (const g of ['leve', 'media', 'grave']) if (['advertencias', 'quantidade-' + g].includes(parte) && estado.config[g]?.length && porQtd(g)) alertas.push(`A advertência ${GRAUS[g]} segue os cargos por quantidade. Para valer o cargo único dela, esvazie \`/configurar quantidade\`.`);
  const content = (extra = []) => ['Configuração salva.', ...linhas, ...extra, ...alertas].join('\n');
  const botao = (qual, nome) => [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('abrir:config:' + qual).setLabel(nome).setStyle(ButtonStyle.Primary))];
  if (parte === 'canais') return { content: content([`**Desligamentos:** ${(estado.config.desligamentos || []).map((x) => `<#${x}>`).join(', ') || 'não escolhido'}. Para escolher, use o botão abaixo.`]), components: botao('desligamentos', 'Escolher o canal dos desligamentos') };
  if (parte !== 'cargos') return content();
  return { content: content([`**Mexe nas horas do ponto:** ${(estado.config.horas || []).map((x) => `<@&${x}>`).join(', ') || 'só administradores'}. Para escolher, use o botão abaixo.`]),
    components: botao('horas', 'Escolher quem mexe nas horas') };
}
