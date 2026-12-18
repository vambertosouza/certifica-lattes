import { describe, it, expect } from 'vitest';
import { handle, type Env } from '../src/handler';
import { BaseMemoria } from '../src/base';
import { MemoryCounter } from '../src/limits';
import { novaSugestao, publicos, sugerirArea } from '@cl/shared';

const ligado: Env = { PROVEDOR: 'simulado', VENDA: '1', INTERESSE: '1', AGENDA: '1', INFORMATIVO: '0', RESEND_API_KEY: 'k', EMAIL_REMETENTE: 'a@b.co', ADMIN_TOKEN: 'adm' };
const desligado: Env = { ...ligado, INTERESSE: '0', AGENDA: '0' };

function ctx() {
  const emails: any[] = [];
  const deps = {
    base: new BaseMemoria(), licencas: new MemoryCounter(), now: new Date('2027-02-01T12:00:00Z'),
    fetchImpl: (async (_u: unknown, o: any) => { emails.push(JSON.parse(o.body)); return new Response('{}'); }) as typeof fetch,
  };
  const chamar = async (path: string, body?: unknown, env: Env = ligado, token?: string) => {
    const r = await handle(new Request(`https://app.test${path}`, {
      method: body === undefined ? 'GET' : 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }), env, deps);
    return { status: r.status, j: await r.json() as any };
  };
  const codigo = () => /\d{6}/.exec(emails.at(-1).text)![0];
  const cadastrar = async (email = 'Ana@Exemplo.com') => {
    await chamar('/api/interesse/codigo', { email, areas: ['contabeis'], uf: 'PE', aceite: true });
    return (await chamar('/api/interesse/confirmar', { email, codigo: codigo() })).j.token as string;
  };
  return { deps, emails, chamar, codigo, cadastrar };
}

describe('flags desligadas', () => {
  it('não anunciam, não respondem e não coletam nada', async () => {
    const { chamar, deps, emails } = ctx();
    const saude = (await chamar('/api/saude', undefined, desligado)).j;
    expect(saude.interesse).toBeUndefined();
    expect(saude.agenda).toBeUndefined();
    for (const [p, b] of [['/api/interesse/codigo', { email: 'a@b.co', areas: ['economia'], aceite: true }], ['/api/interesse/confirmar', { email: 'a@b.co', codigo: '000000' }],
      ['/api/interesse/metrica', { nome: 'convite_visto' }], ['/api/eventos', undefined], ['/api/eventos/sugerir', { nome: 'x' }]] as const)
      expect((await chamar(p, b, desligado)).status).toBe(404);
    expect(deps.base.m.size).toBe(0);
    expect(emails).toHaveLength(0);
  });
  it('mantêm a saída funcionando', async () => {
    const { chamar, cadastrar, deps } = ctx();
    const t = await cadastrar();
    expect((await chamar(`/api/interesse/sair?t=${t}`, {}, desligado)).status).toBe(200);
    expect((await deps.base.list({ prefix: 'ins:' })).size).toBe(0);
  });
});

describe('cadastro de interesse', () => {
  it('só grava depois do código, só com e-mail, áreas, estado, aceite e segredo', async () => {
    const { chamar, deps, codigo } = ctx();
    await chamar('/api/interesse/codigo', { email: 'ana@exemplo.com', areas: ['contabeis', 'inventada'], uf: 'XX', aceite: true, certificado: 'Oficina X' });
    expect((await deps.base.list({ prefix: 'ins:' })).size).toBe(0);
    expect(JSON.stringify([...deps.base.m])).not.toContain('ana@exemplo.com');
    await chamar('/api/interesse/confirmar', { email: 'ana@exemplo.com', codigo: codigo() });
    const [i] = [...(await deps.base.list<any>({ prefix: 'ins:' })).values()];
    expect(Object.keys(i).sort()).toEqual(['aceite', 'areas', 'email', 'segredo', 'uf']);
    expect(i.areas).toEqual(['contabeis']); expect(i.uf).toBe('');
    expect(JSON.stringify([...deps.base.m])).not.toContain('Oficina');
  });
  it('não cria licença nem mexe em créditos', async () => {
    const { cadastrar, deps } = ctx();
    const antes = JSON.stringify([...(deps.licencas as any).m]);
    await cadastrar();
    expect(JSON.stringify([...(deps.licencas as any).m])).toBe(antes);
  });
  it('não envia código sem aceite para quem não está cadastrado, com a mesma resposta', async () => {
    const { chamar, emails } = ctx();
    const r = await chamar('/api/interesse/codigo', { email: 'x@y.co' });
    expect(r.j.ok).toBe(true);
    expect(emails).toHaveLength(0);
  });
  it('bloqueia o código depois de 5 erros e respeita o intervalo de reenvio e o teto diário', async () => {
    const { chamar, codigo, emails } = ctx();
    const pedir = (email: string, env = ligado) => chamar('/api/interesse/codigo', { email, areas: ['economia'], aceite: true }, env);
    await pedir('a@b.co'); await pedir('a@b.co');
    expect(emails).toHaveLength(1);
    const certo = codigo(), errado = certo === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) await chamar('/api/interesse/confirmar', { email: 'a@b.co', codigo: errado });
    expect((await chamar('/api/interesse/confirmar', { email: 'a@b.co', codigo: certo })).status).toBe(401);
    await pedir('c@d.co', { ...ligado, INTERESSE_ENVIOS_DIA: '1' });
    expect(emails).toHaveLength(1);
  });
  it('permite ver, mudar e excluir com o token, e recusa token trocado', async () => {
    const { chamar, cadastrar, deps } = ctx();
    const t = await cadastrar();
    expect((await chamar('/api/interesse/meus', { token: t })).j.areas).toEqual(['contabeis']);
    expect((await chamar('/api/interesse/meus', { token: t.slice(0, 65) + '0'.repeat(32) })).status).toBe(401);
    await chamar('/api/interesse/atualizar', { token: t, areas: ['economia'], uf: 'SP' });
    expect((await chamar('/api/interesse/meus', { token: t })).j).toMatchObject({ areas: ['economia'], uf: 'SP' });
    await chamar('/api/interesse/excluir', { token: t });
    expect((await deps.base.list({ prefix: 'ins:' })).size).toBe(0);
  });
  it('soma a adesão sem identificar ninguém', async () => {
    const { chamar, cadastrar } = ctx();
    await chamar('/api/interesse/metrica', { nome: 'convite_visto' });
    await chamar('/api/interesse/metrica', { nome: 'avaliacao', estrelas: 5 });
    await cadastrar();
    expect((await chamar('/api/admin/interesse', undefined, ligado, 'adm')).j).toMatchObject({ cadastrados: 1, metricas: { convite_visto: 1, aceitou: 1, confirmado: 1, avaliacao_5: 1 } });
    expect((await chamar('/api/admin/interesse', undefined, ligado, 'errado')).status).toBe(401);
  });
});

const ev = { nome: 'Encontro X', area: 'contabeis', uf: 'PE', cidade: 'Recife', inicio: '2027-05-10', prazoSubmissao: '2027-03-01', link: 'https://exemplo.org/e' };

describe('eventos', () => {
  it('o formulário só sugere; aparece depois de aprovado', async () => {
    const { chamar } = ctx();
    await chamar('/api/eventos/sugerir', { ...ev, status: 'aprovado' });
    expect((await chamar('/api/eventos')).j.eventos).toEqual([]);
    const id = (await chamar('/api/admin/eventos', undefined, ligado, 'adm')).j.eventos[0].id;
    await chamar('/api/admin/eventos', { id, status: 'aprovado' }, ligado, 'adm');
    expect((await chamar('/api/eventos?area=contabeis')).j.eventos).toHaveLength(1);
    expect((await chamar('/api/eventos?area=economia')).j.eventos).toEqual([]);
  });
  it('prazo vencido nunca aparece como aberto, e evento passado some', () => {
    const e = { ...novaSugestao(ev, '1')!, status: 'aprovado' as const };
    expect(publicos([e], '2027-03-01')[0].submissao).toBe('aberta');
    expect(publicos([e], '2027-03-02')[0].submissao).toBe('encerrada');
    expect(publicos([e], '2027-05-11')).toEqual([]);
  });
  it('recusa link sem https, data impossível e presencial sem estado', () => {
    expect(novaSugestao({ ...ev, link: 'javascript:alert(1)' }, '1')).toBeNull();
    expect(novaSugestao({ ...ev, inicio: '2027-02-30' }, '1')).toBeNull();
    expect(novaSugestao({ ...ev, uf: '' }, '1')).toBeNull();
  });
  it('informativo: simula por padrão, não envia desligado, e leva link de saída quando ligado', async () => {
    const { chamar, cadastrar, emails } = ctx();
    await cadastrar();
    const id = (await chamar('/api/admin/eventos', { sugerir: ev }, ligado, 'adm')).j.id;
    await chamar('/api/admin/eventos', { id, status: 'aprovado' }, ligado, 'adm');
    const antes = emails.length;
    expect((await chamar('/api/admin/informativo', {}, ligado, 'adm')).j).toMatchObject({ simulacao: true, comEventos: 1 });
    expect((await chamar('/api/admin/informativo', { enviar: true }, ligado, 'adm')).status).toBe(409);
    expect(emails).toHaveLength(antes);
    expect((await chamar('/api/admin/informativo', { enviar: true }, { ...ligado, INFORMATIVO: '1' }, 'adm')).j.enviados).toBe(1);
    expect(emails.at(-1).text).toContain('/?sair=');
    expect(emails.at(-1).headers['List-Unsubscribe']).toContain('/api/interesse/sair?t=');
  });
});

describe('sugestão de área', () => {
  it('sugere pelo texto e fica quieta sem indício', () => {
    expect(sugerirArea(['XII Congresso de Contabilidade e Auditoria'])).toBe('contabeis');
    expect(sugerirArea(['Encontro Nacional de Economia'])).toBe('economia');
    expect(sugerirArea(['Oficina de fotografia'])).toBeNull();
  });
});
