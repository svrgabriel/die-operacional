/* /pontos: o menu, o ranking, o ajuste de horas à mão e o zeramento. Ver os pontos de alguém fica em ponto.mjs. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, LabelBuilder, UserSelectMenuBuilder } from 'discord.js';
import { AGORA, ler, mudar } from './banco.mjs';
import { Aviso, campo, contaDe, contaNoSite, estado, ficha, formulario, privado, quemE, servidor, temCargo, texto, trava, VERMELHO } from './base.mjs';
import { aberto, formPontos, gerente, podeVer } from './ponto.mjs';
import { apelido, diaUTC, diaHora, duracao, HORA, lerDuracao, lista, novoId, pausa, periodo, tempo } from './regras.mjs';

const soGerente = (m) => { if (!gerente(m)) throw new Aviso('Você não tem o cargo que mexe nas horas do ponto. Um administrador escolhe esse cargo em `/configurar cargos`.'); };
const fila = (...bs) => new ActionRowBuilder().addComponents(bs.map(([id, nome, estilo = ButtonStyle.Secondary]) => new ButtonBuilder().setCustomId(id).setLabel(nome).setStyle(estilo)));

/* "abrir:" mostra um formulário; "pontos:" responde direto */
export function menuPontos(i) {
  podeVer(i.member);
  const linhas = [fila(['abrir:pontos:ver', 'Ver pontos', ButtonStyle.Primary], ['pontos:ranking:semana:0', 'Ranking semanal'], ['pontos:ranking:mes:0', 'Ranking mensal'])];
  if (gerente(i.member)) linhas.push(fila(['abrir:pontos:mais', 'Adicionar horas', ButtonStyle.Success], ['abrir:pontos:menos', 'Remover horas'], ['abrir:pontos:zerar', 'Zerar todos', ButtonStyle.Danger], ...(estado.zerado ? [['abrir:pontos:desfazer', 'Desfazer o último zeramento']] : [])));
  return { content: '**Pontos**: o que você quer fazer?', components: linhas };
}

/* ---------- ranking: semana de segunda a domingo ou mês do calendário ---------- */
export async function ranking(i, tipo, atras) {
  podeVer(i.member);
  const { de, ate } = periodo(tipo, +atras), [contas, pontos, serv] = await Promise.all([ler('contas'), ler('pontos'), ler('emServico')]);
  const ls = lista(contas).map((c) => ({ c, t: lista(pontos?.[c.id]).filter((p) => p.inicio >= de && p.inicio < ate).reduce((s, p) => s + tempo(p), 0) })).filter((x) => x.t >= 1000).sort((a, b) => b.t - a.t);
  let corpo = '', n = 0;
  for (const { c, t } of ls) { const l = `${['🥇', '🥈', '🥉'][n] || `${n + 1}.`} ${apelido(c)}: **${duracao(t)}**${serv?.[c.id] ? ' 🟢' : ''}\n`; if (corpo.length + l.length > 3800) break; corpo += l; n++; }
  if (n < ls.length) corpo += `E mais ${ls.length - n}.`;
  const nome = tipo === 'mes' ? 'mensal' : 'semanal', outro = +atras ? ['0', tipo === 'mes' ? 'Ver este mês' : 'Ver esta semana'] : ['1', tipo === 'mes' ? 'Ver o mês passado' : 'Ver a semana passada'];
  return { embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle(`🏆 Ranking ${nome}`).setDescription(`De ${diaUTC(de - 3 * HORA)} a ${diaUTC(ate - 3 * HORA - 1)}\n\n${corpo || 'Ninguém tem horas nesse período.'}`).setFooter({ text: '🟢 em serviço agora' })], components: [fila([`pontos:ranking:${tipo}:${outro[0]}`, outro[1]])] };
}

/* ---------- adicionar e remover horas: um registro à parte, que entra nos totais do dia em que foi feito ---------- */
function formAjuste(i, sinal) {
  soGerente(i.member);
  return formulario('pontos-ajuste:' + sinal, sinal === 'mais' ? 'Adicionar horas' : 'Remover horas', [
    new LabelBuilder().setLabel('Militar').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('quem')),
    texto('tempo', 'Quanto tempo?', { max: 20, exemplo: '2h30', dica: 'Como 2h, 2h30 ou 45min' }), texto('motivo', 'Motivo', { max: 100 })]);
}
export async function ajustar(i, sinal) {
  soGerente(i.member);
  const ms = lerDuracao(campo(i, 'tempo')), motivo = campo(i, 'motivo').replace(/\s+/g, ' '), u = i.fields.getSelectedUsers('quem', true).first(), m = await servidor().members.fetch(u.id).catch(() => null);
  if (!ms) throw new Aviso('Não entendi o tempo. Escreva como `2h`, `2h30` ou `45min`, até 200 horas.');
  if (!motivo) throw new Aviso('Escreva o motivo.');
  if (!m) throw new Aviso(`<@${u.id}> não está no servidor.`);
  const mid = temCargo(m, 'militar') ? (await contaDe(m)).id : contaNoSite(await ler('contas'))(m), por = quemE(i.member), mais = sinal === 'mais';
  if (!mid) throw new Aviso(`<@${u.id}> não tem o cargo de militar nem conta no site.`);
  return trava(mid, async () => {
    const total = lista(await ler('pontos/' + mid)).reduce((s, p) => s + tempo(p), 0);
    if (!mais && ms > total) throw new Aviso(`<@${u.id}> só tem ${duracao(total)} registradas. Não dá para remover ${duracao(ms)}.`);
    await mudar({ [`pontos/${mid}/${novoId()}`]: { inicio: AGORA, fim: AGORA, origem: 'ajuste', ajuste: mais ? ms : -ms, motivo, fechadoPor: por } });
    privado(u.id, `### ⏱️ HORAS ${mais ? 'ADICIONADAS' : 'REMOVIDAS'}\n${ficha(['Tempo', `${mais ? '+' : '-'}${duracao(ms)}`], ['Por', por], ['Motivo', motivo])}`);
    return `${duracao(ms)} ${mais ? 'adicionadas a' : 'removidas de'} <@${u.id}>. Total registrado: **${duracao(total + (mais ? ms : -ms))}**.`;
  });
}

/* ---------- zerar: os pontos saem da contagem e vão para pontosArquivo. Nada é apagado. ---------- */
const PALAVRA = { zerar: 'ZERAR', desfazer: 'DESFAZER' };
function formConfirma(i, acao) {
  soGerente(i.member);
  return formulario('pontos-' + acao, acao === 'zerar' ? 'Zerar os pontos de todos' : 'Desfazer o último zeramento', [
    texto('confirma', `Digite ${PALAVRA[acao]} para confirmar`, { max: 10, dica: acao === 'zerar' ? 'As horas de todos os militares voltam a zero' : 'Os pontos zerados voltam a contar, junto com os novos' })]);
}
function confirmado(i, acao) {
  soGerente(i.member);
  if (campo(i, 'confirma').toUpperCase() !== PALAVRA[acao]) throw new Aviso(`Nada mudou: faltou digitar ${PALAVRA[acao]}.`);
}
async function emPartes(itens, fn) { for (let n = 0; n < itens.length; n += 300) await mudar(Object.fromEntries(itens.slice(n, n + 300).flatMap(fn))); }
const planos = (arv) => Object.entries(arv || {}).flatMap(([mid, l]) => Object.entries(l).map(([id, p]) => ({ mid, id, p })));
export const zerar = (i) => trava('zerar', async () => {
  confirmado(i, 'zerar');
  // Se um zeramento anterior parou no meio, continua nele, para o "desfazer" trazer tudo de volta
  const z = estado.zerado && !estado.zerado.pronto ? estado.zerado : { id: novoId(), quando: Date.now(), por: quemE(i.member) }, arq = 'pontosArquivo/' + z.id;
  if (!await ler('pontos')) return 'Não há nenhum ponto para zerar.';
  await mudar({ [`${arq}/quando`]: z.quando, [`${arq}/por`]: z.por, 'bot/zerado': z }); estado.zerado = z;
  // Quem está em serviço continua: o ponto aberto fecha no arquivo, e outro começa agora
  let abertos = 0; const gente = new Set();
  for (const mid of Object.keys(await ler('emServico') || {})) await trava(mid, async () => {
    const p = await aberto(mid); if (!p) return;
    const { id, ...resto } = p, novo = novoId(), s = estado.servico[mid] && { ...estado.servico[mid], id: novo, inicio: Date.now() };
    await mudar({ [`${arq}/pontos/${mid}/${id}`]: { ...resto, fim: AGORA, fechadoPor: 'zeramento' }, [`pontos/${mid}/${id}`]: null,
      [`pontos/${mid}/${novo}`]: { inicio: AGORA, origem: p.origem, ...(pausa(p) && { pausas: { p0: { de: AGORA } } }) }, [`emServico/${mid}`]: novo, ...(s && { [`bot/servico/${mid}`]: s }) });
    if (s) estado.servico[mid] = s;
    abertos++; gente.add(mid);
  });
  const todos = planos(await ler('pontos')), serv = await ler('emServico') || {}, vao = todos.filter(({ mid, id }) => serv[mid] !== id);
  await emPartes(vao, ({ mid, id, p }) => [[`${arq}/pontos/${mid}/${id}`, p], [`pontos/${mid}/${id}`, null]]);
  await mudar({ 'bot/zerado/pronto': true }); estado.zerado = { ...z, pronto: true };
  for (const { mid } of vao) gente.add(mid);
  return `Pontos zerados: ${vao.length + abertos} registros de ${gente.size} ${gente.size === 1 ? 'militar' : 'militares'} saíram da contagem.${abertos ? ` Quem está em serviço (${abertos}) continua com o ponto aberto, contando a partir de agora.` : ''}\nFoi sem querer? Use \`/pontos\` e clique em **Desfazer o último zeramento**.`;
});
export const desfazer = (i) => trava('zerar', async () => {
  confirmado(i, 'desfazer');
  const z = estado.zerado; if (!z) throw new Aviso('Não há zeramento para desfazer.');
  const voltam = planos(await ler(`pontosArquivo/${z.id}/pontos`));
  await emPartes(voltam, ({ mid, id, p }) => [[`pontos/${mid}/${id}`, p]]);
  await mudar({ [`pontosArquivo/${z.id}/desfeitoPor`]: quemE(i.member), 'bot/zerado': null }); estado.zerado = null;
  return `Zeramento de ${diaHora(z.quando)} desfeito: ${voltam.length} registros voltaram a contar, junto com os que vieram depois.`;
});

export const formsPontos = { ver: formPontos, mais: (i) => formAjuste(i, 'mais'), menos: (i) => formAjuste(i, 'menos'), zerar: (i) => formConfirma(i, 'zerar'), desfazer: (i) => formConfirma(i, 'desfazer') };
