import { describe, it, expect, vi } from 'vitest';
import { handle, type Env } from '../src/handler';
import { MemoryCounter } from '../src/limits';
import { AnthropicProvider } from '../src/providers/anthropic';
import type { AIProvider, ReadInput } from '../src/providers/types';
import { ProviderError } from '../src/providers/types';

const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/';
const boa = { legibilidade: 'boa', confianca_extracao: 'alta', campos: { atividade: { valor: 'Oficina X', status: 'confirmado', trecho: 'oficina X', pagina: 1 } }, enquadramento: { regra: 'formacao_complementar', confianca: 'alta' } };
const fraca = { ...boa, confianca_extracao: 'baixa' };

function fake(respostas: Record<string, unknown>): AIProvider & { chamadas: { modelo: string; input: ReadInput }[] } {
  const chamadas: { modelo: string; input: ReadInput }[] = [];
  return {
    nome: 'teste', chamadas,
    async read(input, modelo) {
      chamadas.push({ modelo, input });
      const r = respostas[modelo];
      if (r instanceof Error) throw r;
      return { text: typeof r === 'string' ? r : JSON.stringify(r), modelo, tokensEntrada: 1000, tokensSaida: 200 };
    },
  };
}

const env: Env = { MODELO_PADRAO: 'haiku', MODELO_REPASSE: 'sonnet', LIMITE_DIARIO: '3', LIMITE_GLOBAL_DIARIO: '100', SAL_IP: 's' };
const post = (body: unknown, ip = '1.2.3.4') => new Request('https://app.test/api/ler', {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
});
const pedido = { imagens: [JPEG], paginas: [{ n: 1, texto: 'Certificamos que Fulana participou da oficina X com 3 horas.' }], totalPaginas: 1 };

describe('POST /api/ler', () => {
  it('lê com o modelo padrão quando a confiança é boa', async () => {
    const p = fake({ haiku: boa });
    const r = await handle(post(pedido), env, { provider: p, counter: new MemoryCounter() });
    const j: any = await r.json();
    expect(r.status).toBe(200);
    expect(j.modelo).toBe('haiku'); expect(j.repassado).toBe(false);
    expect(j.versaoRegras).toBe('2.0.0'); expect(j.restantesHoje).toBe(2);
    expect(p.chamadas).toHaveLength(1);
    expect(p.chamadas[0].input.images[0].mediaType).toBe('image/jpeg');
    expect(p.chamadas[0].input.system).toContain('SEÇÕES DISPONÍVEIS');
    expect(p.chamadas[0].input.text).toContain('Fulana participou');
  });

  it('repassa ao modelo maior quando a confiança vem baixa', async () => {
    const p = fake({ haiku: fraca, sonnet: boa });
    const j: any = await (await handle(post(pedido), env, { provider: p, counter: new MemoryCounter() })).json();
    expect(j.modelo).toBe('sonnet'); expect(j.repassado).toBe(true);
    expect(p.chamadas.map(c => c.modelo)).toEqual(['haiku', 'sonnet']);
  });

  it('repassa quando o modelo padrão devolve JSON inválido', async () => {
    const p = fake({ haiku: 'desculpe, não consegui', sonnet: boa });
    const j: any = await (await handle(post(pedido), env, { provider: p, counter: new MemoryCounter() })).json();
    expect(j.ok).toBe(true); expect(j.modelo).toBe('sonnet');
  });

  it('fica com a primeira leitura se o repasse falhar', async () => {
    const p = fake({ haiku: fraca, sonnet: new Error('caiu') });
    const j: any = await (await handle(post(pedido), env, { provider: p, counter: new MemoryCounter() })).json();
    expect(j.ok).toBe(true); expect(j.modelo).toBe('haiku'); expect(j.repassado).toBe(false);
  });

  it('erro 502 quando nenhum modelo devolve JSON válido', async () => {
    const r = await handle(post(pedido), env, { provider: fake({ haiku: 'x', sonnet: 'y' }), counter: new MemoryCounter() });
    expect(r.status).toBe(502); expect(((await r.json()) as any).codigo).toBe('resposta_invalida');
  });

  it('limita leituras por pessoa por dia, sem afetar outra pessoa', async () => {
    const counter = new MemoryCounter(), p = fake({ haiku: boa });
    for (let i = 0; i < 3; i++) expect((await handle(post(pedido), env, { provider: p, counter })).status).toBe(200);
    const r = await handle(post(pedido), env, { provider: p, counter });
    expect(r.status).toBe(429); expect(((await r.json()) as any).codigo).toBe('limite_pessoa');
    expect((await handle(post(pedido, '5.6.7.8'), env, { provider: p, counter })).status).toBe(200);
  });

  it('respeita o limite global do dia', async () => {
    const counter = new MemoryCounter(), p = fake({ haiku: boa });
    const e2 = { ...env, LIMITE_GLOBAL_DIARIO: '1' };
    expect((await handle(post(pedido, 'a'), e2, { provider: p, counter })).status).toBe(200);
    expect(((await (await handle(post(pedido, 'b'), e2, { provider: p, counter })).json()) as any).codigo).toBe('limite_global');
  });

  it('não grava o IP no contador', async () => {
    const counter = new MemoryCounter();
    await handle(post(pedido, '9.9.9.9'), env, { provider: fake({ haiku: boa }), counter });
    expect(JSON.stringify([...(counter as any).m.keys()])).not.toContain('9.9.9.9');
  });

  it('recusa pedidos inválidos', async () => {
    const d = { provider: fake({ haiku: boa }), counter: new MemoryCounter() };
    expect((await handle(post('{não é json'), env, d)).status).toBe(400);
    expect((await handle(post({ imagens: ['nao-e-imagem!'] }), env, d)).status).toBe(400);
    expect((await handle(post({ imagens: [], paginas: [] }), env, d)).status).toBe(400);
    expect((await handle(post({ imagens: Array(6).fill(JPEG) }), env, d)).status).toBe(413);
    expect((await handle(post({ imagens: ['/9j/' + 'A'.repeat(3 * 1024 * 1024)] }), env, d)).status).toBe(413);
  });

  it('exige Turnstile quando configurado', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: false }))) as unknown as typeof fetch;
    const r = await handle(post(pedido), { ...env, TURNSTILE_SECRET: 'x' }, { provider: fake({ haiku: boa }), counter: new MemoryCounter(), fetchImpl });
    expect(r.status).toBe(403);
  });

  it('avisa quando a leitura não está configurada', async () => {
    const r = await handle(post(pedido), { ...env }, { counter: new MemoryCounter() });
    expect(r.status).toBe(503);
  });

  it('não registra dados pessoais no log', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    await handle(post(pedido, '7.7.7.7'), env, { provider: fake({ haiku: boa }), counter: new MemoryCounter() });
    const logs = spy.mock.calls.map(c => String(c[0])).join('\n');
    spy.mockRestore();
    expect(logs).toContain('"evento":"leitura"');
    expect(logs).not.toContain('Fulana'); expect(logs).not.toContain('7.7.7.7'); expect(logs).not.toContain('Oficina X');
  });
});

describe('GET /api/saude', () => {
  it('informa versão e estado da leitura', async () => {
    const j: any = await (await handle(new Request('https://app.test/api/saude'), { ...env, PROVEDOR: 'simulado' })).json();
    expect(j).toMatchObject({ ok: true, versaoRegras: '2.0.0', leitura: 'simulada', limiteDiario: 3 });
  });
});

describe('adaptador Anthropic', () => {
  it('monta o pedido com cache nas instruções e lê os tokens', async () => {
    let enviado: any;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      enviado = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ model: 'claude-haiku-5-5', content: [{ type: 'text', text: '{"campos":{}}' }], usage: { input_tokens: 100, cache_read_input_tokens: 3000, output_tokens: 50 } }));
    }) as unknown as typeof fetch;
    const r = await new AnthropicProvider('k', fetchImpl).read({ system: 'S', text: 'T', images: [{ mediaType: 'image/jpeg', data: JPEG }] }, 'claude-haiku-5-5');
    expect(enviado.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(enviado.messages[0].content[0].type).toBe('image');
    expect(enviado).not.toHaveProperty('temperature'); expect(enviado).not.toHaveProperty('top_p'); expect(enviado).not.toHaveProperty('top_k');
    expect(r).toMatchObject({ text: '{"campos":{}}', tokensEntrada: 3100, tokensSaida: 50 });
  });
});

describe('erros do provedor', () => {

  const falha = (err: Error) => fake({ haiku: err, sonnet: err });
  const caso = async (err: Error) => {
    const r = await handle(post(pedido), env, { provider: falha(err), counter: new MemoryCounter() });
    return r.json() as Promise<any>;
  };
  it('chave recusada', async () => {
    const j = await caso(new ProviderError('x', 401, 'authentication_error', 'invalid x-api-key'));
    expect(j.codigo).toBe('chave_invalida'); expect(j.detalhe).toBe('Anthropic 401 authentication_error');
  });
  it('sem crédito', async () => expect((await caso(new ProviderError('x', 400, 'invalid_request_error', 'Your credit balance is too low'))).codigo).toBe('sem_credito'));
  it('sobrecarga', async () => expect((await caso(new ProviderError('x', 529, 'overloaded_error'))).codigo).toBe('provedor_ocupado'));
  it('modelo padrão indisponível cai no repasse', async () => {
    const p = fake({ haiku: new ProviderError('x', 404, 'not_found_error'), sonnet: boa });
    const j: any = await (await handle(post(pedido), env, { provider: p, counter: new MemoryCounter() })).json();
    expect(j.ok).toBe(true); expect(j.modelo).toBe('sonnet');
  });
});

describe('chave com espaços', () => {
  it('é limpa antes de ir no cabeçalho', async () => {
    let key = '';
    const fetchImpl = (async (_u: string, init: RequestInit) => { key = (init.headers as any)['x-api-key']; return new Response(JSON.stringify({ content: [{ type: 'text', text: '{}' }] })); }) as unknown as typeof fetch;
    await new AnthropicProvider(' sk-ant-abc\n', fetchImpl).read({ system: 's', text: 't', images: [] }, 'm');
    expect(key).toBe('sk-ant-abc');
  });
});

describe('fetch padrão do adaptador', () => {
  it('não é chamado como método do objeto (evita "Illegal invocation" no Cloudflare)', async () => {
    const original = globalThis.fetch;
    let thisArg: unknown = 'não chamado';
    globalThis.fetch = function (this: unknown) { thisArg = this; return Promise.resolve(new Response(JSON.stringify({ content: [{ type: 'text', text: '{}' }] }))); } as typeof fetch;
    try {
      const p = new AnthropicProvider('k');
      await p.read({ system: 's', text: 't', images: [] }, 'm');
      expect(thisArg).not.toBe(p);
    } finally { globalThis.fetch = original; }
  });
});
