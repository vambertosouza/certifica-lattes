import { afterEach, describe, expect, it, vi } from 'vitest';
import { handle, type Env } from '../src/handler';
import { MemoryCounter } from '../src/limits';
import { conferirCodigo, criarSessao, emailDaSessao, gerarCodigo, novaLic, putLic, sha256 } from '../src/licencas';
import { limitedText } from '../src/security';
import { ProviderError, type AIProvider } from '../src/providers/types';

const input = { paginas: [{ n: 1, texto: 'Documento fictício para testar as proteções do serviço.' }] };
const output = { legibilidade: 'boa', confianca_extracao: 'alta', campos: {}, enquadramento: { regra: 'formacao_complementar', confianca: 'alta' } };
const post = (body: unknown = input, token?: string) => new Request('https://app.test/api/ler', {
  method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': '1.2.3.4', ...(token ? { authorization: `Bearer ${token}` } : {}) },
});
const env: Env = { SAL_IP: 'test', MODELO_PADRAO: 'test', MODELO_REPASSE: 'test', LIMITE_GLOBAL_DIARIO: '2' };
const provider = () => ({ nome: 'teste', read: vi.fn(async () => ({ text: JSON.stringify(output), modelo: 'test', tokensEntrada: 1, tokensSaida: 1 })) });
afterEach(() => vi.restoreAllMocks());

describe('segurança das respostas', () => {
  it('suspende APIs durante o corte sem chamar IA, e mantém a saúde disponível', async () => {
    const p = provider(), e = { ...env, MANUTENCAO: '1' };
    for (const path of ['/api/ler', '/api/kiwify/webhook', '/api/admin/creditos', '/api/acesso/entrar', '/api/acesso/saldo']) {
      const r = await handle(new Request(`https://app.test${path}`, { method: path.endsWith('saldo') ? 'GET' : 'POST' }), e, { provider: p });
      expect(r.status).toBe(503);
      expect(r.headers.get('retry-after')).toBe('120');
      expect(await r.json()).toMatchObject({ codigo: 'manutencao' });
    }
    expect(p.read).not.toHaveBeenCalled();
    const r = await handle(new Request('https://app.test/api/saude'), e);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ manutencao: true, leitura: 'desligada' });
  });

  it('protege HTML, recursos, erros, preflight e API sem alterar o corpo', async () => {
    const assets = { fetch: vi.fn(async () => new Response('<h1>App</h1>', { headers: { 'content-type': 'text/html' } })) };
    for (const [path, method] of [['/', 'GET'], ['/ocr/worker.min.js', 'GET'], ['/api/saude', 'GET'], ['/api/inexistente', 'GET'], ['/api/ler', 'OPTIONS']]) {
      const r = await handle(new Request(`https://app.test${path}`, { method }), { ...env, ASSETS: assets as unknown as Fetcher });
      expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(r.headers.get('content-security-policy')).not.toContain("script-src 'self' 'unsafe-inline'");
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
      expect(r.headers.get('x-frame-options')).toBe('DENY');
      if (path === '/') expect(await r.text()).toBe('<h1>App</h1>');
    }
  });

  it.each([
    new ProviderError('falha', 401, 'authentication_error', 'sk-ant-segredo-do-teste'),
    new ProviderError('falha', 400, 'invalid_request_error', 'credit balance too low: documento privado'),
    new Error('conteúdo do documento e credencial privada'),
  ])('oculta diagnósticos públicos e não grava mensagens arbitrárias do provedor', async error => {
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    const p: AIProvider = { nome: 'teste', read: async () => { throw error; } };
    const r = await handle(post(), env, { provider: p, counter: new MemoryCounter() });
    const body = await r.json() as any;
    expect(body).toMatchObject({ ok: false, codigo: 'provedor' });
    expect(body.detalhe).toBeUndefined();
    expect(body.ocorrencia).toMatch(/^[\da-f-]{36}$/);
    const logged = logs.mock.calls.map(c => String(c[0])).join('\n');
    expect(logged).toContain(body.ocorrencia);
    expect(logged).not.toContain(error.message);
    expect(logged).not.toContain('sk-ant-segredo');
    expect(logged).not.toContain('documento privado');
  });
});

describe('Turnstile e rate limiting antes da leitura', () => {
  it.each([
    { success: false },
    { success: true, hostname: 'outro.test', action: 'ler' },
    { success: true, hostname: 'app.test', action: 'login' },
  ])('rejeita token inválido ou de contexto diferente sem chamar IA', async result => {
    const p = provider(), fetchImpl = vi.fn(async () => Response.json(result)) as unknown as typeof fetch;
    const r = await handle(post({ ...input, turnstile: 'token' }), { ...env, TURNSTILE_SECRET: 'secret' }, { provider: p, counter: new MemoryCounter(), fetchImpl });
    expect(r.status).toBe(403); expect(p.read).not.toHaveBeenCalled();
  });

  it('valida token no servidor e informa a proteção na saúde', async () => {
    const p = provider(), e = { ...env, TURNSTILE_SECRET: 'secret', EXIGIR_TURNSTILE: '1' };
    const fetchImpl = vi.fn(async () => Response.json({ success: true, hostname: 'app.test', action: 'ler' })) as unknown as typeof fetch;
    expect((await handle(post({ ...input, turnstile: 'token' }), e, { provider: p, counter: new MemoryCounter(), fetchImpl })).status).toBe(200);
    const health = await (await handle(new Request('https://app.test/api/saude'), e)).json();
    expect(health).toMatchObject({ turnstile: true });
  });

  it('recusa leitura se proteção obrigatória não estiver configurada', async () => {
    const p = provider();
    for (const flag of ['EXIGIR_TURNSTILE', 'EXIGIR_RATE_LIMIT']) {
      const r = await handle(post(), { ...env, [flag]: '1' }, { provider: p, counter: new MemoryCounter() });
      expect(r.status).toBe(503);
    }
    expect(p.read).not.toHaveBeenCalled();
  });

  it('recusa rajadas de leitura e login antes do corpo e do provedor', async () => {
    const p = provider(), limit = vi.fn(async () => ({ success: false }));
    const e = { ...env, LEITURA_RATE_LIMIT: { limit }, ACESSO_RATE_LIMIT: { limit } };
    for (const path of ['/api/ler', '/api/acesso/codigo', '/api/acesso/entrar']) {
      const r = await handle(new Request(`https://app.test${path}`, { method: 'POST', body: 'nem é json' }), e, { provider: p });
      expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('60');
    }
    expect(p.read).not.toHaveBeenCalled();
  });

  it('usa a mesma chave de conta para duas sessões diferentes', async () => {
    const store = new MemoryCounter(), limit = vi.fn(async () => ({ success: false }));
    const a = await criarSessao(store, 'ana@example.invalid'), b = await criarSessao(store, 'ana@example.invalid');
    for (const token of [a, b]) await handle(post(input, token), { ...env, LEITURA_RATE_LIMIT: { limit } }, { licencas: store });
    expect(limit.mock.calls[0]).toEqual(limit.mock.calls[1]);
  });
});

describe('cotas financeiras e códigos', () => {
  it('devolve o crédito se o serviço de cota falhar antes da IA', async () => {
    const store = new MemoryCounter(), counter = new MemoryCounter(), p = provider();
    const lic = novaLic('ana@example.invalid'); lic.creditos = 1; await putLic(store, lic);
    const token = await criarSessao(store, lic.email);
    vi.spyOn(counter, 'get').mockRejectedValue(new Error('armazenamento indisponível'));
    const r = await handle(post(input, token), { ...env, VENDA: '1' }, { licencas: store, counter, provider: p });
    expect(r.status).toBe(503);
    expect(p.read).not.toHaveBeenCalled();
    expect(JSON.parse((await store.get(`lic:${await sha256(lic.email)}`))!).usados).toBe(0);
  });

  it('limita chamadas pagas concorrentes e devolve os débitos negados pelo teto global', async () => {
    const store = new MemoryCounter(), counter = new MemoryCounter(), p = provider();
    const lic = novaLic('ana@example.invalid'); lic.creditos = 20; await putLic(store, lic);
    const token = await criarSessao(store, lic.email);
    const results = await Promise.all(Array.from({ length: 15 }, () => handle(post(input, token), { ...env, VENDA: '1' }, { licencas: store, counter, provider: p })));
    expect(results.filter(r => r.status === 200)).toHaveLength(2);
    expect(results.filter(r => r.status === 429)).toHaveLength(13);
    expect(p.read).toHaveBeenCalledTimes(2);
    const raw = await store.get(`lic:${await sha256(lic.email)}`);
    expect(JSON.parse(raw!).usados).toBe(2);
  });

  it('não prolonga a validade absoluta do código após tentativa errada', async () => {
    vi.useFakeTimers();
    try {
      const s = new MemoryCounter(), email = 'ana@example.invalid', code = await gerarCodigo(s, email);
      const key = `codigo:${await sha256(email)}`, expiry = JSON.parse((await s.get(key))!).ate;
      vi.advanceTimersByTime(4 * 60 * 1000);
      await conferirCodigo(s, email, code === '000000' ? '111111' : '000000');
      expect(JSON.parse((await s.get(key))!).ate).toBe(expiry);
      vi.advanceTimersByTime(61 * 1000);
      expect(await conferirCodigo(s, email, code)).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('invalida sessões legadas anteriores à revisão de segurança', async () => {
    const s = new MemoryCounter(), token = 'antigo';
    await s.put(`sessao2:${await sha256(token)}`, 'ana@example.invalid');
    expect(await emailDaSessao(s, token)).toBeNull();
  });

  it('interrompe corpos grandes mesmo sem Content-Length', async () => {
    const request = new Request('https://app.test', { method: 'POST', body: 'é'.repeat(100) });
    await expect(limitedText(request, 100)).rejects.toThrow('grande');
  });
});
