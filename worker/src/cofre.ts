/**
 * Cofre: toda leitura e escrita de licença, código de acesso e teste grátis passa por aqui,
 * uma de cada vez por chave. O KV sozinho não é atômico: pedidos simultâneos gastavam o mesmo crédito.
 *
 * Em produção cada chave (um comprador ou um visitante) é um Durable Object. O que já existia no KV
 * LICENCAS é lido de lá até a primeira escrita; depois vale o que está no Durable Object.
 */
import { reserve, type LimitResult } from './limits';
import {
  type Store, type Licenca, type ResultadoWebhook, aplicarEventoKiwify, conferirCodigo, gerarCodigo, getLic,
  novaLic, podeEnviar, putLic, saldo, testeAjustar, testeUsados,
} from './licencas';
import { aplicarBase, type Base, type OpBase } from './base';

export type Op =
  | { tipo: 'reservarLimite'; pessoa: string; limitePessoa: number; limiteGlobal: number }
  | { tipo: 'ler'; email: string }
  | { tipo: 'debitar'; email: string }
  | { tipo: 'devolver'; email: string }
  | { tipo: 'kiwify'; evento: unknown; mapa?: string; padrao: number }
  | { tipo: 'creditar'; email: string; creditos: number; motivo: string; desbloquear: boolean }
  | { tipo: 'novoCodigo'; email: string }
  | { tipo: 'conferirCodigo'; email: string; codigo: string }
  | { tipo: 'testeUsados'; pessoa: string }
  | { tipo: 'testeReservar'; pessoa: string; limite: number }
  | { tipo: 'testeDevolver'; pessoa: string };

export type Debito = { ok: true; restantes: number } | { ok: false; erro: 'sessao' | 'licenca_bloqueada' | 'sem_creditos' };

export interface Resultados {
  reservarLimite: LimitResult;
  ler: Licenca | null;
  debitar: Debito;
  devolver: null;
  kiwify: ResultadoWebhook;
  creditar: Licenca;
  novoCodigo: string | null;
  conferirCodigo: boolean;
  testeUsados: number;
  testeReservar: { ok: boolean; restantes: number };
  testeDevolver: null;
}

export type Cofre = <T extends Op>(chave: string, op: T) => Promise<Resultados[T['tipo']]>;

/** Envios de código por e-mail a cada 24 h. Sem teto, cada código novo daria mais 5 tentativas. */
const ENVIOS_DIA = 5;

export async function aplicarOp(s: Store, op: Op, now = new Date()): Promise<unknown> {
  switch (op.tipo) {
    case 'reservarLimite': {
      if (![op.limitePessoa, op.limiteGlobal].every(n => Number.isSafeInteger(n) && n >= 0))
        return { ok: false, motivo: 'global', restantes: 0 } satisfies LimitResult;
      return reserve(s, op.pessoa, op.limitePessoa, op.limiteGlobal, now);
    }
    case 'ler': return getLic(s, op.email);
    case 'debitar': {
      const l = await getLic(s, op.email);
      if (!l) return { ok: false, erro: 'sessao' };
      if (l.status !== 'ativa') return { ok: false, erro: 'licenca_bloqueada' };
      if (saldo(l) <= 0) return { ok: false, erro: 'sem_creditos' };
      l.usados++; await putLic(s, l, now);
      return { ok: true, restantes: saldo(l) };
    }
    case 'devolver': {
      const l = await getLic(s, op.email);
      if (l && l.usados > 0) { l.usados--; await putLic(s, l, now); }
      return null;
    }
    case 'kiwify': return aplicarEventoKiwify(s, op.evento, { mapa: op.mapa, padrao: op.padrao, now });
    case 'creditar': {
      const l = (await getLic(s, op.email)) || novaLic(op.email, now);
      l.creditos = Math.max(l.usados, l.creditos + op.creditos);
      l.pedidos[`manual-${now.getTime()}`] = { creditos: op.creditos, status: 'pago', em: now.toISOString(), produto: op.motivo };
      if (op.desbloquear) l.status = 'ativa';
      await putLic(s, l, now);
      return l;
    }
    case 'novoCodigo': {
      const l = await getLic(s, op.email);
      if (!l || l.status !== 'ativa') return null;
      const k = `envios:${op.email}`;
      const reg = JSON.parse((await s.get(k)) || 'null') as { n: number; ate: number } | null;
      const atual = reg && reg.ate > now.getTime() ? reg : { n: 0, ate: now.getTime() + 86_400_000 };
      if (atual.n >= ENVIOS_DIA || !(await podeEnviar(s, op.email))) return null;
      await s.put(k, JSON.stringify({ n: atual.n + 1, ate: atual.ate }), { expirationTtl: 86_400 });
      return gerarCodigo(s, op.email);
    }
    case 'conferirCodigo': return conferirCodigo(s, op.email, op.codigo);
    case 'testeUsados': return testeUsados(s, op.pessoa);
    case 'testeReservar': {
      const usados = await testeUsados(s, op.pessoa);
      if (usados >= op.limite) return { ok: false, restantes: 0 };
      await testeAjustar(s, op.pessoa, 1);
      return { ok: true, restantes: op.limite - usados - 1 };
    }
    case 'testeDevolver': await testeAjustar(s, op.pessoa, -1); return null;
  }
}

/** Fila: cada tarefa só começa quando a anterior termina. */
export function fila() {
  let ultima: Promise<unknown> = Promise.resolve();
  return <T>(f: () => Promise<T>): Promise<T> => {
    const r = ultima.then(f, f);
    ultima = r.catch(() => {});
    return r;
  };
}

/** Cofre em memória do processo, para testes e para o modo simulado. */
const filas = new WeakMap<Store, Map<string, ReturnType<typeof fila>>>();
export function cofreLocal(s: Store, now?: Date): Cofre {
  const m = filas.get(s) || new Map<string, ReturnType<typeof fila>>(); filas.set(s, m);
  return ((chave: string, op: Op) => {
    const f = m.get(chave) || fila(); m.set(chave, f);
    return f(() => aplicarOp(s, op, now));
  }) as Cofre;
}

export function cofreRemoto(ns: DurableObjectNamespace): Cofre {
  return (async (chave: string, op: Op) => {
    const r = await ns.get(ns.idFromName(chave)).fetch('https://cofre/op', { method: 'POST', body: JSON.stringify(op) });
    if (!r.ok) throw new Error(`cofre ${r.status}`);
    return ((await r.json()) as { v: unknown }).v;
  }) as Cofre;
}

type Registro = { v: string | null; ate?: number };

export class CofreDO {
  private naFila = fila();
  private store: Store;
  private base: Base;
  constructor(state: DurableObjectState, env: { LICENCAS?: KVNamespace }) {
    // Cadastro de interesse e eventos: só o armazenamento desta instância, sem o KV das licenças.
    this.base = state.storage as unknown as Base;
    this.store = {
      get: async k => {
        const r = await state.storage.get<Registro>(k);
        if (r) return r.ate && r.ate <= Date.now() ? null : r.v;
        return (await env.LICENCAS?.get(k)) ?? null;
      },
      put: async (k, v, o) => { await state.storage.put<Registro>(k, { v, ...(o?.expirationTtl ? { ate: Date.now() + o.expirationTtl * 1000 } : {}) }); },
      // marca como apagado, para o valor antigo do KV não voltar
      delete: async k => { await state.storage.put<Registro>(k, { v: null }); },
    };
  }
  async fetch(req: Request): Promise<Response> {
    const op = await req.json() as Op | OpBase;
    const v = await this.naFila<unknown>(() => op.tipo.startsWith('int.') ? aplicarBase(this.base, op as OpBase) : aplicarOp(this.store, op as Op));
    return Response.json({ v });
  }
}
