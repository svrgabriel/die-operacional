/* As promoções. O /upamento gera um link de uso único para corregedoria/upamento.html; lá a pessoa monta a lista, e o bot troca a patente, dá os
   cargos a mais, muda o apelido, posta o boletim e guarda no histórico. Desfazer é pelo Sistema.
   No banco: bot/upamentos/<código> é o andamento; upamento/<código>, o que a página lê; upamentoEnvio/<código>, o que ela manda; promocoes/<id>, o histórico. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { AGORA, gravar, ler, mudar, ouvir } from './banco.mjs';
import { admin, Aviso, canal, contaNoSite, estado, servidor, temCargo, trava } from './base.mjs';
import { postar } from './pedidos.mjs';
import { DIA, hex, lerApelido, lista, MINUTO, novoId, PATENTES } from './regras.mjs';

const SITE = 'https://corregedoria-bope.web.app/upamento.html#';
const VALIDADE = 30 * MINUTO, LIMITE = 32, MAXIMO = 50;   // letras do apelido, no Discord, e pessoas por lista
const ATRASO = MINUTO;   // um envio mais velho que isso não é cumprido: a página já avisou que o bot estava desligado
const ULTIMA = PATENTES.length - 1;

/* ---------- patentes ---------- */
const cargo = (id) => (id ? servidor().roles.cache.get(id) : undefined);
const cargoDaPatente = (n) => cargo(estado.config['p_' + PATENTES[n].id]?.[0]);
const aMais = (n) => (estado.config['x_' + PATENTES[n].id] || []).map(cargo).filter(Boolean);
const patentesDe = (m) => PATENTES.map((_, n) => n).filter((n) => m.roles.cache.has(cargoDaPatente(n)?.id));
const nomes = (ls) => ls.map((n) => PATENTES[n].nome).join(' e ');
export const podePromover = (m) => admin(m) || temCargo(m, 'topo') || temCargo(m, 'promove');
/* Só se promove para uma patente abaixo da própria. Administradores e quem tem o cargo "Promove sem limite" não têm esse limite. */
const tetoDe = (m) => (admin(m) || temCargo(m, 'topo') ? ULTIMA + 1 : Math.max(-1, ...patentesDe(m)));
const dono = (m) => m.id === servidor().ownerId;   // o Discord não deixa nenhum bot mudar o apelido do dono do servidor
const acima = (c) => `O cargo do bot precisa ficar acima de "${c.name}", em Configurações do servidor > Cargos.`;
/* Para onde a pessoa iria e, se não puder ir, por quê */
function avaliar(m, teto) {
  const tem = patentesDe(m), de = tem[0], para = de + 1;
  if (!tem.length) return { erro: 'Sem patente.' };
  if (tem.length > 1) return { de: tem.at(-1), erro: `Está com mais de uma patente (${nomes(tem)}). Deixe só uma no Discord.` };
  if (de === ULTIMA) return { de, erro: 'Já está na última patente.' };
  const novo = cargoDaPatente(para), extra = aMais(para), a = lerApelido(m.displayName), r = { de, para, extra: extra.map((c) => c.id), apelido: a && !dono(m) ? `[${PATENTES[para].sigla}] ${a.nome} [${a.rg}]` : '' };
  const preso = novo && [cargoDaPatente(de), novo, ...extra].find((c) => !c.editable);
  r.erro = para >= teto ? 'Só quem está em patente acima pode dar essa promoção.' : !novo ? `Falta escolher o cargo de ${PATENTES[para].nome} nas configurações do upamento.`
    : preso ? acima(preso) : !dono(m) && !m.manageable ? acima(m.roles.highest) : null;
  return r;
}
const todos = async () => { const g = servidor(); if (g.members.cache.size < g.memberCount) await g.members.fetch(); return g.members.cache.filter((m) => !m.user.bot); };
const buscar = (id) => servidor().members.fetch({ user: id, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; });
const cargosDe = (m, sai, entra) => [...new Set([...m.roles.cache.keys()].filter((id) => id !== servidor().id && !sai.includes(id)).concat(entra))];
const recusa = (e) => { console.error('patente:', e.message); return e.code === 50013 ? 'O Discord recusou: confira se o cargo do bot está acima e se ele tem as permissões "Gerenciar cargos" e "Gerenciar apelidos".' : 'O Discord não respondeu como esperado. Confira os cargos dessa pessoa.'; };

/* ---------- /upamento ---------- */
export async function upamento(i) {
  const m = i.member;
  if (!podePromover(m)) throw new Aviso('Você não tem o cargo que pode promover.');
  const c = await canal('upamento');
  if (i.channelId !== c.id) throw new Aviso(`Use este comando em <#${c.id}>.`);
  if (!PATENTES.some((_, n) => cargoDaPatente(n))) throw new Aviso('Falta escolher os cargos das patentes. Peça para um administrador usar `/configurar upamento`.');
  const teto = tetoDe(m);
  if (teto < 2) throw new Aviso('Você só pode promover para patentes abaixo da sua, e por isso precisa ser no mínimo Cabo. Se você está acima de Coronel, peça para um administrador pôr o seu cargo em "Promove sem limite", no `/configurar upamento`.');
  const ms = await todos();
  return trava('upamento:' + m.id, async () => {
    const velhos = lista(await ler('bot/upamentos')).filter((u) => u.uid === m.id), codigo = hex(16), ate = Date.now() + VALIDADE;
    await mudar({
      ...Object.fromEntries(velhos.filter((u) => !u.promo).flatMap((u) => [[`bot/upamentos/${u.id}`, null], [`upamento/${u.id}`, null]])),
      [`bot/upamentos/${codigo}`]: { uid: m.id, ate },
      [`upamento/${codigo}`]: { quem: m.displayName, ate, situacao: 'aberto', maximo: MAXIMO, patentes: PATENTES.map(({ nome, sigla }) => ({ nome, sigla })),
        membros: Object.fromEntries(ms.map((x) => { const a = avaliar(x, teto); return [x.id, { nome: x.displayName, usuario: x.user.username, ...a, extra: a.extra?.map((id) => cargo(id).name).join(', ') || null, dono: dono(x) || null }]; })) },
    });
    return `Monte a lista de promoção por este link:\n<${SITE}${codigo}>\nEle vale 30 minutos e serve para uma lista só. É seu: quem tiver o link promove em seu nome, então não passe para ninguém.`;
  });
}

/* ---------- a lista chega ---------- */
async function promover(alvo, { de, apelido = '' }, teto) {
  const m = await buscar(alvo); if (!m) return { motivo: 'Saiu do servidor.' };
  const a = avaliar(m, teto);
  if (a.de !== de) return { motivo: 'A patente mudou depois que a lista foi aberta.' };
  if (a.erro) return { motivo: a.erro };
  const sigla = PATENTES[a.para].sigla, novo = lerApelido(apelido), antigo = lerApelido(m.displayName);
  if (!dono(m)) {
    if (apelido.length > LIMITE) return { motivo: `O apelido passou de ${LIMITE} letras.` };
    if (novo?.posto !== sigla || (antigo && novo.rg !== antigo.rg)) return { motivo: `O apelido precisa ficar neste formato: [${sigla}] Nome [${antigo?.rg || 'RG'}].` };
  }
  const extra = a.extra.filter((id) => !m.roles.cache.has(id)), antes = m.nickname;
  // Cargos e apelido em um pedido só: ou muda tudo, ou nada
  try { await m.edit({ roles: cargosDe(m, [cargoDaPatente(de).id], [cargoDaPatente(a.para).id, ...extra]), ...(!dono(m) && { nick: apelido }), reason: 'Promoção pelo /upamento' }); } catch (e) { return { motivo: recusa(e) }; }
  return { sit: 'ok', nome: dono(m) ? m.displayName : apelido, para: a.para, extra, antes, apelido: dono(m) ? null : apelido };
}
/* O posto na conta do site. O banco não deixa o bot mexer em conta de corregedor: essas, só o admin muda. */
async function postoNoSite(contas, uid, n) {
  const m = servidor().members.cache.get(uid), id = m && contaNoSite(contas)(m), c = contas?.[id];
  if (c && !c.excluida && c.cargo === 'militar' && c.posto !== PATENTES[n].sigla) await mudar({ [`contas/${id}/posto`]: PATENTES[n].sigla }).catch((e) => console.error('posto no site:', e.message));
}
/* O boletim, no modelo que o comando já usava: um para cada patente nova, com todos os que chegaram a ela. Acima de 40 pessoas, divide, para caber no limite de letras do Discord. */
function boletim(ids, { de, para }, porId) {
  const n = ids.length > 1, patente = (k) => (cargoDaPatente(k) ? `<@&${cargoDaPatente(k).id}>` : PATENTES[k].nome), marca = cargo(estado.config.marca?.[0]);
  return `☠️ BOLETIM DE PROMOÇÃO — BOPE

Por determinação do Comando, ${n ? 'ficam oficialmente promovidos' : 'fica oficialmente promovido'}:

QRA: ${ids.map((id) => `<@${id}>`).join(', ')}
De: ${patente(de)}
Para: ${patente(para)}

A promoção é concedida em reconhecimento à disciplina, postura, conduta e ao desempenho operacional demonstrados dentro da corporação.

A partir deste comunicado, ${n ? 'os policiais passam' : 'o policial passa'} a exercer as atribuições, responsabilidades e autoridade correspondentes à nova patente, devendo manter o padrão de excelência exigido pelo Batalhão.

Promoção autorizada por:
<@${porId}>
☠️ BOPE — Batalhão de Operações Policiais Especiais

DISCIPLINA • CONDUTA • POSTURA

A promoção não é prêmio. É aumento de responsabilidade.${marca ? `\n<@&${marca.id}>` : ''}`;
}
const canalBoletim = () => canal(estado.config.promocoes?.length ? 'promocoes' : 'upamento');
async function postarBoletins(ok, porId) {
  const c = await canalBoletim(); let roles = estado.config.marca || [];   // o cargo aparece em todos, mas só o primeiro notifica
  for (const para of [...new Set(ok.map((x) => x.para))].sort((a, b) => b - a)) for (let g = ok.filter((x) => x.para === para); g.length; g = g.slice(40)) {
    const ids = g.slice(0, 40).map((x) => x.id);
    await postar(c, { content: boletim(ids, g[0], porId), allowedMentions: { users: ids, roles } }); roles = [];
  }
}
const passo = (x) => `${PATENTES[x.de].nome} > ${PATENTES[x.para].nome}`;
async function encerrar(codigo, ref) {
  const p = await ler('promocoes/' + ref.promo), its = lista(p.itens), ok = its.filter((x) => x.sit === 'ok'); let aviso = null;
  if (ok.length) try {
    await postarBoletins(ok, p.porId);
  } catch (e) { console.error('boletim:', e.message); aviso = 'As promoções valeram, mas o bot não conseguiu postar o boletim. Confira o acesso dele ao canal.'; }
  await mudar({
    [`upamento/${codigo}`]: { situacao: 'feito', aviso, resultado: its.map((x) => ({ nome: x.nome, ok: x.sit === 'ok', texto: x.sit === 'ok' ? passo(x) : x.motivo })) },
    [`bot/upamentos/${codigo}`]: { uid: ref.uid, ate: ref.ate, feito: true }, [`upamentoEnvio/${codigo}`]: null,
    ...(!ok.length && { [`promocoes/${ref.promo}`]: null }),   // ninguém foi promovido: não entra no histórico
  });
}
const rodando = new Set();
async function receber(codigo, d) {
  if (!d?.criado || d.pego) return;
  const onde = 'upamentoEnvio/' + codigo, ref = await ler('bot/upamentos/' + codigo);
  if (!ref || ref.promo || ref.feito || Date.now() - d.criado > ATRASO || Date.now() > ref.ate + ATRASO) return void await mudar({ [onde]: null }).catch(() => {});
  // As regras só deixam pegar uma vez: com dois bots ligados durante uma atualização, um só cumpre
  try { await gravar(onde + '/pego', AGORA); } catch { return; }
  rodando.add(codigo);
  try {
    const [link, autor, contas] = [await ler('upamento/' + codigo), await buscar(ref.uid), await ler('contas')];
    if (!autor || !podePromover(autor)) return void await mudar({ [onde]: null, [`upamento/${codigo}`]: { situacao: 'feito', aviso: 'Você não tem mais o cargo que pode promover. Ninguém foi promovido.' }, [`bot/upamentos/${codigo}`]: { uid: ref.uid, ate: ref.ate, feito: true } });
    const teto = tetoDe(autor), promo = novoId(), ms = link.membros || {};
    const extraDe = (u, n) => aMais(n).map((c) => c.id).filter((id) => !servidor().members.cache.get(u)?.roles.cache.has(id));
    const fila = Object.entries(d.lista).filter(([u]) => ms[u]?.para !== undefined).slice(0, MAXIMO).map(([u, apelido]) => [u, { extra: extraDe(u, ms[u].para), nome: ms[u].nome, de: ms[u].de, para: ms[u].para, apelido, antes: servidor().members.cache.get(u)?.nickname ?? null, sit: 'fila' }]);
    await mudar({ [`bot/upamentos/${codigo}`]: { ...ref, promo, pego: Date.now() }, [`upamento/${codigo}/situacao`]: 'fazendo', [`upamento/${codigo}/membros`]: null, [`promocoes/${promo}`]: { quando: AGORA, por: autor.displayName, porId: autor.id, itens: Object.fromEntries(fila) } });
    for (const [u, x] of fila) await trava('patente:' + u, async () => {
      const r = await promover(u, x, teto).catch((e) => ({ motivo: recusa(e) }));
      await mudar({ [`promocoes/${promo}/itens/${u}`]: { ...x, sit: 'falhou', ...r } });
      if (r.sit === 'ok') await postoNoSite(contas, u, r.para);
    });
    await encerrar(codigo, { ...ref, promo });
  } finally { rodando.delete(codigo); }
}
export function atenderUpamentos() {
  ouvir('upamentoEnvio', (caminho, v) => {
    const [codigo, resto] = caminho.split('/').filter(Boolean); if (resto || !v) return;
    for (const [c, d] of Object.entries(codigo ? { [codigo]: v } : v)) receber(c, d).catch((e) => console.error('upamento recebido:', e));
  });
}
/* De 10 em 10 minutos: apaga os links vencidos e termina o que ficou no meio quando o bot foi desligado */
export async function conferirUpamentos() {
  if (!servidor()?.available) return;
  for (const { id: codigo, ...ref } of lista(await ler('bot/upamentos'))) {
    if (ref.promo) {
      if (rodando.has(codigo) || Date.now() - ref.pego < 5 * MINUTO) continue;
      for (const x of lista((await ler('promocoes/' + ref.promo))?.itens).filter((y) => y.sit === 'fila')) {
        const m = await buscar(x.id), tem = m ? patentesDe(m) : [], { id, ...resto } = x, foi = tem.length === 1 && tem[0] === x.para;
        await mudar({ [`promocoes/${ref.promo}/itens/${id}`]: foi ? { ...resto, nome: m.displayName, sit: 'ok' } : { ...resto, sit: 'falhou', motivo: 'O bot foi reiniciado antes de chegar nesta pessoa.' } });
      }
      await encerrar(codigo, ref);
    } else if (Date.now() > ref.ate + (ref.feito ? DIA : ATRASO)) await mudar({ [`bot/upamentos/${codigo}`]: null, [`upamento/${codigo}`]: null, [`upamentoEnvio/${codigo}`]: null });
  }
}

/* ---------- desfazer, pelo Sistema ---------- */
async function voltar(x, teto) {
  if (x.para >= teto) return 'Só quem está em patente acima pode desfazer.';
  const m = await buscar(x.id), [de, para] = [cargoDaPatente(x.de), cargoDaPatente(x.para)]; if (!m) return 'Saiu do servidor.';
  const tem = patentesDe(m); if (tem.length !== 1 || tem[0] !== x.para) return 'A patente já mudou depois dessa promoção.';
  if (!de) return `Falta escolher o cargo de ${PATENTES[x.de].nome} nas configurações do upamento.`;
  const a = lerApelido(m.displayName), nick = m.displayName === x.apelido ? x.antes || null : a ? `[${PATENTES[x.de].sigla}] ${a.nome} [${a.rg}]` : undefined;
  try { await m.edit({ roles: cargosDe(m, [para.id, ...(x.extra || [])], [de.id]), ...(!dono(m) && nick !== undefined && !(nick?.length > LIMITE) && { nick }), reason: 'Promoção desfeita pelo site' }); } catch (e) { return recusa(e); }
}
/* uid vazio: todas as que ainda valem na lista */
export async function desfazerUpamento(i, id, uid) {
  if (!podePromover(i.member)) throw new Aviso('Você não tem o cargo que pode promover.');
  if (!/^[a-z0-9]{1,40}$/.test(id) || !/^\d{0,20}$/.test(uid)) throw new Aviso('Escolha uma promoção da lista.');
  const teto = tetoDe(i.member), its = lista((await ler('promocoes/' + id))?.itens).filter((x) => x.sit === 'ok' && !x.desfeito && (!uid || x.id === uid)), feitas = [], erros = [], contas = await ler('contas');
  for (const { id: alvo } of its) await trava('patente:' + alvo, async () => {
    const onde = `promocoes/${id}/itens/${alvo}`, x = { ...await ler(onde), id: alvo }; if (x.desfeito) return;
    const erro = await voltar(x, teto).catch((e) => recusa(e));
    if (erro) return void erros.push(`⚠️ ${x.nome}: ${erro}`);
    await mudar({ [onde + '/desfeito']: { por: i.member.displayName, quando: AGORA } }); feitas.push(x); await postoNoSite(contas, alvo, x.de);
  });
  if (!feitas.length) throw new Aviso(erros.join('\n') || 'Essa promoção já foi desfeita.');
  try {
    const ls = feitas.map((x) => `<@${x.id}>: volta para ${PATENTES[x.de].nome}`), c = await canalBoletim();
    for (let n = 0; n < ls.length; n += 30) await postar(c, { content: ['↩️ **Promoção desfeita**', ...ls.slice(n, n + 30), `Por <@${i.member.id}>.`].join('\n'), allowedMentions: { parse: [] } });
  } catch (e) { console.error('aviso:', e.message); erros.push('⚠️ O bot não conseguiu postar o aviso no canal.'); }
  return [feitas.length === 1 ? `Promoção de ${feitas[0].nome} desfeita.` : `${feitas.length} promoções desfeitas.`, ...erros].join('\n');
}

/* ---------- /configurar upamento ---------- */
const PARTES = [['upamento', 'Canais e quem promove'], ['patentes-1', 'Patentes: Recruta a 2° Sargento'], ['patentes-2', 'Patentes: 1° Sargento a Capitão'], ['patentes-3', 'Patentes: Major a Coronel'], ['extras-1', 'Cargos a mais: Soldado a 2° Sargento'], ['extras-2', 'Cargos a mais: 1° Sargento a Capitão'], ['extras-3', 'Cargos a mais: Major a Coronel']];
export const ehUpamento = (parte) => PARTES.some(([p]) => p === parte);
/* O resumo do que está escolhido, com um botão para cada formulário: o Discord só aceita 5 campos por formulário */
export function menuUpamento(i, topo = []) {
  if (!admin(i.member)) throw new Aviso('Só um administrador pode fazer isso.');
  const c = estado.config, diz = (k, s) => (c[k] || []).map((x) => `<${s}${x}>`).join(', '), botoes = PARTES.map(([p, nome]) => new ButtonBuilder().setCustomId('abrir:config:' + p).setLabel(nome).setStyle(p.startsWith('extras') ? ButtonStyle.Secondary : ButtonStyle.Primary));
  return {
    content: [...topo, '**Configuração do upamento**', `Canal do comando: ${diz('upamento', '#') || 'não escolhido'}`, `Boletim de promoção: ${diz('promocoes', '#') || 'no mesmo canal do comando'}${c.marca?.length ? `, marcando ${diz('marca', '@&')}` : ''}`, `Quem pode promover: ${diz('promove', '@&') || 'só administradores'}`, `Promove sem limite: ${diz('topo', '@&') || 'só administradores'}`, '',
      ...PATENTES.map((p) => `**${p.nome}:** ${diz('p_' + p.id, '@&') || '⚠️ não escolhido'}${c['x_' + p.id]?.length ? `, e recebe também ${diz('x_' + p.id, '@&')}` : ''}`), '',
      'O cargo do bot precisa ficar acima de todos esses, em Configurações do servidor > Cargos.'].join('\n').slice(0, 2000),
    components: [botoes.slice(0, 4), botoes.slice(4)].map((b) => new ActionRowBuilder().addComponents(...b)),
  };
}
