/**
 * Base de interesse e de eventos. Fica numa instância própria do Durable Object, separada das
 * licenças: nenhuma operação daqui lê ou altera créditos, e nenhum dado de certificado entra.
 *
 *   ins:<hash do e-mail>   cadastro confirmado: e-mail, áreas, estado, aceite e segredo de saída
 *   pend:<hash>            código pendente (sem o e-mail), apagado quando vence
 *   envio:<hash>, dia:...  limites de envio
 *   met:<nome>             contadores somados, sem identificar pessoas
 *   ev:<id>                evento sugerido, aprovado ou rejeitado
 */
import { POLITICA_VERSAO, terminou, type AreaId, type Evento } from '@cl/shared';
import { igual, sha256 } from './licencas';

export interface Base {
  get<T>(k: string): Promise<T | undefined>;
  put<T>(k: string, v: T): Promise<void>;
  delete(k: string): Promise<unknown>;
  list<T>(o: { prefix: string }): Promise<Map<string, T>>;
}

export interface Inscrito { email: string; areas: AreaId[]; uf: string; aceite: { em: string; versao: string }; segredo: string }
type Cadastro = { areas: AreaId[]; uf: string };
type Pendente = { h: string; tentativas: number; ate: number; cadastro?: Cadastro };
export type Metrica = 'convite_visto' | 'aceitou' | 'confirmado' | 'avaliacao_1' | 'avaliacao_2' | 'avaliacao_3' | 'avaliacao_4' | 'avaliacao_5';

export type OpBase =
  | { tipo: 'int.pedirCodigo'; id: string; codigoHash: string; cadastro?: Cadastro; limiteDia: number }
  | { tipo: 'int.confirmar'; id: string; email: string; codigo: string; segredo: string }
  | { tipo: 'int.ler'; id: string; segredo: string }
  | { tipo: 'int.atualizar'; id: string; segredo: string; cadastro: Cadastro }
  | { tipo: 'int.excluir'; id: string; segredo: string }
  | { tipo: 'int.metrica'; nome: Metrica }
  | { tipo: 'int.resumo' }
  | { tipo: 'int.inscritos' }
  | { tipo: 'int.sugerir'; evento: Evento }
  | { tipo: 'int.eventos' }
  | { tipo: 'int.moderar'; id: string; status: 'aprovado' | 'rejeitado' };

const CODIGO_TTL = 10 * 60_000, TENTATIVAS = 5, ENVIOS_POR_PESSOA = 5, FILA_MAX = 200;

async function contar(b: Base, nome: Metrica) { await b.put(`met:${nome}`, ((await b.get<number>(`met:${nome}`)) || 0) + 1); }
async function inscrito(b: Base, id: string, segredo: string): Promise<Inscrito | null> {
  const i = await b.get<Inscrito>(`ins:${id}`);
  return i && igual(i.segredo, segredo) ? i : null;
}
/** Apaga códigos vencidos e limites antigos. */
async function limpar(b: Base, agora: number) {
  for (const prefix of ['pend:', 'envio:', 'dia:']) {
    for (const [k, v] of await b.list<{ ate: number }>({ prefix })) if (v.ate <= agora) await b.delete(k);
  }
}

export async function aplicarBase(b: Base, op: OpBase, now = new Date()): Promise<unknown> {
  const agora = now.getTime();
  switch (op.tipo) {
    case 'int.pedirCodigo': {
      await limpar(b, agora);
      // Sem pedido de cadastro, só quem já está cadastrado recebe código.
      if (!op.cadastro && !(await b.get(`ins:${op.id}`))) return false;
      const meu = (await b.get<{ n: number; ate: number; ultimo: number }>(`envio:${op.id}`)) || { n: 0, ate: agora + 86_400_000, ultimo: 0 };
      const total = (await b.get<{ n: number; ate: number }>('dia:total')) || { n: 0, ate: agora + 86_400_000 };
      if (meu.n >= ENVIOS_POR_PESSOA || agora - meu.ultimo < 60_000 || total.n >= op.limiteDia) return false;
      await b.put(`envio:${op.id}`, { n: meu.n + 1, ate: meu.ate, ultimo: agora });
      await b.put('dia:total', { n: total.n + 1, ate: total.ate });
      await b.put<Pendente>(`pend:${op.id}`, { h: op.codigoHash, tentativas: 0, ate: agora + CODIGO_TTL, cadastro: op.cadastro });
      return true;
    }
    case 'int.confirmar': {
      const p = await b.get<Pendente>(`pend:${op.id}`);
      if (!p || p.ate <= agora || p.tentativas >= TENTATIVAS) return null;
      if (!igual(p.h, await sha256(`${op.codigo}|${op.id}`))) { await b.put(`pend:${op.id}`, { ...p, tentativas: p.tentativas + 1 }); return null; }
      await b.delete(`pend:${op.id}`);
      const antes = await b.get<Inscrito>(`ins:${op.id}`);
      if (!p.cadastro) return antes ? { segredo: antes.segredo, areas: antes.areas, uf: antes.uf } : null;
      const i: Inscrito = { email: op.email, ...p.cadastro, aceite: { em: now.toISOString(), versao: POLITICA_VERSAO }, segredo: antes?.segredo || op.segredo };
      await b.put(`ins:${op.id}`, i);
      if (!antes) await contar(b, 'confirmado');
      return { segredo: i.segredo, areas: i.areas, uf: i.uf };
    }
    case 'int.ler': { const i = await inscrito(b, op.id, op.segredo); return i ? { areas: i.areas, uf: i.uf } : null; }
    case 'int.atualizar': {
      const i = await inscrito(b, op.id, op.segredo); if (!i) return false;
      await b.put(`ins:${op.id}`, { ...i, ...op.cadastro }); return true;
    }
    case 'int.excluir': {
      if (!(await inscrito(b, op.id, op.segredo))) return false;
      for (const k of ['ins:', 'pend:', 'envio:']) await b.delete(k + op.id);
      return true;
    }
    case 'int.metrica': await contar(b, op.nome); return true;
    case 'int.resumo': {
      const metricas: Record<string, number> = {};
      for (const [k, v] of await b.list<number>({ prefix: 'met:' })) metricas[k.slice(4)] = v;
      return { cadastrados: (await b.list({ prefix: 'ins:' })).size, metricas };
    }
    case 'int.inscritos': return [...await b.list<Inscrito>({ prefix: 'ins:' })].map(([k, i]) => ({ ...i, id: k.slice(4) }));
    case 'int.sugerir': {
      const todos = [...(await b.list<Evento>({ prefix: 'ev:' })).values()];
      if (todos.filter(e => e.status === 'sugerido' && !terminou(e, now.toISOString().slice(0, 10))).length >= FILA_MAX) return false;
      await b.put(`ev:${op.evento.id}`, { ...op.evento, status: 'sugerido' }); return true;
    }
    case 'int.eventos': return [...(await b.list<Evento>({ prefix: 'ev:' })).values()];
    case 'int.moderar': {
      const e = await b.get<Evento>(`ev:${op.id}`); if (!e) return false;
      await b.put(`ev:${op.id}`, { ...e, status: op.status }); return true;
    }
  }
}

/** Base em memória, para testes e para o modo simulado. */
export class BaseMemoria implements Base {
  m = new Map<string, string>();
  async get<T>(k: string) { const v = this.m.get(k); return v === undefined ? undefined : JSON.parse(v) as T; }
  async put<T>(k: string, v: T) { this.m.set(k, JSON.stringify(v)); }
  async delete(k: string) { return this.m.delete(k); }
  async list<T>({ prefix }: { prefix: string }) {
    return new Map([...this.m].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, JSON.parse(v) as T]));
  }
}
