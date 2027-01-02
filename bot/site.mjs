/* Ordens do site da Corregedoria. O site grava em corregedoria/ordens/<conta>/<id>, e aqui elas passam pelas mesmas funções dos comandos,
   em nome do membro do Discord que é dono da conta: valem os cargos e os limites dele. Comando novo para o site entra em ORDENS e em firebase-regras.json. */
import { ChannelType, Collection, ComponentType } from 'discord.js';
import { AGORA, gravar, ler, mudar, ouvir } from './banco.mjs';
import { admin, Aviso, chefe, estado, servidor, temCargo, trava } from './base.mjs';
import { apagarFoto, confere, pedirFoto, responderFoto } from './fotos.mjs';
import { CAMPOS, configurar, formConfig, sugestoes } from './config.mjs';
import { ajustar, desfazer, formsPontos, zerar } from './horas.mjs';
import { ausencia, formAusencia, formLicenca, licenca } from './pedidos.mjs';
import { clique, criarCanalPonto, formPainel, gerente, postarPainel } from './ponto.mjs';
import { advertencia, blacklist, confirmarDesligamento, desligamento, formAdvertencia, formBlacklist, formDesligamento } from './punicoes.mjs';
import { lerApelido, lista } from './regras.mjs';
import { cancelarReuniao, formReuniao, marcar } from './reunioes.mjs';
import { desfazerUpamento, podePromover, podeRebaixar } from './upamento.mjs';

const VALE = 60000;          // uma ordem atrasada não é cumprida: ninguém é expulso minutos depois do clique
const GUARDA = 86400000;     // e as respondidas somem depois de um dia
const um = (v, ops) => { if (!ops.includes(v)) throw new Aviso('O site mandou uma ordem incompleta. Atualize a página e tente de novo.'); return v; };

/* tipo: [poder, igual ao das regras do banco; o que fazer; o formulário do comando, se houver]. O formulário confere tamanhos, opções e o que é obrigatório, como o Discord faria. */
const grau = (d) => um(d.grau, ['leve', 'media', 'grave']), sinal = (d) => um(d.sinal, ['mais', 'menos']), parte = (d) => um(d.parte, Object.keys(CAMPOS));
const ORDENS = {
  blacklist: ['comando', blacklist, formBlacklist],
  advertencia: ['comando', (i, d) => advertencia(i, grau(d)), (i, d) => formAdvertencia(i, grau(d))],
  licenca: ['comando', licenca, formLicenca],
  ausencia: ['militar', ausencia, formAusencia],
  desligamento: ['comando', (i, d) => desligamento(i, d.uid), formDesligamento],
  desligar: ['comando', (i, d) => confirmarDesligamento(i, d.id, um(d.resposta, ['sim', 'so', 'nao']))],
  ponto: ['militar', (i, d) => clique(i, um(d.qual, ['iniciar', 'pausar', 'retornar', 'terminar']))],
  ajuste: ['horas', (i, d) => ajustar(i, sinal(d)), (i, d) => formsPontos[sinal(d)](i)],
  zerar: ['horas', zerar, formsPontos.zerar],
  desfazer: ['horas', desfazer, formsPontos.desfazer],
  reuniao: ['marcar', marcar, formReuniao],
  cancelarReuniao: ['marcar', (i, d) => cancelarReuniao(i, d.id)],
  foto: ['fotos', (i, d) => responderFoto(i, d.uid, um(d.resposta, ['ok', 'nao']), (d.recado || '').trim().slice(0, 200))],
  pedirFoto: ['comando', (i, d) => pedirFoto(i, d.uid)],
  apagarFoto: ['comando', (i, d) => apagarFoto(i, d.uid || '')],
  desfazerUpamento: ['promover', (i, d) => desfazerUpamento(i, d.id || '', d.uid || '')],
  configurar: ['admin', (i, d) => configurar(i, parte(d)), (i, d) => formConfig(i, parte(d))],
  painel: ['admin', postarPainel, formPainel],
  make: ['admin', criarCanalPonto],
};

/* ---------- de quem é a conta ---------- */
/* O membro ligado à conta ou, se a conta nunca foi ligada a ninguém, o único com o RG dela no apelido. O admin do site diz quem é em "souEu". */
function membroDe(conta) {
  const ms = servidor().members.cache;
  if (conta.id === 'admin') return ms.get(estado.adminSite);
  const ligado = Object.keys(estado.discord).filter((d) => estado.discord[d] === conta.id);
  if (ligado.length) return ms.get(ligado.find((d) => ms.has(d)));
  const iguais = ms.filter((m) => !m.user.bot && !estado.discord[m.id] && lerApelido(m.displayName)?.rg === conta.rg);
  return iguais.size === 1 ? iguais.first() : undefined;
}
const PODERES = { admin, comando: chefe, horas: gerente, marcar: (m) => admin(m) || temCargo(m, 'marcar'), militar: (m) => temCargo(m, 'militar'), fotos: confere, promover: (m) => podePromover(m) || podeRebaixar(m) };
const SO_CHEFIA = ['admin', 'comando', 'horas'];   // além do cargo no Discord, a conta do site precisa ser de corregedor ou do admin
const poderes = (m, conta) => ({ nome: m.displayName, ...Object.fromEntries(Object.entries(PODERES).filter(([k, tem]) => tem(m) && (!SO_CHEFIA.includes(k) || conta.id === 'admin' || conta.cargo === 'corregedor')).map(([k]) => [k, true])) });

/* ---------- o que o site mostra para escolher ---------- */
const VOZ = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];
const TITULOS = { canais: 'Canais', desligamentos: 'Canal dos desligamentos', cargos: 'Cargos', horas: 'Quem mexe nas horas do ponto', reuniao: 'Reuniões', fotos: 'Fotos dos recrutas', advertencias: 'Advertências', upamento: 'Upamento: canais, boletim e quem promove', rebaixamento: 'Rebaixamento: canais e quem rebaixa', 'patentes-1': 'Upamento: patentes de Recruta a 2° Sargento', 'patentes-2': 'Upamento: patentes de 1° Sargento a Capitão', 'patentes-3': 'Upamento: patentes de Major a Coronel', 'extras-1': 'Upamento: cargos a mais de Soldado a 2° Sargento', 'extras-2': 'Upamento: cargos a mais de 1° Sargento a Capitão', 'extras-3': 'Upamento: cargos a mais de Major a Coronel', 'quantidade-leve': 'Cargos por quantidade: leves', 'quantidade-media': 'Cargos por quantidade: médias', 'quantidade-grave': 'Cargos por quantidade: graves', 'quantidade-todas': 'Cargos por quantidade: todas somadas' };
const FORMULARIOS = Object.entries(CAMPOS).map(([p, cs]) => ({ parte: p, titulo: TITULOS[p] || p, campos: cs.map(([id, nome, dica, max, tipos]) => ({ id, nome, dica, max, tipo: !tipos ? 'cargo' : tipos.some((t) => VOZ.includes(t)) ? 'voz' : 'texto' })) }));
function retrato(contas) {
  const g = servidor(), canais = [...g.channels.cache.filter((c) => c.viewable && (c.type === ChannelType.GuildText || VOZ.includes(c.type))).values()].sort((a, b) => (a.parent?.rawPosition ?? -1) - (b.parent?.rawPosition ?? -1) || a.rawPosition - b.rawPosition);
  const nomeCanal = (c) => c.name + (c.parent ? ` (${c.parent.name})` : ''), voz = (c) => VOZ.includes(c.type), ps = {};
  for (const c of [{ id: 'admin' }, ...lista(contas).filter((x) => x.uid && !x.excluida && x.usuario !== 'bot')]) { const m = membroDe(c); if (m) ps[c.id] = poderes(m, c); }
  return {
    poderes: ps,
    'servidor/membros': Object.fromEntries(g.members.cache.filter((m) => !m.user.bot).map((m) => [m.id, `${m.displayName} (${m.user.username})`])),
    'servidor/calls': canais.filter(voz).map((c) => ({ id: c.id, nome: nomeCanal(c) })),
    'servidor/reunioes': Object.fromEntries(Object.entries(estado.reunioes).filter(([, r]) => r.quando > Date.now()).map(([id, r]) => [id, { nome: r.nome, quando: r.quando, call: g.channels.cache.get(r.call)?.name || 'call apagada', autor: g.members.cache.get(r.autor)?.displayName || 'quem saiu do servidor' }])),
    'servidor/zerado': estado.zerado ? { quando: estado.zerado.quando, por: estado.zerado.por } : null,
    servidorAdmin: { config: estado.config, sugestoes: Object.assign({}, ...Object.keys(CAMPOS).map(sugestoes)), formularios: FORMULARIOS, canais: canais.map((c) => ({ id: c.id, nome: nomeCanal(c), voz: voz(c) })), cargos: [...g.roles.cache.filter((r) => r.id !== g.id && !r.managed).values()].sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, nome: r.name })) },
  };
}
/* De 30 em 30 segundos e depois de cada ordem. Só grava o que mudou, e relê as contas de 5 em 5 minutos. */
const gravado = {}; let contas, lidas = 0;
export const publicar = () => trava('publicar', async () => {
  const g = servidor(); if (g && !g.available) return;
  if (g && g.members.cache.size < g.memberCount) await g.members.fetch();
  if (Date.now() - lidas > 5 * 60000) { contas = await ler('contas'); lidas = Date.now(); }
  const muda = Object.fromEntries(Object.entries(g ? retrato(contas) : { poderes: null, servidor: null, servidorAdmin: null }).filter(([k, v]) => gravado[k] !== JSON.stringify(v)));
  if (!Object.keys(muda).length) return;
  await mudar(muda);
  if (!g) for (const k of Object.keys(gravado)) delete gravado[k];
  for (const [k, v] of Object.entries(muda)) gravado[k] = JSON.stringify(v);
});

/* ---------- a ordem no lugar do comando ---------- */
/* O formulário na forma de interação, com as respostas que vieram do site */
function interacao(membro, d, modal) {
  const g = servidor(), escolhas = {}, falta = new Aviso('O site mandou um formulário incompleto. Atualize a página e tente de novo.');
  const i = { member: membro, user: membro.user, guild: g, options: { getMember: () => null }, fields: {
    getTextInputValue: (id) => d[id], getSelectedUsers: (id) => escolhas[id], getSelectedChannels: (id) => escolhas[id], getSelectedRoles: (id) => escolhas[id], getStringSelectValues: (id) => [d[id]], getCheckbox: (id) => d[id] === 'sim' } };
  for (const l of modal ? modal(i, d).toJSON().components : []) {
    const c = l.component, id = c.custom_id, v = d[id], onde = { [ComponentType.UserSelect]: g.members.cache, [ComponentType.RoleSelect]: g.roles.cache, [ComponentType.ChannelSelect]: g.channels.cache }[c.type];
    if (typeof v !== 'string') throw falta;
    if (c.type === ComponentType.Checkbox) continue;
    if (c.required !== false && !v.trim()) throw new Aviso(`Preencha "${l.label}".`);
    if (c.type === ComponentType.TextInput && v.length > c.max_length) throw new Aviso(`"${l.label}" passou de ${c.max_length} letras.`);
    if (c.type === ComponentType.StringSelect && !c.options.some((o) => o.value === v)) throw falta;
    if (!onde) continue;
    const ids = [...new Set(v.split(',').filter(Boolean))];
    if (ids.length > (c.max_values ?? 1)) throw new Aviso(`Em "${l.label}", escolha no máximo ${c.max_values ?? 1}.`);
    for (const x of ids) if (!onde.has(x) || (c.channel_types && !c.channel_types.includes(onde.get(x).type))) throw new Aviso(`Uma escolha de "${l.label}" não existe mais no servidor. Atualize a página e escolha de novo.`);
    escolhas[id] = new Collection(ids.map((x) => [x, onde.get(x)]));
  }
  return i;
}
/* As mensagens são escritas para o Discord: aqui as menções viram nomes, e a formatação sai */
const limpo = (t) => t.replace(/<@&(\d+)>/g, (_, id) => '@' + (servidor().roles.cache.get(id)?.name || 'cargo apagado')).replace(/<@(\d+)>/g, (_, id) => '@' + (servidor().members.cache.get(id)?.displayName || 'quem saiu do servidor'))
  .replace(/<#(\d+)>/g, (_, id) => '#' + (servidor().channels.cache.get(id)?.name || 'canal apagado')).replace(/\*\*|`/g, '').slice(0, 2000);

async function souEu(d) {
  if (!servidor().members.cache.has(d.discord)) throw new Aviso('Essa pessoa não está mais no servidor.');
  await mudar({ 'bot/adminSite': d.discord }); estado.adminSite = d.discord;
  return 'Pronto. O que você mandar por aqui sai no nome dessa pessoa, com os cargos dela.';
}
async function cumprir(mid, { tipo, dados: d = {} }) {
  const g = servidor();
  if (!g?.available) throw new Aviso('O bot está ligando. Tente de novo em um minuto.');
  if (g.members.cache.size < g.memberCount) await g.members.fetch();
  if (tipo === 'souEu' && mid === 'admin') return souEu(d);
  const conta = mid === 'admin' ? { id: mid } : { ...await ler('contas/' + mid), id: mid };
  const achado = !conta.excluida && membroDe(conta), m = achado && await g.members.fetch({ user: achado.id, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; });   // os cargos de agora
  if (!m) throw new Aviso(mid === 'admin' ? 'Escolha antes quem é você no Discord, na aba Configurações.' : 'Não achei você no servidor. Seu apelido lá precisa ter o mesmo RG da sua conta no site.');
  const ordem = Object.hasOwn(ORDENS, tipo) && ORDENS[tipo]; if (!ordem) throw new Aviso('O bot não conhece essa ordem.');
  const [poder, fazer, modal] = ordem;
  if (!poderes(m, conta)[poder]) throw new Aviso('Você não tem mais o cargo que pode fazer isso.');
  return fazer(interacao(m, d, modal), d);
}
async function receber(mid, id, o) {
  if (!o?.criado || o.pego || o.resposta || Date.now() - o.criado > VALE) return;
  const onde = `ordens/${mid}/${id}`;
  // As regras só deixam pegar uma vez: com dois bots ligados durante uma atualização, um só cumpre
  try { await gravar(onde + '/pego', AGORA); } catch { return; }
  let r;
  try {
    const x = await cumprir(mid, o), t = typeof x === 'string' ? x : x.resumo || x.content;
    const botoes = (x.components || []).flatMap((f) => f.toJSON().components).map((b) => b.custom_id.split(':')).filter(([q]) => q === 'desligar');
    r = { ok: true, texto: limpo(o.tipo === 'configurar' ? t.split('\n').filter((l) => !l.startsWith('**')).join('\n') : t), ...(botoes.length && { confirma: botoes[0][1], expulsa: botoes.some(([, , q]) => q === 'sim') }) };
  } catch (e) {
    if (!(e instanceof Aviso)) console.error('ordem do site', o.tipo, e);
    r = { ok: false, texto: limpo(e instanceof Aviso ? e.message : 'Algo deu errado no bot. Confira no Discord o que foi feito antes de tentar de novo.') };
  }
  await publicar().catch((e) => console.error('publicar', e.message));   // antes da resposta, para o site já achar tudo atualizado
  await gravar(onde + '/resposta', r);
}
export function atenderSite() {
  const uma = (mid, id, o) => trava('ordem:' + mid, () => receber(mid, id, o)).catch((e) => console.error('ordem do site', e));
  ouvir('ordens', (caminho, dados) => {
    const [mid, id, resto] = caminho.split('/').filter(Boolean); if (resto || !dados) return;
    const arvore = id ? { [mid]: { [id]: dados } } : mid ? { [mid]: dados } : dados;
    for (const [m, os] of Object.entries(arvore)) for (const [n, o] of Object.entries(os)) uma(m, n, o);
  });
}
export async function limparOrdens() {
  const velhas = Object.entries(await ler('ordens') || {}).flatMap(([mid, os]) => Object.entries(os).filter(([, o]) => !(o.criado > Date.now() - GUARDA)).map(([id]) => [`ordens/${mid}/${id}`, null]));
  if (velhas.length) await mudar(Object.fromEntries(velhas));
}
