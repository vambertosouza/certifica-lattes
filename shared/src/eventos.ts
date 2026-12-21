/** Eventos acadêmicos: modelo, validação e situação. Nada é publicado sem aprovação. */
import { areasValidas, ufValida, type AreaId } from './interesse';

export interface Evento {
  id: string; nome: string; area: AreaId; cidade: string; uf: string; online: boolean;
  /** AAAA-MM-DD */
  inicio: string; fim: string; prazoSubmissao: string;
  link: string; fonte: string;
  status: 'sugerido' | 'aprovado' | 'rejeitado';
}
export type Submissao = 'aberta' | 'encerrada' | 'sem_prazo';
export type EventoPublico = Omit<Evento, 'status'> & { submissao: Submissao };

/** Data de hoje no horário de Brasília. */
export const hojeBR = (now = new Date()) => new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);

const data = (v: unknown): string => {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : '';
};
const texto = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);

/** Devolve o evento limpo, sempre como "sugerido", ou null se faltar dado obrigatório. */
export function novaSugestao(v: any, id: string): Evento | null {
  const area = areasValidas([v?.area])[0], online = !!v?.online, uf = ufValida(v?.uf);
  const nome = texto(v?.nome, 160), inicio = data(v?.inicio), link = texto(v?.link, 400);
  const fim = v?.fim ? data(v.fim) : '', prazoSubmissao = v?.prazoSubmissao ? data(v.prazoSubmissao) : '';
  let url: URL | null = null;
  try { url = new URL(link); } catch { /* link inválido */ }
  if (!area || !nome || !inicio || url?.protocol !== 'https:' || (!online && !uf)) return null;
  if ((v?.fim && (!fim || fim < inicio)) || (v?.prazoSubmissao && !prazoSubmissao)) return null;
  return { id, nome, area, cidade: texto(v?.cidade, 80), uf, online, inicio, fim, prazoSubmissao, link: url.href, fonte: texto(v?.fonte, 120), status: 'sugerido' };
}

export const terminou = (e: Evento, hoje: string) => (e.fim || e.inicio) < hoje;
export const submissao = (e: Evento, hoje: string): Submissao => !e.prazoSubmissao ? 'sem_prazo' : e.prazoSubmissao >= hoje ? 'aberta' : 'encerrada';

/** Só aprovados e ainda não encerrados, do mais próximo ao mais distante. */
export function publicos(lista: Evento[], hoje: string, filtro: { area?: string; uf?: string } = {}): EventoPublico[] {
  return lista
    .filter(e => e.status === 'aprovado' && !terminou(e, hoje))
    .filter(e => (!filtro.area || e.area === filtro.area) && (!filtro.uf || e.uf === filtro.uf || e.online))
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .map(({ status: _s, ...e }) => ({ ...e, submissao: submissao({ ...e, status: 'aprovado' }, hoje) }));
}
