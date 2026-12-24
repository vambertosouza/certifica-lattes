import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/io/api', () => ({
  ApiError: class extends Error { constructor(readonly codigo: string, msg: string) { super(msg); } },
}));

let opcoes: any, removidos: string[];
const caixa = { style: { cssText: '' }, remove: vi.fn() };

beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); vi.stubEnv('VITE_TURNSTILE_SITEKEY', 'chave-publica');
  opcoes = undefined; removidos = []; caixa.remove.mockClear();
  vi.stubGlobal('window', { turnstile: { render: (_: unknown, o: any) => { opcoes = o; return 'w1'; }, remove: (id: string) => removidos.push(id) } });
  vi.stubGlobal('document', {
    createElement: (tag: string) => tag === 'script' ? {} : caixa,
    head: { appendChild: (s: any) => queueMicrotask(() => s.onload()) },
    body: { appendChild: () => {} },
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function iniciar(signal?: AbortSignal, acao?: string) {
  const { getTurnstileToken } = await import('../src/io/turnstile');
  const p = getTurnstileToken(acao, signal); p.catch(() => {});
  await vi.waitFor(() => expect(opcoes).toBeDefined());
  return { p }; // em objeto: devolver a promessa direto faria o await esperar por ela
}

describe('verificação do Turnstile', () => {
  it('aguarda a nova tentativa depois de um erro passageiro', async () => {
    const { p } = await iniciar();
    expect(opcoes['error-callback']('300030')).toBe(false);
    expect(removidos).toEqual([]);
    opcoes.callback('token-ok');
    await expect(p).resolves.toBe('token-ok');
    expect(removidos).toEqual(['w1']); expect(caixa.remove).toHaveBeenCalledOnce();
  });
  it('desiste no terceiro erro e informa o código', async () => {
    const { p } = await iniciar();
    for (let i = 0; i < 3; i++) opcoes['error-callback']('600010');
    await expect(p).rejects.toThrow(/código 600010.*janela anônima/);
    expect(removidos).toEqual(['w1']);
  });
  it('não insiste em erro de domínio', async () => {
    const { p } = await iniciar(); opcoes['error-callback']('110200');
    await expect(p).rejects.toThrow(/código 110200.*configuração do site/);
  });
  it('no cadastro de eventos, envia a ação certa e não fala em preencher o certificado', async () => {
    const { p } = await iniciar(undefined, 'interesse');
    expect(opcoes.action).toBe('interesse');
    for (let i = 0; i < 3; i++) opcoes['error-callback']('300030');
    await expect(p).rejects.toThrow(/^A verificação de segurança falhou \(código 300030\)\. (?!.*manualmente)/);
  });
  it('na leitura, usa a ação que o serviço confere', async () => {
    const { p } = await iniciar(); expect(opcoes.action).toBe('ler');
    opcoes.callback('ok'); await expect(p).resolves.toBe('ok');
  });
  it('não espera para sempre', async () => {
    const { p } = await iniciar(); await vi.advanceTimersByTimeAsync(120_000);
    await expect(p).rejects.toThrow(/tempo esgotado/);
  });
  it('para quando a pessoa interrompe a leitura', async () => {
    const ctl = new AbortController(); const { p } = await iniciar(ctl.signal); ctl.abort();
    await expect(p).rejects.toMatchObject({ codigo: 'cancelado' });
    expect(removidos).toEqual(['w1']);
  });
});
