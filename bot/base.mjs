/* O que todas as partes usam: o cliente do Discord, as configurações e as conferências de cargo */
import { Client, GatewayIntentBits, LabelBuilder, ModalBuilder, Options, PermissionFlagsBits, TextInputBuilder, TextInputStyle } from 'discord.js';
import { ler, mudar, AGORA } from './banco.mjs';
import { apelido, hex, lerApelido, lista } from './regras.mjs';

export const VERMELHO = 0xb30f0f;
export const SIM = '✅', NAO = '❌';   // as reações que o bot entende
export const cliente = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions],
  makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 0, ReactionManager: 0, GuildEmojiManager: 0, GuildStickerManager: 0, GuildScheduledEventManager: 0, GuildInviteManager: 0 }),
  allowedMentions: { parse: [] },   // só menciona quem cada mensagem disser
  ...(process.env.DISCORD_TESTE && { rest: { api: process.env.DISCORD_TESTE } }),
});

/* Erro com texto para a pessoa ler. Qualquer outro vai para o log, e a pessoa vê uma frase geral. */
export class Aviso extends Error {}

/* Guardado em corregedoria/bot e lido uma vez, ao ligar. O Firebase não guarda listas vazias. */
export const estado = { servidor: null, config: {}, discord: {}, desde: {}, avisos: {}, servico: {}, ausencias: {}, tags: {}, reunioes: {}, punidos: {}, apagar: {}, fotos: {}, chaveFotos: null, zerado: null, assina: {}, adminSite: null, vivo: 0 };
export async function carregar() { Object.assign(estado, await ler('bot')); }
export const servidor = () => cliente.guilds.cache.get(estado.servidor);

const NOMES = {
  patrulha: ['canais', 'as calls de patrulhamento'], aviso: ['canais', 'o canal dos avisos de ponto'], ausencias: ['canais', 'o canal das ausências'], punicoes: ['canais', 'o canal da blacklist'], tags: ['canais', 'o canal dos pedidos de tag'], desligamentos: ['canais', 'o canal dos desligamentos'],
  reuniao: ['reuniao', 'o canal dos avisos de reunião'], esperados: ['reuniao', 'os cargos esperados nas reuniões'],
  fotos: ['fotos', 'o canal das fotos'], conferir: ['fotos', 'o canal da conferência das fotos'],
  upamento: ['upamento', 'o canal do upamento'], promocoes: ['upamento', 'o canal do boletim de promoção'],
  rebaixamento: ['rebaixamento', 'o canal do rebaixamento'], boletimBaixa: ['rebaixamento', 'o canal do comunicado de rebaixamento'],
  militar: ['cargos', 'o cargo de militar'], recruta: ['cargos', 'o cargo de recruta'], comando: ['cargos', 'o cargo do comando'],
};
export function precisa(chave) {
  const v = estado.config[chave];
  if (!v?.length) throw new Aviso(`Falta escolher ${NOMES[chave][1]}. Peça para um administrador usar \`/configurar ${NOMES[chave][0]}\`.`);
  return v;
}
export async function canal(chave) {
  const id = precisa(chave)[0], c = servidor().channels.cache.get(id);
  if (!c) throw new Aviso(`Não consigo ver ${NOMES[chave][1]}. Confira se ele ainda existe e se o bot tem acesso.`);
  return c;
}
export const temCargo = (m, chave) => (estado.config[chave] || []).some((id) => m.roles.cache.has(id));
export const admin = (m) => m.permissions.has(PermissionFlagsBits.Administrator);
export const chefe = (m) => admin(m) || temCargo(m, 'comando');
export function soChefe(m) { if (!chefe(m)) throw new Aviso('Só o comando pode fazer isso.'); }
export function soMilitar(m) { precisa('militar'); if (!temCargo(m, 'militar')) throw new Aviso('Você precisa do cargo de militar para usar isso.'); }
export const quemE = (m) => m.user.username.slice(0, 20);

/* Uma coisa de cada vez por chave: dois cliques seguidos não gravam em dobro */
const filas = new Map();
export function trava(chave, fn) {
  const vez = (filas.get(chave) || Promise.resolve()).then(fn), fim = vez.catch(() => {});
  filas.set(chave, fim); fim.then(() => { if (filas.get(chave) === fim) filas.delete(chave); });
  return vez;
}

/* A conta do site que é desta pessoa: a já ligada a ela, a que tem o mesmo RG do apelido ou uma nova, sem senha.
   Para a conta nova entrar no site, o admin usa "Trocar senha" lá. */
export const contaDe = (m) => trava('contas', async () => {
  const contas = await ler('contas') || {}, a = lerApelido(m.displayName), ativas = lista(contas).filter((c) => !c.excluida && c.usuario !== 'bot');
  const c = ativas.find((x) => x.id === estado.discord[m.id]);
  if (c) {
    // Sem login no site, quem manda é o apelido do Discord; com login, o que o admin escreveu no site.
    if (!c.uid && a && apelido(a) !== apelido(c) && !ativas.some((x) => x.id !== c.id && x.rg === a.rg)) { await mudar({ [`contas/${c.id}/nome`]: a.nome, [`contas/${c.id}/rg`]: a.rg, [`contas/${c.id}/posto`]: a.posto }); return { ...c, ...a }; }
    return c;
  }
  if (!a) throw new Aviso('Seu apelido no servidor precisa estar neste formato: `[POSTO] Nome [RG]`. Exemplo: `[RCT] Nome Sobrenome [00000]`.');
  const mesma = ativas.find((x) => x.rg === a.rg);
  if (mesma) {
    const dono = Object.keys(estado.discord).find((d) => estado.discord[d] === mesma.id);
    if (dono && servidor().members.cache.has(dono)) throw new Aviso(`O RG ${a.rg} já está em uso por <@${dono}>. Fale com o comando.`);
    await mudar({ [`bot/discord/${m.id}`]: mesma.id, ...(dono && { [`bot/discord/${dono}`]: null }) });
    delete estado.discord[dono]; estado.discord[m.id] = mesma.id; return mesma;
  }
  const base = m.user.username.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 16).padEnd(3, '_'), usados = new Set(lista(contas).map((x) => x.usuario).concat('admin', 'bot'));
  let usuario = base; for (let n = 2; usados.has(usuario); n++) usuario = base + n;
  const id = 'm' + hex(8), nova = { usuario, cargo: 'militar', ...a, criado: Date.now(), discord: m.id };
  await mudar({ [`contas/${id}`]: { ...nova, criado: AGORA }, [`bot/discord/${m.id}`]: id });
  estado.discord[m.id] = id; return { ...nova, id };
});

/* Acha a conta de alguém sem criar nada: a ligada à pessoa ou a do RG do apelido */
export function contaNoSite(contas) {
  const porRG = Object.fromEntries(lista(contas).filter((x) => !x.excluida).map((x) => [x.rg, x.id]));
  return (m) => estado.discord[m.id] || porRG[lerApelido(m.displayName)?.rg];
}

/* O visual das mensagens do bot: os dados em citação, com o nome de cada um em negrito. O texto com várias linhas continua dentro da citação. */
export const citado = (t) => '> ' + String(t).replace(/\s*\n\s*/g, '\n> ');
export const ficha = (...ls) => ls.map(([nome, v]) => citado(`**${nome}:** ${v}`)).join('\n');

/* Mensagem no privado. Muita gente deixa o privado fechado, então não conta como erro: devolve se chegou. */
export async function privado(id, texto) { try { await (await cliente.users.fetch(id)).send(texto); return true; } catch { return false; } }

/* ---------- formulários ---------- */
export const texto = (id, nome, { max = 100, valor, dica, longo, opcional, exemplo } = {}) => {
  const t = new TextInputBuilder().setCustomId(id).setStyle(longo ? TextInputStyle.Paragraph : TextInputStyle.Short).setMaxLength(max).setRequired(!opcional);
  if (valor) t.setValue(valor.slice(0, max)); if (exemplo) t.setPlaceholder(exemplo);
  const l = new LabelBuilder().setLabel(nome).setTextInputComponent(t); return dica ? l.setDescription(dica) : l;
};
export const formulario = (id, titulo, campos) => new ModalBuilder().setCustomId(id).setTitle(titulo).addLabelComponents(...campos);
export const campo = (i, id) => i.fields.getTextInputValue(id).trim().replace(/[ \t]+/g, ' ');
export function campoRG(i) { const rg = campo(i, 'rg'); if (!/^\d{1,8}$/.test(rg)) throw new Aviso('O RG precisa ter só números, até 8.'); return rg; }
