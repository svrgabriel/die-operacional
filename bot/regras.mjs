/* As regras combinadas, sem Discord e sem banco. As contas de ausência e de ponto são as mesmas de corregedoria/js/sistema.js:
   mudou lá, mude aqui. */
import { randomBytes } from 'node:crypto';

export const DIA = 86400000, HORA = 3600000, MINUTO = 60000;
export const MIN_AUSENCIA = 3;                 // dias
export const PRAZO_AUSENCIA = 12 * HORA;       // sem resposta nesse prazo, vale como aprovada
export const TOLERANCIA = 5 * MINUTO;          // para fechar o ponto depois de sair da call
export const SEM_PONTO = 3;                    // dias sem ponto até o primeiro aviso

export const hex = (n) => randomBytes(n).toString('hex');
export const novoId = () => Date.now().toString(36) + hex(4);
export const lista = (o) => Object.entries(o || {}).map(([id, v]) => ({ ...v, id }));

const BR = { timeZone: 'America/Sao_Paulo' };
export const dia = (t) => new Date(t).toLocaleDateString('pt-BR', BR);
export const diaHora = (t) => new Date(t).toLocaleString('pt-BR', { ...BR, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
/* Datas de ausência são guardadas como meia-noite UTC do dia escolhido */
export const diaUTC = (t) => new Date(t).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
export const hojeUTC = (agora = Date.now()) => Date.parse(new Date(agora - 3 * HORA).toISOString().slice(0, 10));
const dois = (n) => String(n).padStart(2, '0');
export const duracao = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}h ${dois(Math.floor(s / 60) % 60)}min ${dois(s % 60)}s`; };

/* "5/1", "05/01/27" ou "05/01/2027". Sem o ano, vale a próxima vez que esse dia chegar. Devolve null se a data não existir. */
export function lerData(texto, agora = Date.now()) {
  const m = texto.trim().match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/);
  if (!m) return null;
  const d = +m[1], mes = +m[2], hoje = hojeUTC(agora);
  const de = (ano) => { const t = Date.UTC(ano, mes - 1, d), x = new Date(t); return x.getUTCDate() === d && x.getUTCMonth() === mes - 1 ? t : null; };
  if (m[3]) return de(m[3].length === 2 ? 2000 + +m[3] : +m[3]);
  const ano = new Date(hoje).getUTCFullYear(), t = de(ano);
  return t !== null && t < hoje ? de(ano + 1) : t;
}

/* "19h", "19h30", "19:30" ou "19". Devolve quanto tempo passou desde a meia-noite, ou null. */
export function lerHora(texto) {
  const m = texto.trim().toLowerCase().match(/^(\d{1,2})(?:\s*[h:]\s*(\d{2})?)?$/);
  return m && +m[1] < 24 && +(m[2] || 0) < 60 ? +m[1] * HORA + +(m[2] || 0) * MINUTO : null;
}

/* "2h", "2h30", "2:30", "45min" ou "2" (horas). Devolve milissegundos, ou null se não der para entender ou passar de 200 horas. */
export function lerDuracao(texto) {
  const t = texto.trim().toLowerCase(), h = t.match(/^(\d{1,3})(?:\s*(?:horas?|h|:)\s*(?:e\s*)?(?:([0-5]?\d)\s*(?:minutos?|min|m)?)?)?$/), m = t.match(/^(\d{1,4})\s*(?:minutos?|min|m)$/);
  const ms = h ? +h[1] * HORA + +(h[2] || 0) * MINUTO : m ? +m[1] * MINUTO : 0;
  return ms > 0 && ms <= 200 * HORA ? ms : null;
}
/* A semana (de segunda a domingo) ou o mês de agora, ou "atras" períodos antes, à meia-noite de Brasília */
export function periodo(tipo, atras = 0, agora = Date.now()) {
  const hoje = hojeUTC(agora), d = new Date(hoje), mes = (n) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1), seg = hoje - ((d.getUTCDay() + 6) % 7) * DIA;
  const [de, ate] = tipo === 'mes' ? [mes(-atras), mes(1 - atras)] : [seg - 7 * atras * DIA, seg + 7 * (1 - atras) * DIA];
  return { de: de + 3 * HORA, ate: ate + 3 * HORA };
}

/* "[POSTO] Nome Sobrenome [00000]" */
export function lerApelido(apelido) {
  const m = apelido.match(/^\s*\[([^\]]{1,30})\]\s*(.{1,40}?)\s*\[\s*(\d{1,8})\s*\]\s*$/);
  return m && { posto: m[1].trim(), nome: m[2].trim(), rg: m[3] };
}
export const apelido = (c) => `[${c.posto}] ${c.nome} [${c.rg}]`;

export const sitAusencia = (a, agora = Date.now()) => (a.situacao === 'analise' && agora >= a.criado + PRAZO_AUSENCIA ? 'aprovada' : a.situacao);
const aprovadas = (as, agora) => lista(as).filter((a) => sitAusencia(a, agora) === 'aprovada');
export const ausente = (as, agora = Date.now()) => aprovadas(as, agora).some((a) => a.ida <= hojeUTC(agora) && hojeUTC(agora) < a.retorno);
export const choque = (as, ida, retorno) => lista(as).find((a) => sitAusencia(a) !== 'recusada' && a.ida < retorno && ida < a.retorno);
/* Da menor para a maior: a promoção vai sempre para a seguinte. A ordem e os ids ficam gravados nas configurações e no histórico; "nomes" serve para achar o cargo no servidor. */
export const PATENTES = [
  ['rct', 'Recruta', 'RCT', 'recruta'], ['sd', 'Soldado', 'SD', 'soldado'], ['cb', 'Cabo', 'CB', 'cabo'],
  ['sgt3', '3° Sargento', '3°SGT', 'terceiro sargento|3o? sargento'], ['sgt2', '2° Sargento', '2°SGT', 'segundo sargento|2o? sargento'], ['sgt1', '1° Sargento', '1°SGT', 'primeiro sargento|1o? sargento'],
  ['st', 'Subtenente', 'ST', 'sub ?tenente'], ['ten2', '2° Tenente', '2°TEN', 'segundo tenente|2o? tenente'], ['ten1', '1° Tenente', '1°TEN', 'primeiro tenente|1o? tenente'],
  ['cap', 'Capitão', 'CAP', 'capitao'], ['maj', 'Major', 'MAJ', 'major'], ['tc', 'Tenente-coronel', 'TC', 'tenente coronel'], ['cel', 'Coronel', 'CEL', '(?<!tenente )coronel'],
].map(([id, nome, sigla, nomes]) => ({ id, nome, sigla, nomes: new RegExp(`(^| )(${nomes})( |$)`) }));

/* Dias completos sem ponto, desde o último ponto, a chegada do cargo ou a volta da última ausência */
export function diasSemPonto({ ultimo = 0, desde = 0, ausencias }, agora = Date.now()) {
  const voltas = aprovadas(ausencias, agora).filter((a) => a.retorno <= hojeUTC(agora)).map((a) => a.retorno + 3 * HORA);
  return Math.floor((agora - Math.max(ultimo, desde, ...voltas)) / DIA);
}

/* ajuste: horas postas ou tiradas à mão, com sinal */
export const tempo = (p, ate = p.fim || Date.now()) => (p.ajuste || 0) + ate - p.inicio - lista(p.pausas).reduce((s, x) => s + Math.max(0, (x.ate || ate) - x.de), 0);
export const pausa = (p) => lista(p.pausas).find((x) => !x.ate);
export const soma = (pontos, dias) => lista(pontos).filter((p) => p.inicio >= Date.now() - dias * DIA).reduce((s, p) => s + tempo(p), 0);
/* Fim do ponto fechado sozinho: a saída da call, sem ficar antes do início nem de uma pausa feita pelo site */
export const fimSozinho = (p, saiu) => Math.max(saiu, p.inicio, ...lista(p.pausas).flatMap((x) => [x.de, x.ate || 0]));
