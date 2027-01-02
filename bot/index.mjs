/* Bot do Discord do BOPE. Variáveis: DISCORD_TOKEN e BOT_SENHA. O passo a passo está no README desta pasta. */
import { EmbedBuilder, Events, GatewayDispatchEvents, InteractionContextType, MessageFlags, OAuth2Scopes, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { mudar } from './banco.mjs';
import { Aviso, carregar, cliente, estado, servidor, VERMELHO } from './base.mjs';
import { clique, cobrar, criarCanalPonto, formPainel, mudouCall, postarPainel, ronda, verPontos } from './ponto.mjs';
import { ajustar, desfazer, formsPontos, menuPontos, ranking, zerar } from './horas.mjs';
import { advertencia, blacklist, conferirCargos, confirmarDesligamento, desligamento, formAdvertencia, formBlacklist, formDesligamento } from './punicoes.mjs';
import { apagarRespondidas, ausencia, conferirAusencias, formAusencia, formLicenca, formTag, conferirTags, licenca, reagiu, responderAusencia, tag } from './pedidos.mjs';
import { conferirReunioes, formReuniao, marcar, respondeu } from './reunioes.mjs';
import { atenderFotos, conferirFotos, formOutraFoto, foto, outraFoto, publicarResponsaveis, responderFoto, zerarFotos } from './fotos.mjs';
import { atenderUpamentos, conferirUpamentos, menuUpamento, rebaixamento, upamento } from './upamento.mjs';
import { configurar, formConfig } from './config.mjs';
import { atenderSite, limparOrdens, publicar } from './site.mjs';

for (const v of ['DISCORD_TOKEN', 'BOT_SENHA']) if (!process.env[v]) { console.error(`Falta a variável ${v}.`); process.exit(1); }
process.on('unhandledRejection', (e) => console.error('erro solto:', e));
cliente.on(Events.Error, (e) => console.error('Discord:', e));

const comando = (nome, sobre, extra) => { const c = new SlashCommandBuilder().setName(nome).setDescription(sobre).setContexts(InteractionContextType.Guild); extra?.(c); return c.toJSON(); };
const soAdmin = (c) => c.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
const COMANDOS = [
  comando('tag', 'Pedir a tag de recruta'),
  comando('ausencia', 'Pedir ausência de 3 dias ou mais'),
  comando('pontos', 'Ver os pontos, o ranking e ajustar horas'),
  comando('licenca', 'Registrar a ausência de um militar, já aprovada'),
  comando('desligamento', 'Anunciar o desligamento de alguém e expulsar do servidor', (c) => c.addUserOption((o) => o.setName('usuario').setDescription('Se ainda estiver no servidor, preenche o formulário'))),
  comando('blacklist', 'Incluir alguém na blacklist', (c) => c.addUserOption((o) => o.setName('usuario').setDescription('Se ainda estiver no servidor, preenche o formulário'))),
  comando('advertencia', 'Aplicar uma advertência', (c) => { for (const [n, d] of [['leve', 'Falhas disciplinares'], ['media', 'Condutas indevidas'], ['grave', 'Infrações de alta gravidade']]) c.addSubcommand((s) => s.setName(n).setDescription(d)); }),
  comando('foto', 'Enviar a sua foto, ou pedir a de alguém', (c) => c.addUserOption((o) => o.setName('usuario').setDescription('Só para o comando: de quem é a foto'))),
  comando('reuniao', 'Marcar uma reunião, com confirmação de presença'),
  comando('upamento', 'Receber o link para promover militares pelo site'),
  comando('rebaixamento', 'Receber o link para rebaixar militares pelo site'),
  comando('painel', 'Colocar o painel do bate-ponto em um canal', soAdmin),
  comando('comandos', 'Ver os comandos do bot', (c) => c.addSubcommand((s) => s.setName('corregedoria').setDescription('Lista os comandos, o que cada um faz e quem pode usar'))),
  comando('make', 'Criar o que o bot precisa no servidor', (c) => { soAdmin(c); c.addSubcommand((s) => s.setName('bate-ponto').setDescription('Cria ou reaproveita o canal do bate-ponto, com os botões')); }),
  comando('configurar', 'Escolher os canais e cargos que o bot usa', (c) => { soAdmin(c); c.addSubcommand((s) => s.setName('canais').setDescription('Calls de patrulhamento, avisos, ausências, punições e tags')); c.addSubcommand((s) => s.setName('cargos').setDescription('Militar, recruta, comando e quem vê os pontos')); c.addSubcommand((s) => s.setName('reuniao').setDescription('Canal dos avisos, cargos esperados e quem pode marcar')); c.addSubcommand((s) => s.setName('fotos').setDescription('Canal das fotos, conferência e quem pode ser responsável')); c.addSubcommand((s) => s.setName('advertencias').setDescription('Cargo de cada gravidade e canal da mensagem')); c.addSubcommand((s) => s.setName('upamento').setDescription('Patentes, cargos a mais, canais e quem pode promover')); c.addSubcommand((s) => s.setName('rebaixamento').setDescription('Canais e quem pode rebaixar')); c.addSubcommand((s) => s.setName('quantidade').setDescription('Cargo da 1ª, 2ª, 3ª advertência…').addStringOption((o) => o.setName('de').setDescription('Quais advertências contar').setRequired(true).addChoices({ name: 'Leves', value: 'leve' }, { name: 'Médias', value: 'media' }, { name: 'Graves', value: 'grave' }, { name: 'Todas somadas', value: 'todas' }))); }),
];
const parteDe = (i) => { const s = i.options.getSubcommand(); return s === 'quantidade' ? 'quantidade-' + i.options.getString('de') : s; };
const FORMULARIOS = {
  tag: formTag, ausencia: formAusencia, licenca: formLicenca, blacklist: formBlacklist, desligamento: formDesligamento, painel: formPainel, reuniao: formReuniao,
  advertencia: (i) => formAdvertencia(i, i.options.getSubcommand()), configurar: (i) => formConfig(i, parteDe(i)),
};
/* /comandos corregedoria. Comando novo entra aqui também. */
const LISTA = [
  ['Todos', ['`/tag`: pede a tag de recruta. O comando responde com ✅ ou ❌.', '`/comandos corregedoria`: mostra esta lista.']],
  ['Militares', ['`/foto`: dá o seu link para enviar a foto pelo site. Recrutas recebem o link sozinhos quando a tag é aprovada.', '`/ausencia`: pede ausência de 3 dias ou mais. Sem resposta em 12 horas, é aprovada sozinha.', 'Botões do bate-ponto: iniciar, pausar, retornar, terminar, 📂 ver os seus pontos e ver informações.']],
  ['Quem vê os pontos de todos', ['`/pontos`: mostra os pontos de um militar ou de todos, e o ranking semanal e mensal.']],
  ['Quem mexe nas horas do ponto', ['`/pontos`: também adiciona e remove horas e zera os pontos de todos.']],
  ['Comando', ['`/licenca`: registra a ausência de um militar, já aprovada.', '`/advertencia leve`, `media` ou `grave`: aplica uma advertência, entrega o cargo dela e posta a mensagem.', '`/blacklist`: inclui alguém na blacklist e posta os dados com a imagem.', '`/desligamento`: posta a mensagem de desligamento e, depois de você confirmar a pessoa, expulsa do servidor.', '`/foto` com `usuario`: pede a foto de alguém.', 'Também confere as fotos e responde os pedidos de ausência, pelos botões, e de tag, pelas reações.']],
  ['Quem pode marcar reuniões', ['`/reuniao`: marca uma reunião e, 15 minutos depois do horário, recebe no privado a lista de faltas.']],
  ['Quem pode promover', ['`/upamento`: dá um link de 30 minutos para montar a lista de promoção no site. O bot troca a patente e o apelido e posta o boletim.']],
  ['Quem pode rebaixar', ['`/rebaixamento`: o mesmo, para descer uma ou mais patentes, com o motivo de cada pessoa.']],
  ['Administradores', ['`/configurar canais`: escolhe as calls de patrulhamento e os canais que o bot usa.', '`/configurar cargos`: escolhe os cargos de militar, recruta, comando, quem vê os pontos e quem mexe nas horas.', '`/configurar reuniao`: escolhe o canal dos avisos, os cargos esperados e quem pode marcar.', '`/configurar fotos`: escolhe o canal das fotos, o da conferência e quem pode ser responsável.', '`/configurar advertencias`: escolhe o cargo de cada gravidade e o canal da mensagem.', '`/configurar quantidade`: escolhe o cargo da 1ª, da 2ª, da 3ª advertência e assim por diante.', '`/configurar upamento`: escolhe as patentes, os cargos a mais e quem promove.', '`/configurar rebaixamento`: escolhe os canais e quem rebaixa.', '`/make bate-ponto`: cria ou reaproveita o canal do bate-ponto, com os botões.', '`/painel`: põe os botões do ponto em outro canal.', 'Também podem usar todos os outros comandos de cima, menos a `/ausencia`, que é só de militares.']],
];
const comandos = () => ({ embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle('Comandos da Corregedoria').addFields(LISTA.map(([name, ls]) => ({ name, value: ls.join('\n') })))] });
const DIRETOS = { make: criarCanalPonto, pontos: menuPontos, comandos, foto, upamento, rebaixamento };   // os que não precisam de formulário
const ENVIOS = { tag, ausencia, pontos: verPontos, licenca, blacklist, desligamento, painel: postarPainel, reuniao: marcar, advertencia, configurar, 'pontos-ajuste': ajustar, 'pontos-zerar': zerar, 'pontos-desfazer': desfazer, 'foto-outra': outraFoto };
const BOTOES = { foto: (i, qual, uid) => (qual === 'link' ? foto(i) : responderFoto(i, uid, 'ok')), ponto: clique, ausencia: responderAusencia, desligar: confirmarDesligamento, pontos: (i, _, ...r) => ranking(i, ...r) };
const ABRIR = { pontos: (i, qual) => formsPontos[qual](i), config: formConfig, foto: formOutraFoto };   // botões que abrem formulário

cliente.on(Events.InteractionCreate, async (i) => {
  const so = (t) => { if (typeof t === 'string') return { content: t }; const { resumo, ...r } = t; return r; };   // resumo: a versão curta, para o site
  try {
    if (!i.inCachedGuild() || i.guildId !== estado.servidor) { if (i.isRepliable()) await i.reply({ content: 'O bot está ligando ou pertence a outro servidor. Tente de novo em um minuto.', flags: MessageFlags.Ephemeral }); return; }
    if (i.isChatInputCommand()) {
      const direto = i.commandName === 'configurar' && parteDe(i) === 'upamento' ? (x) => menuUpamento(x) : DIRETOS[i.commandName];
      if (direto) { await i.deferReply({ flags: MessageFlags.Ephemeral }); await i.editReply(so(await direto(i))); return; }
      try { await i.showModal(FORMULARIOS[i.commandName](i)); }
      catch (e) { if (e instanceof Aviso || i.commandName !== 'configurar') throw e; console.error(e); await i.showModal(formConfig(i, parteDe(i), false)); }
      return;
    }
    const [nome, ...resto] = (i.customId || '').split(':');
    if (i.isButton() && nome === 'abrir') return void await i.showModal(ABRIR[resto[0]](i, resto[1]));
    const fn = (i.isModalSubmit() ? ENVIOS : i.isButton() ? BOTOES : {})[nome];
    if (!fn) return;
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    await i.editReply(so(await fn(i, ...resto)));
  } catch (e) {
    if (!(e instanceof Aviso)) console.error(i.commandName || i.customId, e);
    const r = so(e instanceof Aviso ? e.message : 'Algo deu errado. Tente de novo em um minuto.');
    await (i.deferred || i.replied ? i.editReply(r) : i.reply({ ...r, flags: MessageFlags.Ephemeral })).catch((x) => console.error('resposta:', x.message));
  }
});
cliente.on(Events.VoiceStateUpdate, mudouCall);
cliente.ws.on(GatewayDispatchEvents.MessageReactionAdd, (d) => { for (const fn of [reagiu, respondeu]) fn(d).catch((e) => console.error('reação', e)); });

// MentionEveryone é o que deixa chamar o cargo do comando. O bot nunca menciona @everyone: veja allowedMentions, em base.mjs.
const PERMISSOES = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'AddReactions', 'ManageChannels', 'ManageRoles', 'ManageNicknames', 'KickMembers', 'MentionEveryone'];
/* O bot atende um servidor só: o primeiro em que entrar. Ao ser removido dele, fica livre para outro, com a configuração zerada.
   Assim, quem convidar o bot para outro servidor não chega aos dados. */
async function adotar() {
  if (servidor()) return;
  const g = cliente.guilds.cache.first();
  if (!g) return console.log(`O bot ainda não está em nenhum servidor. Abra este link para convidar: ${cliente.generateInvite({ scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands], permissions: PERMISSOES })}`);
  if (cliente.guilds.cache.size > 1) return console.error('O bot está em mais de um servidor. Remova-o dos outros.');
  await mudar(Object.fromEntries(['config', 'desde', 'avisos', 'ausencias', 'tags', 'reunioes', 'punidos', 'apagar', 'upamentos'].map((k) => [`bot/${k}`, null]).concat([['bot/servidor', g.id], ['upamento', null], ['upamentoEnvio', null]])));
  await zerarFotos();
  Object.assign(estado, { servidor: g.id, config: {}, desde: {}, avisos: {}, ausencias: {}, tags: {}, reunioes: {}, punidos: {}, apagar: {} });
}
async function chegar() {
  await adotar();
  const g = servidor();
  if (g) { await g.commands.set(COMANDOS); console.log(`Atendendo ${g.name}, com ${COMANDOS.length} comandos.`); }
}
const cuidar = (fn) => async () => { try { await fn(); } catch (e) { console.error(fn.name, e.message); } };
function repetir(fn, ms) { const f = cuidar(fn); (async function volta() { await f(); setTimeout(volta, ms); })(); }

cliente.on(Events.GuildCreate, cuidar(chegar));
cliente.on(Events.GuildDelete, cuidar(chegar));   // removido de um: passa a atender o outro, se houver
cliente.once(Events.ClientReady, async () => {
  console.log(`Ligado como ${cliente.user.tag}.`);
  await cuidar(chegar)();
  repetir(ronda, 30000); repetir(conferirReunioes, 30000); repetir(conferirAusencias, 60000); repetir(apagarRespondidas, 30000); repetir(conferirTags, 10 * 60000); repetir(conferirCargos, 10 * 60000); repetir(cobrar, 15 * 60000);
  repetir(publicarResponsaveis, 30000); repetir(conferirFotos, 10 * 60000); atenderFotos();
  repetir(conferirUpamentos, 10 * 60000); atenderUpamentos();
  repetir(publicar, 30000); repetir(limparOrdens, 60 * 60000); atenderSite();
});

/* No plano grátis, a Railway só religa o bot 10 vezes: melhor esperar e tentar de novo do que fechar */
async function insistir(oQue, fn) { for (let n = 1; ; n++) { try { return await fn(); } catch (e) { console.error(`${oQue}: ${e.message}. Nova tentativa em breve.`); await new Promise((ok) => setTimeout(ok, Math.min(n * 15000, 300000))); } } }
await insistir('Banco', carregar);
await insistir('Discord', () => cliente.login(process.env.DISCORD_TOKEN.trim()).catch((e) => {
  throw /disallowed intents/i.test(e.message) ? new Error('ligue a opção "Server Members Intent" na página Bot do painel do Discord') : /invalid token/i.test(e.message) ? new Error('o DISCORD_TOKEN está errado; gere outro com "Reset Token" e troque na Railway') : e;
}));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { cliente.destroy(); process.exit(0); });
