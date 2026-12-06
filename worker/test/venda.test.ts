import { describe, it, expect, vi } from 'vitest';
import { handle, type Env } from '../src/handler';
import { MemoryCounter } from '../src/limits';
import { hmacSha1Hex, getLic, sha256 } from '../src/licencas';
import type { AIProvider } from '../src/providers/types';

const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/';
const boa = { legibilidade: 'boa', confianca_extracao: 'alta', campos: { atividade: { valor: 'Oficina X', status: 'confirmado', trecho: 'oficina X', pagina: 1 } }, enquadramento: { regra: 'formacao_complementar', confianca: 'alta' } };
const pedido = { imagens: [JPEG], paginas: [{ n: 1, texto: 'Certificamos que Fulana participou da oficina X com 3 horas.' }], totalPaginas: 1 };

const provedor = (falha = false): AIProvider => ({
  nome: 'teste',
  async read(_i, modelo) { if (falha) throw new Error('caiu'); return { text: JSON.stringify(boa), modelo, tokensEntrada: 1, tokensSaida: 1 }; },
});

const TOKEN = 'tok-kiwify';
const env: Env = {
  MODELO_PADRAO: 'haiku', MODELO_REPASSE: 'haiku', SAL_IP: 's', LIMITE_GLOBAL_DIARIO: '100',
  VENDA: '1', KIWIFY_TOKEN: TOKEN, CREDITOS_PADRAO: '2', KIWIFY_PRODUTOS: '{"prod-50": 50}', LEITURAS_TESTE: '1',
  LINK_COMPRA: 'https://pay.kiwify.com.br/abc', ADMIN_TOKEN: 'adm', PROVEDOR: 'simulado', ACESSO_SEM_CODIGO: '1',
};

function ctx(extra: Partial<Parameters<typeof handle>[2]> = {}) {
  return { provider: provedor(), counter: new MemoryCounter(), licencas: new MemoryCounter(), ...extra };
}

async function webhook(body: unknown, d: ReturnType<typeof ctx>, assinatura?: string) {
  const raw = JSON.stringify(body);
  const sig = assinatura ?? await hmacSha1Hex(TOKEN, raw);
  return handle(new Request(`https://app.test/api/kiwify/webhook?signature=${sig}`, { method: 'POST', body: raw }), env, d);
}
const compra = (order_id: string, email = 'Ana@Exemplo.com', order_status = 'paid', product_id = 'outro') =>
  ({ order_id, order_status, webhook_event_type: order_status === 'paid' ? 'order_approved' : 'order_refunded', Customer: { email }, Product: { product_id } });

const post = (path: string, body: unknown, token?: string, ip = '1.1.1.1') => new Request(`https://app.test${path}`, {
  method: 'POST', body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) },
});
const ler = (d: ReturnType<typeof ctx>, token?: string, ip?: string) => handle(post('/api/ler', pedido, token, ip), env, d);
async function entrar(d: ReturnType<typeof ctx>, email = 'ana@exemplo.com') {
  return (await (await handle(post('/api/acesso/entrar', { email }), env, d)).json()) as any;
}

describe('webhook da Kiwify', () => {
  it('recusa assinatura inválida e não credita', async () => {
    const d = ctx();
    const r = await webhook(compra('p1'), d, 'a'.repeat(40));
    expect(r.status).toBe(401);
    expect(await getLic(d.licencas, 'ana@exemplo.com')).toBeNull();
  });

  it('credita a compra aprovada uma única vez, mesmo se a Kiwify reenviar', async () => {
    const d = ctx();
    expect(((await (await webhook(compra('p1'), d)).json()) as any).acao).toBe('creditado');
    expect(((await (await webhook(compra('p1'), d)).json()) as any).acao).toBe('repetido');
    expect((await getLic(d.licencas, 'ana@exemplo.com'))!.creditos).toBe(2);
  });

  it('usa o mapa de créditos por produto', async () => {
    const d = ctx();
    await webhook(compra('p1', 'ana@exemplo.com', 'paid', 'prod-50'), d);
    expect((await getLic(d.licencas, 'ana@exemplo.com'))!.creditos).toBe(50);
  });

  it('estorna no reembolso e bloqueia no chargeback', async () => {
    const d = ctx();
    await webhook(compra('p1'), d); await webhook(compra('p2'), d);
    await webhook(compra('p1', 'ana@exemplo.com', 'refunded'), d);
    let lic = (await getLic(d.licencas, 'ana@exemplo.com'))!;
    expect(lic.creditos).toBe(2); expect(lic.status).toBe('ativa');
    await webhook({ ...compra('p2', 'ana@exemplo.com', 'chargedback'), webhook_event_type: 'chargeback' }, d);
    lic = (await getLic(d.licencas, 'ana@exemplo.com'))!;
    expect(lic.creditos).toBe(0); expect(lic.status).toBe('bloqueada');
  });

  it('ignora eventos que não mudam o saldo', async () => {
    const d = ctx();
    const j: any = await (await webhook({ ...compra('p1'), order_status: 'waiting_payment', webhook_event_type: 'billet_created' }, d)).json();
    expect(j.acao).toBe('ignorado');
  });
});

describe('leitura com a venda ligada', () => {
  it('libera as leituras de teste e depois pede compra', async () => {
    const d = ctx();
    const r1 = await ler(d);
    expect(r1.status).toBe(200); expect(((await r1.json()) as any)).toMatchObject({ plano: 'teste', restantes: 0 });
    const r2 = await ler(d);
    expect(r2.status).toBe(402); expect(((await r2.json()) as any).codigo).toBe('teste_esgotado');
  });

  it('não gasta leitura de teste quando a IA falha', async () => {
    const d = ctx({ provider: provedor(true) });
    expect((await ler(d)).status).toBe(502);
    const j: any = await (await handle(new Request('https://app.test/api/saude', { headers: { 'cf-connecting-ip': '1.1.1.1' } }), env, d)).json();
    expect(j).toMatchObject({ venda: true, testeRestantes: 1, linkCompra: 'https://pay.kiwify.com.br/abc', ativacao: 'email' });
  });

  it('consome créditos da conta e para quando acabam', async () => {
    const d = ctx();
    await webhook(compra('p1'), d);
    const s = await entrar(d, 'ANA@exemplo.com ');
    expect(s.ok).toBe(true); expect(s.restantes).toBe(2);
    expect(((await (await ler(d, s.token)).json()) as any)).toMatchObject({ plano: 'pago', restantes: 1 });
    expect(((await (await ler(d, s.token)).json()) as any).restantes).toBe(0);
    const r = await ler(d, s.token);
    expect(r.status).toBe(402); expect(((await r.json()) as any).codigo).toBe('sem_creditos');
  });

  it('devolve o crédito quando a leitura falha', async () => {
    const d = ctx();
    await webhook(compra('p1'), d);
    const s = await entrar(d);
    expect((await ler({ ...d, provider: provedor(true) }, s.token)).status).toBe(502);
    expect((await getLic(d.licencas, 'ana@exemplo.com'))!.usados).toBe(0);
  });

  it('recusa sessão inexistente e conta bloqueada', async () => {
    const d = ctx();
    expect(((await (await ler(d, 'token-falso')).json()) as any).codigo).toBe('sessao');
    await webhook(compra('p1'), d);
    const s = await entrar(d);
    await webhook({ ...compra('p1', 'ana@exemplo.com', 'chargedback'), webhook_event_type: 'chargeback' }, d);
    expect(((await (await ler(d, s.token)).json()) as any).codigo).toBe('licenca_bloqueada');
  });
});

describe('acesso', () => {
  it('não entra sem compra', async () => {
    const d = ctx();
    expect((await entrar(d, 'ninguem@exemplo.com')).codigo).toBe('acesso_negado');
  });

  it('com e-mail configurado, exige o código enviado e mostra o saldo', async () => {
    let enviado = '';
    const fetchImpl = vi.fn(async (_u: string, init: RequestInit) => { enviado = String(init.body); return new Response('{}'); }) as unknown as typeof fetch;
    const e2 = { ...env, ACESSO_SEM_CODIGO: '', RESEND_API_KEY: 'k', EMAIL_REMETENTE: 'Certifica Lattes <oi@exemplo.com>' };
    const d = ctx({ fetchImpl });
    await webhook(compra('p1'), d);
    const r = await handle(post('/api/acesso/codigo', { email: 'ana@exemplo.com' }), e2, d);
    expect(r.status).toBe(200);
    const codigo = JSON.parse(enviado).text.match(/\d{6}/)[0];
    expect(((await (await handle(post('/api/acesso/entrar', { email: 'ana@exemplo.com', codigo: '000000' === codigo ? '111111' : '000000' }), e2, d)).json()) as any).codigo).toBe('acesso_negado');
    const ok: any = await (await handle(post('/api/acesso/entrar', { email: 'ana@exemplo.com', codigo }), e2, d)).json();
    expect(ok.ok).toBe(true);
    const saldo: any = await (await handle(new Request('https://app.test/api/acesso/saldo', { headers: { authorization: `Bearer ${ok.token}` } }), e2, d)).json();
    expect(saldo).toMatchObject({ ok: true, email: 'ana@exemplo.com', restantes: 2 });
    // o código vale uma vez só
    expect(((await (await handle(post('/api/acesso/entrar', { email: 'ana@exemplo.com', codigo }), e2, d)).json()) as any).codigo).toBe('acesso_negado');
  });

  it('não revela se o e-mail comprou', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}')) as unknown as typeof fetch;
    const e2 = { ...env, ACESSO_SEM_CODIGO: '', RESEND_API_KEY: 'k', EMAIL_REMETENTE: 'x@exemplo.com' };
    const r: any = await (await handle(post('/api/acesso/codigo', { email: 'ninguem@exemplo.com' }), e2, ctx({ fetchImpl }))).json();
    expect(r.ok).toBe(true); expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('o administrador pode dar créditos manualmente', async () => {
    const d = ctx();
    const negado = await handle(post('/api/admin/creditos', { email: 'bia@exemplo.com', creditos: 5 }, 'errado'), env, d);
    expect(negado.status).toBe(401);
    const j: any = await (await handle(post('/api/admin/creditos', { email: 'bia@exemplo.com', creditos: 5 }, 'adm'), env, d)).json();
    expect(j).toMatchObject({ ok: true, restantes: 5 });
    expect((await entrar(d, 'bia@exemplo.com')).ok).toBe(true);
  });
});

describe('configuração', () => {
  it('sem o KV LICENCAS em produção, recusa o webhook e a leitura em vez de perder créditos', async () => {
    const d = { provider: provedor(), counter: new MemoryCounter() };
    const raw = JSON.stringify(compra('p1'));
    const r = await handle(new Request(`https://app.test/api/kiwify/webhook?signature=${await hmacSha1Hex(TOKEN, raw)}`, { method: 'POST', body: raw }), { ...env, PROVEDOR: 'anthropic' }, d);
    expect(r.status).toBe(503);
    expect((await handle(post('/api/ler', pedido), { ...env, PROVEDOR: 'anthropic' }, d)).status).toBe(503);
  });
});

describe('concorrência e segurança', () => {
  const codigos = async (rs: Promise<Response>[]) => (await Promise.all(rs)).map(r => r.status);

  it('pedidos simultâneos não gastam mais que o saldo', async () => {
    const d = ctx();
    await webhook(compra('p1'), d);
    const s = await entrar(d);
    const st = await codigos(Array.from({ length: 10 }, () => ler(d, s.token)));
    expect(st.filter(x => x === 200)).toHaveLength(2);
    expect((await getLic(d.licencas, 'ana@exemplo.com'))!.usados).toBe(2);
  });

  it('pedidos simultâneos não passam do teste grátis', async () => {
    const d = ctx();
    const st = await codigos(Array.from({ length: 10 }, () => ler(d)));
    expect(st.filter(x => x === 200)).toHaveLength(1);
  });

  it('sem envio de e-mail configurado, não deixa entrar só com o e-mail', async () => {
    const d = ctx();
    await webhook(compra('p1'), d);
    const r = await handle(post('/api/acesso/entrar', { email: 'ana@exemplo.com' }), { ...env, ACESSO_SEM_CODIGO: '' }, d);
    expect(r.status).toBe(503);
    expect(((await r.json()) as any).token).toBeUndefined();
  });

  it('limita a 5 códigos por e-mail em 24 h', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}')) as unknown as typeof fetch;
    const e2 = { ...env, ACESSO_SEM_CODIGO: '', RESEND_API_KEY: 'k', EMAIL_REMETENTE: 'x@exemplo.com' };
    const d = ctx({ fetchImpl });
    await webhook(compra('p1'), d);
    for (let i = 0; i < 8; i++) {
      await handle(post('/api/acesso/codigo', { email: 'ana@exemplo.com' }), e2, d);
      // libera a trava de 60 s entre envios
      await d.licencas.put(`envio:${await sha256('ana@exemplo.com')}`, '');
    }
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });

  it('reembolso que chega antes da compra impede o crédito', async () => {
    const d = ctx();
    await webhook(compra('p1', 'ana@exemplo.com', 'refunded'), d);
    await webhook(compra('p1'), d);
    expect((await getLic(d.licencas, 'ana@exemplo.com'))!.creditos).toBe(0);
  });
});
