/**
 * Limite de uso (RNF08). Conta leituras por pessoa por dia e no total do dia.
 * A pessoa é identificada por um hash do endereço IP com sal secreto: o IP não é gravado.
 */
export interface Counter { get(key: string): Promise<string | null>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> }

/** Contador em memória, para desenvolvimento quando não há KV configurado. */
export class MemoryCounter implements Counter {
  private m = new Map<string, string>();
  async get(k: string) { return this.m.get(k) ?? null; }
  async put(k: string, v: string) { this.m.set(k, v); }
}

export async function personKey(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}|${ip}`);
  const h = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

export interface LimitResult { ok: boolean; motivo?: 'pessoa' | 'global'; restantes: number }

/**
 * Reserva uma leitura. Conta a tentativa (não só o sucesso) para que falhas
 * repetidas não virem uma forma de gastar a cota da API.
 * Observação: o KV do Cloudflare é eventualmente consistente; em rajadas o limite
 * pode passar por poucas unidades. O teto mensal na conta da API é a proteção final.
 */
export async function reserve(c: Counter, pessoa: string, limitePessoa: number, limiteGlobal: number, now = new Date()): Promise<LimitResult> {
  const dia = today(now), kp = `uso:${dia}:${pessoa}`, kg = `uso:${dia}:global`;
  const [up, ug] = await Promise.all([c.get(kp), c.get(kg)]);
  const np = Number(up || 0), ng = Number(ug || 0);
  if (ng >= limiteGlobal) return { ok: false, motivo: 'global', restantes: Math.max(0, limitePessoa - np) };
  if (np >= limitePessoa) return { ok: false, motivo: 'pessoa', restantes: 0 };
  const ttl = 60 * 60 * 48;
  await Promise.all([c.put(kp, String(np + 1), { expirationTtl: ttl }), c.put(kg, String(ng + 1), { expirationTtl: ttl })]);
  return { ok: true, restantes: limitePessoa - np - 1 };
}
