/* As promoções e, no sentido contrário, os rebaixamentos (com baixar: true), que usam a mesma página e os mesmos lugares do banco.
   O /upamento e o /rebaixamento geram um link de uso único para corregedoria/upamento.html; lá a pessoa monta a lista, e o bot troca a patente,
   dá ou tira os cargos a mais, muda o apelido, posta o boletim e guarda no histórico. Desfazer é pelo Sistema.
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
export const podeRebaixar = (m) => admin(m) || temCargo(m, 'topo') || temCargo(m, 'rebaixa');
const podeFazer = (m, baixar) => (baixar ? podeRebaixar(m) : podePromover(m));
const semCargo = (baixar) => new Aviso(`Você não tem o cargo que pode ${baixar ? 'rebaixar' : 'promover'}.`);
/* Só se rebaixa quem está abaixo da própria patente, e só se promove para uma patente abaixo da própria. Administradores e quem tem o cargo "Promove e rebaixa sem limite" não têm esse limite. */
const tetoDe = (m) => (admin(m) || temCargo(m, 'topo') ? ULTIMA + 1 : Math.max(-1, ...patentesDe(m)));
const dono = (m) => m.id === servidor().ownerId;   // o Discord não deixa nenhum bot mudar o apelido do dono do servidor
const acima = (c) => `O cargo do bot precisa ficar acima de "${c.name}", em Configurações do servidor > Cargos.`;
/* Ao descer, saem os cargos a mais das patentes perdidas, menos os que a nova ou alguma abaixo dela também entrega */
function perdidos(m, de, para) {
  const ficam = new Set(PATENTES.slice(0, para + 1).flatMap((_, n) => aMais(n).map((c) => c.id)));
  return PATENTES.flatMap((_, n) => (n > para && n <= de ? aMais(n) : [])).filter((c, n, l) => l.indexOf(c) === n && m.roles.cache.has(c.id) && !ficam.has(c.id));
}
/* Ao subir, entram os cargos a mais de todas as patentes do caminho que a pessoa ainda não tem */
const ganhos = (m, de, para) => PATENTES.flatMap((_, n) => (n > de && n <= para ? aMais(n) : [])).filter((c, n, l) => l.indexOf(c) === n && !m.roles.cache.has(c.id));
/* destino: a patente escolhida; sem ele, a vizinha.
   Para onde a pessoa iria e, se não puder ir, por quê */
function avaliar(m, teto, baixar, destino) {
  const tem = patentesDe(m), de = tem[0], para = destino ?? (baixar ? de - 1 : de + 1);
  if (!tem.length) return { erro: 'Sem patente.' };
  if (tem.length > 1) return { de: tem.at(-1), erro: `Está com mais de uma patente (${nomes(tem)}). Deixe só uma no Discord.` };
  if (baixar && de === 0) return { de, erro: 'Já está na primeira patente.' };
  if (!baixar && de === ULTIMA) return { de, erro: 'Já está na última patente.' };
  if (!(Number.isInteger(para) && (baixar ? para >= 0 && para < de : para > de && para <= ULTIMA))) return { de, erro: `A nova patente precisa ficar ${baixar ? 'abaixo' : 'acima'} da atual.` };
  const novo = cargoDaPatente(para), extra = baixar ? perdidos(m, de, para) : ganhos(m, de, para), a = lerApelido(m.displayName), r = { de, para, extra: extra.map((c) => c.id), apelido: a && !dono(m) ? `[${PATENTES[para].sigla}] ${a.nome} [${a.rg}]` : '' };
  const preso = novo && [cargoDaPatente(de), novo, ...extra].find((c) => !c.editable);
  r.erro = Math.max(de, para) >= teto ? `Só quem está em patente acima pode ${baixar ? 'rebaixar esta pessoa' : 'dar essa promoção'}.` : !novo ? `Falta escolher o cargo de ${PATENTES[para].nome} nas configurações do upamento.`
    : preso ? acima(preso) : !dono(m) && !m.manageable ? acima(m.roles.highest) : null;
  return r;
}
const todos = async () => { const g = servidor(); if (g.members.cache.size < g.memberCount) await g.members.fetch(); return g.members.cache.filter((m) => !m.user.bot); };
const buscar = (id) => servidor().members.fetch({ user: id, force: true }).catch((e) => { if (e.code === 10007) return null; throw e; });
const cargosDe = (m, sai, entra) => [...new Set([...m.roles.cache.keys()].filter((id) => id !== servidor().id && !sai.includes(id)).concat(entra))];
const recusa = (e) => { console.error('patente:', e.message); return e.code === 50013 ? 'O Discord recusou: confira se o cargo do bot está acima e se ele tem as permissões "Gerenciar cargos" e "Gerenciar apelidos".' : 'O Discord não respondeu como esperado. Confira os cargos dessa pessoa.'; };

/* ---------- /upamento e /rebaixamento ---------- */
export const upamento = (i) => abrirLista(i, false);
export const rebaixamento = (i) => abrirLista(i, true);
async function abrirLista(i, baixar) {
  const m = i.member;
  if (!podeFazer(m, baixar)) throw semCargo(baixar);
  const c = await canal(baixar && estado.config.rebaixamento?.length ? 'rebaixamento' : 'upamento');
  if (i.channelId !== c.id) throw new Aviso(`Use este comando em <#${c.id}>.`);
  if (!PATENTES.some((_, n) => cargoDaPatente(n))) throw new Aviso('Falta escolher os cargos das patentes. Peça para um administrador usar `/configurar upamento`.');
  const teto = tetoDe(m);
  if (teto < 2) throw new Aviso('Você só pode mexer em patentes abaixo da sua, e por isso precisa ser no mínimo Cabo. Se você está acima de Coronel, peça para um administrador pôr o seu cargo em "Promove e rebaixa sem limite", no `/configurar upamento`.');
  const ms = await todos();
  return trava('upamento:' + m.id, async () => {
    const velhos = lista(await ler('bot/upamentos')).filter((u) => u.uid === m.id && !u.baixar === !baixar), codigo = hex(16), ate = Date.now() + VALIDADE;
    await mudar({
      ...Object.fromEntries(velhos.filter((u) => !u.promo).flatMap((u) => [[`bot/upamentos/${u.id}`, null], [`upamento/${u.id}`, null]])),
      [`bot/upamentos/${codigo}`]: { uid: m.id, ate, baixar: baixar || null },
      [`upamento/${codigo}`]: { quem: m.displayName, ate, baixar: baixar || null, situacao: 'aberto', maximo: MAXIMO, teto, patentes: PATENTES.map(({ nome, sigla }, n) => ({ nome, sigla, falta: !cargoDaPatente(n) || null, extras: aMais(n).map((c) => c.name) })),
        membros: Object.fromEntries(ms.map((x) => { const a = avaliar(x, teto, baixar); return [x.id, { nome: x.displayName, usuario: x.user.username, ...a, extra: null, tem: PATENTES.flatMap((_, n) => aMais(n)).filter((c) => x.roles.cache.has(c.id)).map((c) => c.name), dono: dono(x) || null }]; })) },
    });
    return `Monte a lista de ${baixar ? 'rebaixamento' : 'promoção'} por este link:\n<${SITE}${codigo}>\nEle vale 30 minutos e serve para uma lista só. É seu: quem tiver o link ${baixar ? 'rebaixa' : 'promove'} em seu nome, então não passe para ninguém.`;
  });
}

/* ---------- a lista chega ---------- */
async function trocarPatente(alvo, { de, para, apelido = '', porque }, teto, baixar) {
  const m = await buscar(alvo); if (!m) return { motivo: 'Saiu do servidor.' };
  const a = avaliar(m, teto, baixar, para);
  if (a.de !== de) return { motivo: 'A patente mudou depois que a lista foi aberta.' };
  if (a.erro) return { motivo: a.erro };
  if (baixar && !porque) return { motivo: 'Faltou escrever o motivo.' };
  const sigla = PATENTES[a.para].sigla, novo = lerApelido(apelido), antigo = lerApelido(m.displayName);
  if (!dono(m)) {
    if (apelido.length > LIMITE) return { motivo: `O apelido passou de ${LIMITE} letras.` };
    if (novo?.posto !== sigla || (antigo && novo.rg !== antigo.rg)) return { motivo: `O apelido precisa ficar neste formato: [${sigla}] Nome [${antigo?.rg || 'RG'}].` };
  }
  const { extra } = a, antes = m.nickname, [sai, entra] = baixar ? [extra, []] : [[], extra];   // extra só tem os que mudam, e serve para o desfazer
  // Cargos e apelido em um pedido só: ou muda tudo, ou nada
  try { await m.edit({ roles: cargosDe(m, [cargoDaPatente(de).id, ...sai], [cargoDaPatente(a.para).id, ...entra]), ...(!dono(m) && { nick: apelido }), reason: baixar ? 'Rebaixamento pelo /rebaixamento' : 'Promoção pelo /upamento' }); } catch (e) { return { motivo: recusa(e) }; }
  return { sit: 'ok', nome: dono(m) ? m.displayName : apelido, para: a.para, extra, antes, apelido: dono(m) ? null : apelido };
}
/* O posto na conta do site. O banco não deixa o bot mexer em conta de corregedor: essas, só o admin muda. */
async function postoNoSite(contas, uid, n) {
  const m = servidor().members.cache.get(uid), id = m && contaNoSite(contas)(m), c = contas?.[id];
  if (c && !c.excluida && c.cargo === 'militar' && c.posto !== PATENTES[n].sigla) await mudar({ [`contas/${id}/posto`]: PATENTES[n].sigla }).catch((e) => console.error('posto no site:', e.message));
}
const patente = (n) => (cargoDaPatente(n) ? `<@&${cargoDaPatente(n).id}>` : PATENTES[n].nome);
const chamada = () => { const c = cargo(estado.config.marca?.[0]); return c ? `\n<@&${c.id}>` : ''; };
/* O comunicado de rebaixamento, com o conteúdo do modelo do comando: um por pessoa, com o motivo de cada uma */
const comunicado = (x, p) => `## 🚨 BOPE | COMUNICADO OFICIAL DE REBAIXAMENTO DE PATENTE 🚨
🛡️ **BATALHÃO DE OPERAÇÕES POLICIAIS ESPECIAIS**
📋 **SETOR DISCIPLINAR — COMANDO-GERAL**

### 📌 REGISTRO DE MEDIDA DISCIPLINAR
> **Policial:** <@${x.id}>
> **ID:** ${lerApelido(x.nome)?.rg || 'não informado'}
> **Patente atual:** ${patente(x.de)}
> **Nova patente:** ${patente(x.para)}
> **Responsável:** <@${p.porId}>
> **Data:** ${new Date(p.quando).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' })}

### ⚖️ MOTIVO
> ${x.porque}
${chamada()}`;
/* O boletim de promoção, com o conteúdo do modelo que o comando já usava: um para cada patente nova, com todos os que chegaram a ela vindo da mesma patente. Acima de 30 pessoas, divide, para caber no limite de letras do Discord. */
function boletim(ids, { de, para }, porId) {
  const n = ids.length > 1, fim = `${n ? 'os policiais passam' : 'o policial passa'} a exercer as atribuições, responsabilidades e autoridade correspondentes à nova patente, devendo`, assina = `<@${porId}>\n\n### ☠️ BOPE — Batalhão de Operações Policiais Especiais\n**DISCIPLINA • CONDUTA • POSTURA**\n`;
  return `## ☠️ BOLETIM DE PROMOÇÃO — BOPE

Por determinação do Comando, **${n ? 'ficam oficialmente promovidos' : 'fica oficialmente promovido'}**:

> **QRA:** ${ids.map((id) => `<@${id}>`).join(', ')}
> **De:** ${patente(de)}
> **Para:** ${patente(para)}

A promoção é concedida em reconhecimento à disciplina, postura, conduta e ao desempenho operacional demonstrados dentro da corporação.

A partir deste comunicado, ${fim} manter o padrão de excelência exigido pelo Batalhão.

**Promoção autorizada por:** ${assina}*A promoção não é prêmio. É aumento de responsabilidade.*${chamada()}`;
}
const canalBoletim = (baixar) => canal([baixar && 'boletimBaixa', 'promocoes'].find((k) => k && estado.config[k]?.length) || 'upamento');
async function postarBoletins(ok, p) {
  const c = await canalBoletim(p.baixar); let roles = estado.config.marca || [];   // o cargo aparece em todos, mas só o primeiro notifica
  if (p.baixar) { for (const x of ok) { await postar(c, { content: comunicado(x, p), allowedMentions: { users: [x.id], roles } }); roles = []; } return; }
  const ordem = [...ok].sort((a, b) => b.para - a.para || b.de - a.de), chave = (x) => `${x.de}>${x.para}`;
  for (const k of new Set(ordem.map(chave))) for (let g = ordem.filter((x) => chave(x) === k); g.length; g = g.slice(30)) {
    const ids = g.slice(0, 30).map((x) => x.id);
    await postar(c, { content: boletim(ids, g[0], p.porId), allowedMentions: { users: ids, roles } }); roles = [];
  }
}
const passo = (x) => `${PATENTES[x.de].nome} > ${PATENTES[x.para].nome}`;
async function encerrar(codigo, ref) {
  const p = await ler('promocoes/' + ref.promo), its = lista(p.itens), ok = its.filter((x) => x.sit === 'ok'); let aviso = null;
  if (ok.length) try {
    await postarBoletins(ok, p);
  } catch (e) { console.error('boletim:', e.message); aviso = 'As trocas de patente valeram, mas o bot não conseguiu postar o boletim. Confira o acesso dele ao canal.'; }
  await mudar({
    [`upamento/${codigo}`]: { situacao: 'feito', baixar: ref.baixar || null, aviso, resultado: its.map((x) => ({ nome: x.nome, ok: x.sit === 'ok', texto: x.sit === 'ok' ? passo(x) : x.motivo })) },
    [`bot/upamentos/${codigo}`]: { uid: ref.uid, ate: ref.ate, baixar: ref.baixar || null, feito: true }, [`upamentoEnvio/${codigo}`]: null,
    ...(!ok.length && { [`promocoes/${ref.promo}`]: null }),   // ninguém mudou: não entra no histórico
  });
}
const rodando = new Set();
async function receber(codigo, d) {
  if (!d?.criado || d.pego) return;
  const onde = 'upamentoEnvio/' + codigo, ref = await ler('bot/upamentos/' + codigo);
  if (!ref || ref.promo || ref.feito || Date.now() - d.criado > ATRASO || Date.now() > ref.ate + ATRASO) return void await mudar({ [onde]: null }).catch(() => {});
  // As regras só deixam pegar uma vez: com dois bots ligados durante uma atualização, um só cumpre
  try { await gravar(onde + '/pego', AGORA); } catch { return; }
  const baixar = !!ref.baixar; rodando.add(codigo);
  try {
    const [link, autor, contas] = [await ler('upamento/' + codigo), await buscar(ref.uid), await ler('contas')];
    if (!autor || !podeFazer(autor, baixar)) return void await mudar({ [onde]: null, [`upamento/${codigo}`]: { situacao: 'feito', baixar: ref.baixar || null, aviso: 'Você não tem mais o cargo que pode fazer isso. Ninguém mudou de patente.' }, [`bot/upamentos/${codigo}`]: { uid: ref.uid, ate: ref.ate, feito: true } });
    const teto = tetoDe(autor), promo = novoId(), ms = link.membros || {};
    const extraDe = (u, para) => { const m = servidor().members.cache.get(u); return (m && avaliar(m, teto, baixar, para).extra) || []; };
    const fila = Object.entries(d.lista).filter(([u]) => ms[u]?.para !== undefined).slice(0, MAXIMO).map(([u, apelido]) => { const para = Number(d.para?.[u] ?? ms[u].para); return [u, { extra: extraDe(u, para), nome: ms[u].nome, de: ms[u].de, para, apelido, ...(baixar && { porque: (d.motivos?.[u] || '').trim().replace(/\s+/g, ' ') }), antes: servidor().members.cache.get(u)?.nickname ?? null, sit: 'fila' }]; });
    await mudar({ [`bot/upamentos/${codigo}`]: { ...ref, promo, pego: Date.now() }, [`upamento/${codigo}/situacao`]: 'fazendo', [`upamento/${codigo}/membros`]: null, [`promocoes/${promo}`]: { quando: AGORA, por: autor.displayName, porId: autor.id, baixar: ref.baixar || null, itens: Object.fromEntries(fila) } });
    for (const [u, x] of fila) await trava('patente:' + u, async () => {
      const r = await trocarPatente(u, x, teto, baixar).catch((e) => ({ motivo: recusa(e) }));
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
async function voltar(x, teto, baixar) {
  if (Math.max(x.de, x.para) >= teto) return 'Só quem está em patente acima pode desfazer.';
  const m = await buscar(x.id), [de, para] = [cargoDaPatente(x.de), cargoDaPatente(x.para)]; if (!m) return 'Saiu do servidor.';
  const tem = patentesDe(m); if (tem.length !== 1 || tem[0] !== x.para) return `A patente já mudou depois ${baixar ? 'desse rebaixamento' : 'dessa promoção'}.`;
  if (!de) return `Falta escolher o cargo de ${PATENTES[x.de].nome} nas configurações do upamento.`;
  const extra = (x.extra || []).filter(cargo), [sai, entra] = baixar ? [[], extra] : [extra, []], a = lerApelido(m.displayName), nick = m.displayName === x.apelido ? x.antes || null : a ? `[${PATENTES[x.de].sigla}] ${a.nome} [${a.rg}]` : undefined;
  try { await m.edit({ roles: cargosDe(m, [para.id, ...sai], [de.id, ...entra]), ...(!dono(m) && nick !== undefined && !(nick?.length > LIMITE) && { nick }), reason: 'Troca de patente desfeita pelo site' }); } catch (e) { return recusa(e); }
}
/* uid vazio: todas as que ainda valem na lista */
export async function desfazerUpamento(i, id, uid) {
  if (!/^[a-z0-9]{1,40}$/.test(id) || !/^\d{0,20}$/.test(uid)) throw new Aviso('Escolha uma promoção da lista.');
  const teto = tetoDe(i.member), p = await ler('promocoes/' + id) || {}, baixar = !!p.baixar, its = lista(p.itens).filter((x) => x.sit === 'ok' && !x.desfeito && (!uid || x.id === uid)), feitas = [], erros = [], contas = await ler('contas');
  if (!podeFazer(i.member, baixar)) throw semCargo(baixar);
  for (const { id: alvo } of its) await trava('patente:' + alvo, async () => {
    const onde = `promocoes/${id}/itens/${alvo}`, x = { ...await ler(onde), id: alvo }; if (x.desfeito) return;
    const erro = await voltar(x, teto, baixar).catch((e) => recusa(e));
    if (erro) return void erros.push(`⚠️ ${x.nome}: ${erro}`);
    await mudar({ [onde + '/desfeito']: { por: i.member.displayName, quando: AGORA } }); feitas.push(x); await postoNoSite(contas, alvo, x.de);
  });
  if (!feitas.length) throw new Aviso(erros.join('\n') || 'Isso já foi desfeito.');
  try {
    const ls = feitas.map((x) => `> <@${x.id}> volta para **${PATENTES[x.de].nome}**`), c = await canalBoletim(baixar);
    for (let n = 0; n < ls.length; n += 30) await postar(c, { content: [`### ↩️ ${baixar ? 'REBAIXAMENTO DESFEITO' : 'PROMOÇÃO DESFEITA'}`, ...ls.slice(n, n + 30), `**Responsável:** <@${i.member.id}>.`].join('\n'), allowedMentions: { parse: [] } });
  } catch (e) { console.error('aviso:', e.message); erros.push('⚠️ O bot não conseguiu postar o aviso no canal.'); }
  return [feitas.length === 1 ? `${baixar ? 'Rebaixamento' : 'Promoção'} de ${feitas[0].nome}: desfeito.` : `${feitas.length} trocas de patente desfeitas.`, ...erros].join('\n');
}

/* ---------- /configurar upamento ---------- */
const PARTES = [['upamento', 'Canais e quem promove'], ['patentes-1', 'Patentes: Recruta a 2° Sargento'], ['patentes-2', 'Patentes: 1° Sargento a Capitão'], ['patentes-3', 'Patentes: Major a Coronel'], ['extras-1', 'Cargos a mais: Soldado a 2° Sargento'], ['extras-2', 'Cargos a mais: 1° Sargento a Capitão'], ['extras-3', 'Cargos a mais: Major a Coronel'], ['rebaixamento', 'Rebaixamento']];
export const ehUpamento = (parte) => PARTES.some(([p]) => p === parte);
/* O resumo do que está escolhido, com um botão para cada formulário: o Discord só aceita 5 campos por formulário */
export function menuUpamento(i, topo = []) {
  if (!admin(i.member)) throw new Aviso('Só um administrador pode fazer isso.');
  const c = estado.config, diz = (k, s) => (c[k] || []).map((x) => `<${s}${x}>`).join(', '), botoes = PARTES.map(([p, nome]) => new ButtonBuilder().setCustomId('abrir:config:' + p).setLabel(nome).setStyle(p.startsWith('extras') ? ButtonStyle.Secondary : ButtonStyle.Primary));
  return {
    content: [...topo, '**Configuração do upamento**', `Canal do comando: ${diz('upamento', '#') || 'não escolhido'}`, `Boletim de promoção: ${diz('promocoes', '#') || 'no mesmo canal do comando'}${c.marca?.length ? `, marcando ${diz('marca', '@&')}` : ''}`, `Quem pode promover: ${diz('promove', '@&') || 'só administradores'}`, `Promove e rebaixa sem limite: ${diz('topo', '@&') || 'só administradores'}`, `Rebaixamento: canal ${diz('rebaixamento', '#') || 'do upamento'}, comunicado ${diz('boletimBaixa', '#') || 'no canal do boletim de promoção'}, usado por ${diz('rebaixa', '@&') || 'só administradores e quem está acima'}`, '',
      ...PATENTES.map((p) => `**${p.nome}:** ${diz('p_' + p.id, '@&') || '⚠️ não escolhido'}${c['x_' + p.id]?.length ? `, e recebe também ${diz('x_' + p.id, '@&')}` : ''}`), '',
      'O cargo do bot precisa ficar acima de todos esses, em Configurações do servidor > Cargos.'].join('\n').slice(0, 2000),
    components: [botoes.slice(0, 4), botoes.slice(4)].map((b) => new ActionRowBuilder().addComponents(...b)),
  };
}
