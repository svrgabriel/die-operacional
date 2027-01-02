/* Bate-ponto: painel com botões, fechamento sozinho de quem sai da call, histórico e aviso de quem está sem ponto */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, LabelBuilder, PermissionFlagsBits, UserSelectMenuBuilder, ChannelSelectMenuBuilder } from 'discord.js';
import { AGORA, ler, mudar } from './banco.mjs';
import { admin, Aviso, canal, cliente, contaDe, contaNoSite, estado, ficha, formulario, precisa, privado, servidor, soMilitar, temCargo, trava, VERMELHO } from './base.mjs';
import { apelido, ausente, dia, diaHora, diasSemPonto, duracao, fimSozinho, lerApelido, lista, novoId, pausa, SEM_PONTO, soma, tempo, TOLERANCIA } from './regras.mjs';

/* ---------- painel ---------- */
const botao = (id, nome, estilo = ButtonStyle.Secondary) => { const b = new ButtonBuilder().setCustomId('ponto:' + id).setStyle(estilo); return nome === '📂' ? b.setEmoji(nome) : b.setLabel(nome); };
const painel = () => ({
  embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle('Bate ponto 📗').setDescription('Não esqueça de fechar seu ponto!!! O ponto só funcionará nas calls de patrulhamento.')],
  components: [
    new ActionRowBuilder().addComponents(botao('iniciar', 'Iniciar', ButtonStyle.Success), botao('pausar', 'Pausar'), botao('retornar', 'Retornar'), botao('terminar', 'Terminar', ButtonStyle.Danger)),
    new ActionRowBuilder().addComponents(botao('meus', '📂'), botao('info', 'Ver informações')),
  ],
});
export const formPainel = (i) => formulario('painel', 'Painel do bate-ponto', [new LabelBuilder().setLabel('Em que canal o painel vai ficar?').setChannelSelectMenuComponent(new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(ChannelType.GuildText))]);
export async function postarPainel(i) {
  if (!admin(i.member)) throw new Aviso('Só um administrador pode fazer isso.');
  const c = servidor().channels.cache.get(i.fields.getSelectedChannels('canal', true).firstKey());
  await porPainel(c);
  return `Painel pronto em <#${c.id}>.`;
}
/* Se o painel já está no canal, atualiza o mesmo em vez de repetir */
async function porPainel(c) {
  try {
    const meu = (await c.messages.fetch({ limit: 50 })).find((m) => m.author.id === cliente.user.id && m.components[0]?.components?.[0]?.customId === 'ponto:iniciar');
    await (meu ? c.messages.edit(meu.id, painel()) : c.send(painel()));
  } catch (e) { console.error(e); throw new Aviso(`O bot não consegue escrever em <#${c?.id}>. Nas permissões do canal, libere para ele "Ver canal", "Enviar mensagens", "Inserir links" e "Ver histórico de mensagens".`); }
}
/* /make bate-ponto: usa o canal de texto "bate-ponto", com ou sem emoji no nome, ou cria um em que só o bot escreve */
export async function criarCanalPonto(i) {
  if (!admin(i.member)) throw new Aviso('Só um administrador pode fazer isso.');
  const g = servidor(), F = PermissionFlagsBits, letras = (t) => t.toLowerCase().replace(/[^a-z]/g, '');
  const ja = g.channels.cache.find((c) => c.type === ChannelType.GuildText && letras(c.name) === 'bateponto');
  if (!ja && !g.members.me.permissions.has(F.ManageChannels)) throw new Aviso('O bot não tem permissão para criar canais. Em Configurações do servidor > Cargos, abra o cargo do bot, ligue "Gerenciar canais" e use o comando de novo. Ou crie você mesmo um canal de texto chamado `bate-ponto`, que o bot usa ele.');
  const c = ja || await g.channels.create({ name: 'bate-ponto', type: ChannelType.GuildText, topic: 'Inicie, pause, retome e feche seu ponto pelos botões.', permissionOverwrites: [
    { id: g.id, deny: [F.SendMessages] }, { id: cliente.user.id, allow: [F.ViewChannel, F.SendMessages, F.EmbedLinks, F.ReadMessageHistory] }] });
  await porPainel(c);
  return `${ja ? 'Canal já existente reaproveitado' : 'Canal criado'}: <#${c.id}>. Os botões do ponto estão lá.${estado.config.patrulha?.length && estado.config.militar?.length ? '' : '\n⚠️ Para o ponto funcionar, escolha as calls em `/configurar canais` e o cargo de militar em `/configurar cargos`.'}`;
}

/* ---------- botões ---------- */
const naCall = (id) => { const c = servidor()?.voiceStates.cache.get(id)?.channelId; return !!c && (estado.config.patrulha || []).includes(c); };
const exigeCall = (m) => { const ids = precisa('patrulha'); if (!naCall(m.id)) throw new Aviso(`Entre em uma call de patrulhamento: ${ids.map((x) => `<#${x}>`).join(', ')}.`); };
export async function aberto(mid) {
  const id = await ler('emServico/' + mid), p = id && await ler(`pontos/${mid}/${id}`);
  return p ? { ...p, id } : null;
}
const exigePonto = (p) => { if (!p) throw new Aviso('Você não tem ponto aberto. Clique em **Iniciar**.'); return p; };

export async function clique(i, qual) {
  const m = i.member;
  soMilitar(m);
  const mid = (await contaDe(m)).id;
  if (qual === 'meus') return historico(mid, 'Seus pontos');
  return trava(mid, async () => {
    const p = await aberto(mid);
    if (qual === 'info') return informacoes(mid, p);
    if (qual === 'iniciar') {
      exigeCall(m);
      if (p) throw new Aviso(`Seu ponto já está aberto desde ${diaHora(p.inicio)}.`);
      const id = novoId(), s = { id, discord: m.id, inicio: Date.now() };
      await mudar({ [`pontos/${mid}/${id}`]: { inicio: AGORA, origem: 'bot' }, [`emServico/${mid}`]: id, [`ultimo/${mid}`]: AGORA, [`bot/servico/${mid}`]: s });
      estado.servico[mid] = s;
      if (!naCall(m.id)) await saiu(mid, Date.now());   // saiu enquanto o banco gravava
      return 'Ponto iniciado. Bom patrulhamento!';
    }
    exigePonto(p);
    const x = pausa(p), onde = `pontos/${mid}/${p.id}`;
    if (qual === 'pausar') {
      exigeCall(m); if (x) throw new Aviso('Seu ponto já está pausado. Clique em **Retornar** para voltar a contar.');
      await mudar({ [`${onde}/pausas/p${lista(p.pausas).length}`]: { de: AGORA } });
      return `Ponto pausado em ${duracao(tempo(p))}. Clique em **Retornar** para voltar a contar.`;
    }
    if (qual === 'retornar') {
      exigeCall(m); if (!x) throw new Aviso('Seu ponto não está pausado.');
      await mudar({ [`${onde}/pausas/${x.id}`]: { de: x.de, ate: AGORA } });
      return 'Ponto retomado.';
    }
    await mudar({ [`${onde}/fim`]: AGORA, [`emServico/${mid}`]: null, [`ultimo/${mid}`]: AGORA, [`bot/servico/${mid}`]: null });
    delete estado.servico[mid];
    return `Ponto fechado. Tempo de serviço: **${duracao(tempo(p))}**.`;
  });
}

async function informacoes(mid, p) {
  const pontos = await ler('pontos/' + mid), x = p && pausa(p);
  return { embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle('Seu ponto').setDescription([
    p ? `${x ? 'Pausado' : 'Em serviço'}. Iniciado em ${diaHora(p.inicio)}, com ${duracao(tempo(p))} contados.` : 'Sem ponto aberto.',
    `Últimos 7 dias: **${duracao(soma(pontos, 7))}**\nÚltimos 30 dias: **${duracao(soma(pontos, 30))}**`,
    'O ponto só funciona nas calls de patrulhamento. Se você sair da call sem fechar, tem 5 minutos para fechar ou voltar. Depois disso ele fecha sozinho e conta só até a hora em que você saiu.',
  ].join('\n\n'))] };
}

/* ---------- histórico ---------- */
async function historico(mid, titulo) {
  const pontos = await ler('pontos/' + mid), ls = lista(pontos).sort((a, b) => b.inicio - a.inicio);
  const linhas = ls.slice(0, 15).map((p) => p.ajuste ? `${diaHora(p.inicio)}: **${p.ajuste > 0 ? '+' : '-'}${duracao(Math.abs(p.ajuste))}**, ajuste de ${p.fechadoPor} (${p.motivo})` : `${diaHora(p.inicio)} até ${!p.fim ? 'agora' : dia(p.fim) === dia(p.inicio) ? diaHora(p.fim).slice(-5) : diaHora(p.fim)}: **${duracao(tempo(p))}**${p.fechadoPor ? ` (fechado por ${p.fechadoPor})` : ''}`);
  if (ls.length > 15) linhas.push(`E mais ${ls.length - 15}. A lista completa fica no site da Corregedoria.`);
  return { embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle(`📂 ${titulo} (${ls.filter((p) => !p.ajuste).length})`).setDescription(ls.length ? `Últimos 7 dias: **${duracao(soma(pontos, 7))}**. Últimos 30 dias: **${duracao(soma(pontos, 30))}**.\n\n${linhas.join('\n')}` : 'Nenhum ponto registrado.')] };
}
/* Quem mexe nas horas: cargo próprio, escolhido no fim do /configurar cargos */
export const gerente = (m) => admin(m) || temCargo(m, 'horas');
export const podeVer = (m) => { if (!gerente(m) && !temCargo(m, 'pontos')) throw new Aviso('Você não tem o cargo que vê os pontos de todos. Para ver os seus, use o botão 📂 do painel.'); };
export const formPontos = (i) => { podeVer(i.member); return formulario('pontos', 'Ver pontos', [new LabelBuilder().setLabel('Militar').setDescription('Deixe vazio para ver o total de todos').setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId('quem').setRequired(false))]); };
export async function verPontos(i) {
  podeVer(i.member);
  const alvo = i.fields.getSelectedUsers('quem')?.first(), contas = lista(await ler('contas'));
  if (alvo) {
    const m = servidor().members.cache.get(alvo.id), a = m && lerApelido(m.displayName), c = contas.find((x) => x.id === estado.discord[alvo.id]) || (a && contas.find((x) => !x.excluida && x.rg === a.rg));
    if (!c) throw new Aviso(`<@${alvo.id}> ainda não registrou nenhum ponto.`);
    return historico(c.id, `Pontos de ${apelido(c)}`);
  }
  const [pontos, serv] = await Promise.all([ler('pontos'), ler('emServico')]);
  const linhas = contas.filter((c) => pontos?.[c.id]).map((c) => ({ c, s: soma(pontos[c.id], 7), t: soma(pontos[c.id], 30) })).sort((a, b) => b.s - a.s || b.t - a.t)
    .map(({ c, s, t }) => `${serv?.[c.id] ? '🟢 ' : ''}${apelido(c)}: **${duracao(s)}** em 7 dias, ${duracao(t)} em 30 dias`);
  let texto = '', n = 0; for (const l of linhas) { if (texto.length + l.length > 3800) break; texto += l + '\n'; n++; }
  if (n < linhas.length) texto += `E mais ${linhas.length - n}. A lista completa fica no site da Corregedoria.`;
  return { embeds: [new EmbedBuilder().setColor(VERMELHO).setTitle(`📂 Pontos de todos (${linhas.length})`).setDescription(texto || 'Nenhum ponto registrado.').setFooter({ text: '🟢 em serviço agora' })] };
}

/* ---------- quem sai da call ---------- */
async function saiu(mid, quando) {
  const s = { ...estado.servico[mid], saiu: quando, ate: Date.now() + TOLERANCIA };
  estado.servico[mid] = s;
  await mudar({ [`bot/servico/${mid}`]: s });
  await privado(s.discord, '### ⚠️ SEU PONTO ESTÁ ABERTO\nVocê saiu da call de patrulhamento com o ponto aberto. **Volte ou feche o ponto em 5 minutos.** Depois disso ele fecha sozinho e conta só até a hora em que você saiu.');
}
async function conferir(mid, quando) {
  const s = estado.servico[mid]; if (!s) return;
  const dentro = naCall(s.discord);
  if (!dentro && !s.saiu) return saiu(mid, Math.max(s.inicio, quando));
  if (dentro && s.saiu) { const { saiu: _, ate: __, ...resto } = s; estado.servico[mid] = resto; return mudar({ [`bot/servico/${mid}`]: resto }); }
  if (dentro || Date.now() < s.ate) return;
  const p = await aberto(mid);
  if (p?.id === s.id) {
    const fim = fimSozinho(p, s.saiu);
    await mudar({ [`pontos/${mid}/${s.id}/fim`]: fim, [`pontos/${mid}/${s.id}/fechadoPor`]: 'bot, saiu da call', [`emServico/${mid}`]: null, [`bot/servico/${mid}`]: null });
    privado(s.discord, `### 🔒 PONTO FECHADO SOZINHO\nVocê saiu da call de patrulhamento e não voltou em 5 minutos.\n${ficha(['Tempo de serviço', duracao(tempo(p, fim))])}`);
  } else await mudar({ [`bot/servico/${mid}`]: null });
  delete estado.servico[mid];
}
const falhou = (oQue) => (e) => console.error(oQue, e);
export function mudouCall(antes, depois) {
  if (depois.guild.id !== estado.servidor || antes.channelId === depois.channelId) return;
  const agora = Date.now(), mid = Object.keys(estado.servico).find((x) => estado.servico[x].discord === depois.id);
  if (mid) trava(mid, () => conferir(mid, agora)).catch(falhou('call'));
}
/* De 30 em 30 segundos. Também pega quem saiu com o bot desligado: aí vale a última hora em que ele estava ligado. */
export async function ronda() {
  if (!servidor()?.available) return;
  const visto = estado.vivo || Date.now(), mids = Object.keys(estado.servico);
  if (mids.length) {
    const serv = await ler('emServico') || {};
    for (const mid of mids) await trava(mid, async () => {
      const s = estado.servico[mid]; if (!s) return;
      if (serv[mid] !== s.id && await ler('emServico/' + mid) !== s.id) { delete estado.servico[mid]; return mudar({ [`bot/servico/${mid}`]: null }); }   // fechado pelo site
      await conferir(mid, visto);
    }).catch(falhou('ponto ' + mid));
  }
  await mudar({ 'bot/vivo': Date.now() }); estado.vivo = Date.now();
}

/* ---------- quem está sem ponto ---------- */
export async function cobrar() {
  if (!servidor()?.available || !estado.config.militar?.length || !estado.config.aviso?.length) return;
  const [membros, ultimo, serv, aus, contas] = await Promise.all([servidor().members.fetch(), ler('ultimo'), ler('emServico'), ler('ausencias'), ler('contas')]);
  const militares = membros.filter((m) => !m.user.bot && temCargo(m, 'militar')), agora = Date.now(), muda = {};
  // O Discord não diz quando a pessoa recebeu o cargo: vale a primeira vez que o bot a viu com ele.
  for (const id of militares.keys()) if (!estado.desde[id]) { estado.desde[id] = agora; muda[`bot/desde/${id}`] = agora; }
  for (const id of Object.keys(estado.desde)) if (!militares.has(id)) { delete estado.desde[id]; delete estado.avisos[id]; muda[`bot/desde/${id}`] = null; muda[`bot/avisos/${id}`] = null; }
  if (Object.keys(muda).length) await mudar(muda);
  const c = await canal('aviso'), acha = contaNoSite(contas);
  for (const [id, m] of militares) {
    const mid = acha(m);
    const dias = mid && (serv?.[mid] || ausente(aus?.[mid])) ? 0 : diasSemPonto({ ultimo: ultimo?.[mid], desde: estado.desde[id], ausencias: aus?.[mid] });
    const n = dias >= SEM_PONTO ? dias : null;
    if ((estado.avisos[id] ?? null) === n) continue;
    if (n) await c.send({ content: `### ⏰ AVISO DE PONTO\n<@${id}> está há **${n} dias** sem registrar ponto!\n> Bata o ponto em uma call de patrulhamento. Se precisar se afastar, peça com \`/ausencia\`.`, allowedMentions: { users: [id] } });
    await mudar({ [`bot/avisos/${id}`]: n }); if (n) estado.avisos[id] = n; else delete estado.avisos[id];
  }
}
