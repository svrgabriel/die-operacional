/* /configurar: os canais e cargos que o bot usa, escolhidos dentro do Discord. Ficam em corregedoria/bot/config. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, LabelBuilder, RoleSelectMenuBuilder } from 'discord.js';
import { mudar } from './banco.mjs';
import { admin, Aviso, estado, formulario, servidor } from './base.mjs';
import { PATENTES } from './regras.mjs';
import { ehUpamento, menuUpamento } from './upamento.mjs';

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
  // /configurar upamento: um botão para cada uma destas partes. p_<patente> é o cargo dela; x_<patente>, os que vêm junto
  upamento: [
    ['upamento', 'Canal do /upamento', 'O comando só funciona nele', 1, [ChannelType.GuildText]],
    ['promocoes', 'Boletim de promoção', 'Onde o boletim é postado. Vazio: usa o canal do /upamento', 1, [ChannelType.GuildText]],
    ['promove', 'Pode promover', 'Quem usa o /upamento, só para patentes abaixo da própria. Administradores sempre podem', 25],
    ['topo', 'Promove e rebaixa sem limite', 'Quem está acima de Coronel, como o comando-geral. Vale para todas as patentes', 25],
    ['marca', 'Cargo marcado no fim do boletim', 'Como @BOPE. Notifica uma vez por lista. Opcional', 1],
  ],
  rebaixamento: [
    ['rebaixamento', 'Canal do /rebaixamento', 'O comando só funciona nele. Vazio: usa o canal do /upamento', 1, [ChannelType.GuildText]],
    ['boletimBaixa', 'Comunicado de rebaixamento', 'Onde o comunicado é postado. Vazio: usa o canal do boletim de promoção', 1, [ChannelType.GuildText]],
    ['rebaixa', 'Pode rebaixar', 'Quem usa o /rebaixamento, só com quem está abaixo da própria patente', 25],
  ],
  ...Object.fromEntries([[0, 5], [5, 10], [10, 13]].flatMap(([a, b], n) => [
    [`patentes-${n + 1}`, PATENTES.slice(a, b).map((p) => ['p_' + p.id, p.nome, `O cargo da patente. No apelido, fica [${p.sigla}]`, 1])],
    [`extras-${n + 1}`, PATENTES.slice(a, b).filter((p) => p.id !== 'rct').map((p) => ['x_' + p.id, `A mais em ${p.nome}`, 'Cargos que a pessoa também recebe ao chegar nesta patente. Opcional', 25])],
  ])),
  // /configurar quantidade: leve1 a leve5, e o mesmo para media, grave e todas (a soma das três)
  ...Object.fromEntries(Object.entries(GRAUS).map(([g, nome]) => ['quantidade-' + g, [1, 2, 3, 4, 5].map((n) => [g + n, `${n}ª advertência${nome && ' ' + nome}`, n === 5 ? 'E da 5ª em diante' : 'Troca o cargo do número anterior', 25])])),
};
const ENTREGA = /^([px]_\w+|recruta|tirar|(leve|media|grave|todas)\d?)$/;   // cargos que o bot dá às pessoas
const CARTAO = ['punicoes', 'reuniao'];   // e em que posta cartões
const REAGE = ['tags', 'reuniao'];   // canais em que o bot põe reações
/* O que o formulário sugere enquanto nada daquela parte foi escolhido: o cargo que tem o nome da patente, se for um só, e os três cargos a mais pedidos */
const A_MAIS = { x_sd: 'caveira', x_ten2: 'oficial', x_maj: 'comando', marca: 'bope' };
const limpa = (t) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function sugestoes(parte) {
  if (!/^(upamento$|patentes-|extras-)/.test(parte) || CAMPOS[parte].some(([id]) => estado.config[id]?.length)) return {};
  const cargos = servidor().roles.cache.filter((r) => !r.managed && r.id !== servidor().id);
  return Object.fromEntries(CAMPOS[parte].filter(([, , , , tipos]) => !tipos).map(([id]) => {
    const p = PATENTES.find((x) => 'p_' + x.id === id), rs = cargos.filter((r) => (p ? p.nomes.test(limpa(r.name)) : limpa(r.name) === A_MAIS[id]));
    return [id, rs.size === 1 ? [rs.first().id] : []];
  }).filter(([, v]) => v.length));
}
const soAdmin = (m) => { if (!admin(m)) throw new Aviso('Só um administrador pode fazer isso.'); };
/* marcados=false: sem mostrar o que já está escolhido, caso o Discord recuse */
export function formConfig(i, parte, marcados = true) {
  soAdmin(i.member);
  const g = servidor(), sugere = sugestoes(parte);
  return formulario('configurar:' + parte, `Configurar ${{ reuniao: 'reunião', horas: 'horas do ponto', fotos: 'fotos dos recrutas', advertencias: 'advertências', upamento: 'upamento' }[parte] || parte.replace('-', ', ').replace('media', 'média')}`, CAMPOS[parte].map(([id, nome, dica, max, tipos]) => {
    const l = new LabelBuilder().setLabel(nome).setDescription(dica), onde = tipos ? g.channels.cache : g.roles.cache, ja = marcados ? (estado.config[id]?.length ? estado.config[id] : sugere[id] || []).filter((x) => onde.has(x)) : [];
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
  // Uma pessoa com um cargo que vale por duas patentes, ou por patente e cargo a mais, não teria para onde subir
  if (/^(patentes|extras)-/.test(parte)) {
    const c = { ...estado.config, ...novo }, usos = {};
    for (const p of PATENTES) for (const x of c['p_' + p.id] || []) (usos[x] ||= []).push(p.nome);
    for (const p of PATENTES) for (const x of c['x_' + p.id] || []) if (usos[x]) usos[x].push(`a mais em ${p.nome}`);
    const rep = Object.entries(usos).find(([, u]) => u.length > 1);
    if (rep) throw new Aviso(`O cargo <@&${rep[0]}> está em mais de um lugar: ${rep[1].join(', ')}. Deixe em um só.`);
  }
  await mudar(Object.fromEntries(Object.entries(novo).map(([k, v]) => [`bot/config/${k}`, v.length ? v : null])));
  Object.assign(estado.config, novo);
  const porQtd = (g) => [1, 2, 3, 4, 5].some((n) => estado.config[g + n]?.length);
  for (const g of ['leve', 'media', 'grave']) if (['advertencias', 'quantidade-' + g].includes(parte) && estado.config[g]?.length && porQtd(g)) alertas.push(`A advertência ${GRAUS[g]} segue os cargos por quantidade. Para valer o cargo único dela, esvazie \`/configurar quantidade\`.`);
  const content = (extra = []) => ['Configuração salva.', ...linhas, ...extra, ...alertas].join('\n');
  const botao = (qual, nome) => [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('abrir:config:' + qual).setLabel(nome).setStyle(ButtonStyle.Primary))];
  if (parte === 'canais') return { content: content([`**Desligamentos:** ${(estado.config.desligamentos || []).map((x) => `<#${x}>`).join(', ') || 'não escolhido'}. Para escolher, use o botão abaixo.`]), components: botao('desligamentos', 'Escolher o canal dos desligamentos') };
  if (ehUpamento(parte)) return { ...menuUpamento(i, ['Configuração salva.', ...alertas, '']), resumo: content() };
  if (parte !== 'cargos') return content();
  return { content: content([`**Mexe nas horas do ponto:** ${(estado.config.horas || []).map((x) => `<@&${x}>`).join(', ') || 'só administradores'}. Para escolher, use o botão abaixo.`]),
    components: botao('horas', 'Escolher quem mexe nas horas') };
}
