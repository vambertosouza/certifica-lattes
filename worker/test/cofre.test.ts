import { describe, it, expect } from 'vitest';
import { CofreDO } from '../src/cofre';
import { MemoryCounter } from '../src/limits';
import { novaLic, putLic, gerarCodigo, sha256, emailDaSessao } from '../src/licencas';
import { handle } from '../src/handler';

/** Armazenamento emulado: testa a classe do DO, sem afirmar execução no workerd. */
function storageEmulado(data = new Map<string, unknown>()) {
  const state = { storage: {
    async get(key: string) { await Promise.resolve(); return structuredClone(data.get(key)); },
    async put(key: string, value: unknown) { await Promise.resolve(); data.set(key, structuredClone(value)); },
  } } as unknown as DurableObjectState;
  return { state, data };
}

async function op(cofre: CofreDO, body: unknown) {
  return (await (await cofre.fetch(new Request('https://cofre/op', { method: 'POST', body: JSON.stringify(body) }))).json() as { v: any }).v;
}

describe('migração e persistência do cofre', () => {
  it('importa saldo legado e conserva os débitos após recriar a instância', async () => {
    const legacy = new MemoryCounter(), email = 'teste@example.invalid';
    const lic = novaLic(email); lic.creditos = 5; await putLic(legacy, lic);
    const { state } = storageEmulado();
    const env = { LICENCAS: legacy as unknown as KVNamespace };
    const first = new CofreDO(state, env);
    const results = await Promise.all(Array.from({ length: 25 }, () => op(first, { tipo: 'debitar', email })));
    expect(results.filter(r => r.ok)).toHaveLength(5);
    expect(results.filter(r => r.erro === 'sem_creditos')).toHaveLength(20);
    const next = new CofreDO(state, env);
    expect(await op(next, { tipo: 'debitar', email })).toMatchObject({ ok: false, erro: 'sem_creditos' });
    expect((await op(next, { tipo: 'ler', email })).usados).toBe(5);
  });

  it('não ressuscita código legado depois de consumido e de recriar a instância', async () => {
    const legacy = new MemoryCounter(), email = 'teste@example.invalid';
    const codigo = await gerarCodigo(legacy, email);
    const { state } = storageEmulado(), env = { LICENCAS: legacy as unknown as KVNamespace };
    expect(await op(new CofreDO(state, env), { tipo: 'conferirCodigo', email, codigo })).toBe(true);
    expect(await op(new CofreDO(state, env), { tipo: 'conferirCodigo', email, codigo })).toBe(false);
  });

  it('serializa 15 reservas de teste e mantém o teto depois de recriar a instância', async () => {
    const { state } = storageEmulado(), pessoa = 'hash-ip-de-teste';
    const cofre = new CofreDO(state, {});
    const results = await Promise.all(Array.from({ length: 15 }, () => op(cofre, { tipo: 'testeReservar', pessoa, limite: 3 })));
    expect(results.filter(r => r.ok)).toHaveLength(3);
    expect(await op(new CofreDO(state, {}), { tipo: 'testeReservar', pessoa, limite: 3 })).toMatchObject({ ok: false });
  });
});

describe('autenticação sem regressão', () => {
  it('recusa sessões antigas emitidas antes da exigência de código', async () => {
    const store = new MemoryCounter(), token = 'sessao-antiga';
    await store.put(`sessao:${await sha256(token)}`, 'teste@example.invalid');
    expect(await emailDaSessao(store, token)).toBeNull();
  });

  it('ignora a opção de login sem código quando o provedor não é simulado', async () => {
    const response = await handle(new Request('https://app.test/api/acesso/entrar', {
      method: 'POST', body: JSON.stringify({ email: 'teste@example.invalid' }),
    }), { VENDA: '1', PROVEDOR: 'anthropic', ACESSO_SEM_CODIGO: '1' }, { licencas: new MemoryCounter() });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ codigo: 'login_indisponivel' });
  });
});
