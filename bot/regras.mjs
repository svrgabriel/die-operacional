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
export const duracao = (ms) => { const m = Math.max(0, Math.floor(ms / MINUTO)); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`; };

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
/* Dias completos sem ponto, desde o último ponto, a chegada do cargo ou a volta da última ausência */
export function diasSemPonto({ ultimo = 0, desde = 0, ausencias }, agora = Date.now()) {
  const voltas = aprovadas(ausencias, agora).filter((a) => a.retorno <= hojeUTC(agora)).map((a) => a.retorno + 3 * HORA);
  return Math.floor((agora - Math.max(ultimo, desde, ...voltas)) / DIA);
}

export const tempo = (p, ate = p.fim || Date.now()) => ate - p.inicio - lista(p.pausas).reduce((s, x) => s + Math.max(0, (x.ate || ate) - x.de), 0);
export const pausa = (p) => lista(p.pausas).find((x) => !x.ate);
export const soma = (pontos, dias) => lista(pontos).filter((p) => p.inicio >= Date.now() - dias * DIA).reduce((s, p) => s + tempo(p), 0);
/* Fim do ponto fechado sozinho: a saída da call, sem ficar antes do início nem de uma pausa feita pelo site */
export const fimSozinho = (p, saiu) => Math.max(saiu, p.inicio, ...lista(p.pausas).flatMap((x) => [x.de, x.ate || 0]));
