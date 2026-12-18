/**
 * Certifica Lattes 2.0 — Worker de leitura.
 * Serve a aplicação (arquivos estáticos) e a rota POST /api/ler, que envia o documento
 * ao modelo de IA. O documento não é gravado: só passa pela memória durante a leitura.
 */
import {
  DEFAULT_RULESET, buildInstructions, buildDocumentMessage, parseAIText, needsEscalation, normalizeAI,
  MAX_IMAGES, MAX_TEXT_PAGE, type LerRequest, type LerResponse, type LerErro, type AIOutput,
} from '@cl/shared';
import type { AIProvider, ReadInput } from './providers/types';
import { ProviderError } from './providers/types';
import { AnthropicProvider } from './providers/anthropic';
import { SimulatedProvider } from './providers/simulated';
import { type Counter, MemoryCounter, personKey, today, type LimitResult } from './limits';
import { limitedText, secureResponse, type RateLimiter } from './security';
import {
  type Store, type Licenca, bearer, criarSessao, emailDaSessao, encerrarSessao,
  enviarCodigoEmail, hmacSha1Hex, igual, normEmail, saldo, sha256, validEmail,
} from './licencas';
import { type Cofre, cofreLocal, cofreRemoto } from './cofre';
import type { Base } from './base';
import { agendaLigada, interesseLigado, rotaAdmin, rotaEventos, rotaInteresse, type Ajuda } from './interesse';

export interface Env {
  ASSETS?: Fetcher;
  USO?: KVNamespace;
  ANTHROPIC_API_KEY?: string;
  /** "anthropic" (padrão) ou "simulado". */
  PROVEDOR?: string;
  MODELO_PADRAO?: string;
  MODELO_REPASSE?: string;
  LIMITE_DIARIO?: string;
  LIMITE_GLOBAL_DIARIO?: string;
  SAL_IP?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_HOSTNAMES?: string;
  EXIGIR_TURNSTILE?: string;
  EXIGIR_RATE_LIMIT?: string;
  LEITURA_RATE_LIMIT?: RateLimiter;
  ACESSO_RATE_LIMIT?: RateLimiter;
  BUILD_ID?: string;
  MANUTENCAO?: string;
  VERSAO_PUBLICADA?: { id: string };
  /** Origens extras autorizadas (separadas por vírgula), quando o app roda em outro domínio. */
  ORIGENS?: string;
  /* ---- Venda pela Kiwify ---- */
  /** "1" liga a venda de créditos: sem compra, só as leituras de teste. */
  VENDA?: string;
  /** Licenças, sessões e leituras de teste. */
  LICENCAS?: KVNamespace;
  /** Durable Object que serializa créditos, códigos e testes. */
  COFRE?: DurableObjectNamespace;
  /** "1" permite login sem código apenas com PROVEDOR=simulado, para testes locais. */
  ACESSO_SEM_CODIGO?: string;
  /** Token do webhook, mostrado pela Kiwify ao criar o webhook (segredo). */
  KIWIFY_TOKEN?: string;
  /** Créditos por produto: '{"<id do produto>": 50}'. */
  KIWIFY_PRODUTOS?: string;
  /** Créditos por compra quando o produto não está no mapa. */
  CREDITOS_PADRAO?: string;
  /** Leituras grátis por pessoa, sem compra. */
  LEITURAS_TESTE?: string;
  /** Link do checkout na Kiwify, mostrado no app. */
  LINK_COMPRA?: string;
  /** Envio do código de acesso por e-mail (Resend). Sem isso, ninguém consegue entrar. */
  RESEND_API_KEY?: string;
  EMAIL_REMETENTE?: string;
  /** Token do administrador para dar créditos manualmente (segredo). */
  ADMIN_TOKEN?: string;
  /* ---- Eventos: tudo desligado por padrão ---- */
  /** "1" liga o cadastro de interesse, o convite e a avaliação somada. */
  INTERESSE?: string;
  /** "1" liga a lista de eventos e o formulário "divulgue seu evento". */
  AGENDA?: string;
  /** "1" permite o envio do informativo. */
  INFORMATIVO?: string;
  /** Teto diário de e-mails de código do cadastro, para não gastar a cota do código de acesso. */
  INTERESSE_ENVIOS_DIA?: string;
}

export interface Deps { provider?: AIProvider; counter?: Counter; licencas?: Store; now?: Date; fetchImpl?: typeof fetch; base?: Base }

export const VERSAO_WORKER = '3.0.0';
export const MAX_BODY = 15 * 1024 * 1024;
export const MAX_IMG_B64 = 3 * 1024 * 1024;
const INSTRUCTIONS = buildInstructions(DEFAULT_RULESET.regras);
const memLicencas = new MemoryCounter();

const vendaLigada = (env: Env) => env.VENDA === '1';
const modoAtivacao = (env: Env): 'codigo' | 'email' => env.PROVEDOR === 'simulado' && env.ACESSO_SEM_CODIGO === '1' ? 'email' : 'codigo';
const envioConfigurado = (env: Env) => !!(env.RESEND_API_KEY && env.EMAIL_REMETENTE);
const leiturasTeste = (env: Env) => Math.max(0, Number(env.LEITURAS_TESTE ?? 3));
/** Sem o KV LICENCAS, só o modo simulado (desenvolvimento) usa memória: em produção os créditos se perderiam. */
const storeOf = (env: Env, deps: Deps): Store | null => deps.licencas || env.LICENCAS || (env.PROVEDOR === 'simulado' ? memLicencas : null);
/** Em produção exige o Durable Object: sem ele não há débito atômico. */
const cofreOf = (env: Env, deps: Deps): Cofre | null => {
  if (deps.licencas) return cofreLocal(deps.licencas, deps.now);
  if (env.COFRE && env.LICENCAS) return cofreRemoto(env.COFRE);
  return env.PROVEDOR === 'simulado' ? cofreLocal(env.LICENCAS || memLicencas, deps.now) : null;
};
const chaveLic = async (email: string) => `lic:${await sha256(normEmail(email))}`;
const chaveTeste = (pessoa: string) => `teste:${pessoa}`;

const MSG: Record<string, [number, string]> = {
  indisponivel: [503, 'O serviço está temporariamente indisponível. Tente novamente mais tarde.'],
  frequencia: [429, 'Muitos pedidos. Aguarde um minuto e tente de novo.'],
  metodo: [405, 'Use POST.'],
  invalido: [400, 'O pedido veio em formato inesperado.'],
  grande: [413, 'O documento é grande demais. Envie no máximo 5 páginas como imagem.'],
  sem_conteudo: [400, 'O documento não tem imagem nem texto para ler.'],
  verificacao: [403, 'Não foi possível confirmar que o pedido veio de uma pessoa. Recarregue a página e tente de novo.'],
  limite_pessoa: [429, 'Você chegou ao limite de leituras de hoje. Amanhã o limite é renovado; enquanto isso, use o preenchimento manual.'],
  limite_global: [429, 'O serviço atingiu o limite de leituras de hoje. Tente amanhã ou use o preenchimento manual.'],
  sessao: [401, 'Sua sessão expirou. Entre de novo com o e-mail da compra.'],
  sem_creditos: [402, 'Seus créditos de leitura acabaram. Compre um novo pacote para continuar; o preenchimento manual segue liberado.'],
  teste_esgotado: [402, 'Você já usou as leituras de teste. Compre um pacote de créditos para continuar; o preenchimento manual segue liberado.'],
  licenca_bloqueada: [403, 'Este acesso está bloqueado por reembolso ou contestação de pagamento. Se for um engano, fale com o suporte.'],
  email_invalido: [400, 'Confira o e-mail digitado.'],
  acesso_negado: [401, 'Não encontramos compra aprovada com este e-mail, ou o código não confere.'],
  assinatura: [401, 'Assinatura do webhook inválida.'],
  login_indisponivel: [503, 'A entrada na conta está temporariamente indisponível. Fale com o suporte.'],
  nao_autorizado: [401, 'Não autorizado.'],
  codigo_invalido: [401, 'O código não confere ou venceu. Peça um novo.'],
  sessao_interesse: [401, 'Confirme o seu e-mail de novo para ver ou mudar o cadastro.'],
  evento_invalido: [400, 'Confira o evento: nome, área, data, link com https e o estado (se for presencial).'],
  fila_cheia: [429, 'A fila de sugestões está cheia. Tente novamente mais tarde.'],
  informativo_desligado: [409, 'O envio do informativo está desligado nesta instalação.'],
  nao_configurado: [503, 'A leitura automática ainda não foi configurada nesta instalação. Use o preenchimento manual.'],
  provedor: [502, 'O serviço de IA não respondeu. Tente de novo em alguns minutos.'],
  chave_invalida: [502, 'A chave da API da Anthropic foi recusada. Confira no Cloudflare se ela foi colada inteira, sem espaços, e se continua ativa no console da Anthropic.'],
  sem_credito: [502, 'A conta da API da Anthropic está sem créditos. Adicione créditos em console.anthropic.com (Billing) e tente de novo.'],
  modelo_indisponivel: [502, 'O modelo de IA configurado não está disponível para esta conta da API.'],
  provedor_ocupado: [503, 'O serviço de IA está sobrecarregado ou atingiu o limite da conta. Tente de novo em alguns minutos.'],
  pedido_recusado: [502, 'O serviço de IA recusou o pedido.'],
  resposta_invalida: [502, 'A leitura voltou fora do formato esperado. Tente analisar de novo.'],
};

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowed = (env.ORIGENS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type, authorization', vary: 'origin' };
  return {};
}

const json = (body: unknown, status: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

const erro = (codigo: string, extra: Record<string, string> = {}) => {
  const [status, mensagem] = MSG[codigo] || [500, 'Erro inesperado.'];
  return json({ ok: false, codigo, mensagem } satisfies LerErro, status, extra);
};

/** Traduz a falha do provedor num código que diz ao usuário o que fazer. */
export function codigoDoProvedor(e: unknown): string {
  if (!(e instanceof ProviderError)) return 'provedor';
  const st = e.httpStatus, d = e.detalhe.toLowerCase();
  if (st === 401 || st === 403 || e.tipo === 'authentication_error' || e.tipo === 'permission_error') return 'chave_invalida';
  if (/credit|billing|balance/.test(d)) return 'sem_credito';
  if (st === 404 || e.tipo === 'not_found_error') return 'modelo_indisponivel';
  if (st === 429 || st === 529 || e.tipo === 'rate_limit_error' || e.tipo === 'overloaded_error') return 'provedor_ocupado';
  if (st === 400) return 'pedido_recusado';
  return 'provedor';
}

function mediaTypeOf(b64: string): ReadInput['images'][number]['mediaType'] | null {
  if (b64.startsWith('/9j/')) return 'image/jpeg';
  if (b64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (b64.startsWith('UklGR')) return 'image/webp';
  return null;
}

/** Valida o pedido. Devolve o código de erro ou o pedido limpo. */
export function validate(body: unknown): { erro: string } | { req: LerRequest; images: ReadInput['images'] } {
  if (!body || typeof body !== 'object') return { erro: 'invalido' };
  const b = body as Partial<LerRequest>;
  const imagens = Array.isArray(b.imagens) ? b.imagens : [];
  const paginas = Array.isArray(b.paginas) ? b.paginas : [];
  if (imagens.length > MAX_IMAGES || paginas.length > 200) return { erro: 'grande' };
  const images: ReadInput['images'] = [];
  for (const img of imagens) {
    if (typeof img !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(img)) return { erro: 'invalido' };
    if (img.length > MAX_IMG_B64) return { erro: 'grande' };
    const mt = mediaTypeOf(img); if (!mt) return { erro: 'invalido' };
    images.push({ mediaType: mt, data: img });
  }
  const pags = paginas
    .filter(p => p && typeof p === 'object' && Number.isInteger(p.n) && p.n > 0 && typeof p.texto === 'string')
    .map(p => ({ n: p.n, texto: p.texto.slice(0, MAX_TEXT_PAGE) }));
  const temTexto = pags.some(p => p.texto.trim().length > 30);
  if (!images.length && !temTexto) return { erro: 'sem_conteudo' };
  const total = Number.isInteger(b.totalPaginas) && b.totalPaginas! > 0 ? Math.min(b.totalPaginas!, 999) : Math.max(images.length, pags.length, 1);
  return { req: { imagens, paginas: pags, totalPaginas: total, textoDeOCR: !!b.textoDeOCR, turnstile: typeof b.turnstile === 'string' ? b.turnstile : undefined }, images };
}

async function verifyTurnstile(req: Request, env: Env, token: string | undefined, ip: string, fetchImpl: typeof fetch, acao = 'ler'): Promise<boolean> {
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET) return false;
  const form = new FormData(); form.append('secret', env.TURNSTILE_SECRET); form.append('response', token); if (ip) form.append('remoteip', ip);
  const hosts = (env.TURNSTILE_HOSTNAMES || new URL(req.url).hostname).split(',').map(h => h.trim()).filter(Boolean);
  try {
    const r = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return false;
    const result = await r.json() as { success?: boolean; hostname?: string; action?: string };
    return result.success === true && hosts.includes(result.hostname || '') && result.action === acao;
  } catch { return false; }
}

function providerFor(env: Env, deps: Deps): AIProvider | null {
  if (deps.provider) return deps.provider;
  if ((env.PROVEDOR || 'anthropic') === 'simulado') return new SimulatedProvider();
  return env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY, deps.fetchImpl) : null;
}

/** Registro técnico da leitura: sem nome, sem texto, sem IP (RNF02). */
function logLeitura(campos: Record<string, unknown>) { console.log(JSON.stringify({ evento: 'leitura', ...campos })); }

export async function handleLer(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const cors = corsHeaders(req, env);
  const t0 = Date.now();
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) return erro('grande', cors);
  let raw: unknown;
  try {
    raw = JSON.parse(await limitedText(req, MAX_BODY));
  } catch (e) { return erro((e as Error).message === 'grande' ? 'grande' : 'invalido', cors); }
  const v = validate(raw);
  if ('erro' in v) return erro(v.erro, cors);

  const ip = req.headers.get('cf-connecting-ip') || '';
  const fetchImpl = deps.fetchImpl || fetch;
  if (env.EXIGIR_TURNSTILE === '1' && !env.TURNSTILE_SECRET) return erro('nao_configurado', cors);
  if (env.TURNSTILE_SECRET && !(await verifyTurnstile(req, env, v.req.turnstile, ip, fetchImpl))) return erro('verificacao', cors);

  const provider = providerFor(env, deps);
  if (!provider) return erro('nao_configurado', cors);

  const pessoa = await personKey(ip || 'sem-ip', env.SAL_IP || 'dev');
  const lic = vendaLigada(env) ? await reservarCredito(req, env, deps, pessoa) : null;
  if (lic && 'erro' in lic) return erro(lic.erro, cors);
  const quota = deps.counter ? cofreLocal(deps.counter, deps.now) : cofreOf(env, deps);
  if (!quota) { if (lic) await lic.devolver(); return erro('nao_configurado', cors); }
  let lim: LimitResult;
  try {
    lim = await quota(`cota:${today(deps.now)}`, {
      tipo: 'reservarLimite', pessoa,
      limitePessoa: lic?.plano === 'pago' ? Number.MAX_SAFE_INTEGER : Number(env.LIMITE_DIARIO || 20),
      limiteGlobal: Number(env.LIMITE_GLOBAL_DIARIO || 500),
    });
  } catch {
    if (lic) await lic.devolver();
    return erro('indisponivel', cors);
  }
  if (!lim.ok) {
    if (lic) await lic.devolver();
    return erro(lim.motivo === 'global' ? 'limite_global' : 'limite_pessoa', cors);
  }
  const restantes = lic ? lic.restantes : lim.restantes;
  /** Devolve o crédito (ou a leitura de teste) quando a leitura falha: a pessoa não paga pelo erro. */
  const devolver = async () => { if (lic) await lic.devolver().catch(() => {}); };

  const input: ReadInput = {
    system: INSTRUCTIONS,
    text: buildDocumentMessage({ paginas: v.req.paginas, totalPaginas: v.req.totalPaginas, nImagens: v.images.length, textoDeOCR: v.req.textoDeOCR }),
    images: v.images,
  };
  const padrao = env.MODELO_PADRAO || 'claude-haiku-5-5', repasse = env.MODELO_REPASSE || 'claude-sonnet-5-5';
  const regras = DEFAULT_RULESET.regras;
  let resultado: AIOutput | null = null, modelo = padrao, repassado = false, tin = 0, tout = 0;

  const tentar = async (m: string): Promise<AIOutput | null> => {
    const r = await provider.read(input, m);
    tin += r.tokensEntrada; tout += r.tokensSaida; modelo = r.modelo;
    try { const out = parseAIText(r.text); normalizeAI(out, regras); return out; } catch { return null; }
  };

  try {
    try { resultado = await tentar(padrao); }
    catch (e) {
      if (!(e instanceof ProviderError && e.httpStatus === 404) || !repasse || repasse === padrao) throw e;
      resultado = null;
    }
    if ((!resultado || needsEscalation(resultado, regras)) && repasse && repasse !== padrao) {
      const anterior = resultado, modeloAnterior = modelo;
      const segundo = await tentar(repasse).catch(() => null);
      if (segundo) { resultado = segundo; repassado = true; }
      else { resultado = anterior; modelo = modeloAnterior; }
    }
  } catch (e) {
    const codigo = codigoDoProvedor(e);
    const pe = e instanceof ProviderError ? e : null;
    const ocorrencia = crypto.randomUUID();
    logLeitura({ ok: false, ocorrencia, codigo, modelo, ms: Date.now() - t0, imagens: v.images.length, paginas: v.req.totalPaginas, tokens_entrada: tin, tokens_saida: tout, provedor_status: pe?.httpStatus ?? null });
    await devolver();
    return json({ ok: false, codigo: 'provedor', mensagem: 'A leitura automática está temporariamente indisponível. Tente novamente mais tarde.', ocorrencia }, 502, cors);
  }
  if (!resultado) {
    logLeitura({ ok: false, codigo: 'resposta_invalida', modelo, ms: Date.now() - t0, tokens_entrada: tin, tokens_saida: tout });
    await devolver();
    return erro('resposta_invalida', cors);
  }
  logLeitura({
    ok: true, modelo, repassado, ms: Date.now() - t0, imagens: v.images.length, paginas: v.req.totalPaginas,
    ocr: !!v.req.textoDeOCR, plano: lic?.plano || 'livre', tokens_entrada: tin, tokens_saida: tout, versao_regras: DEFAULT_RULESET.versao,
  });
  const body: LerResponse = { ok: true, resultado, modelo, versaoRegras: DEFAULT_RULESET.versao, repassado, restantesHoje: restantes, plano: lic?.plano || 'livre', restantes };
  return json(body, 200, cors);
}

type Reserva = { plano: 'pago' | 'teste'; restantes: number; devolver: () => Promise<void> };

/** Com a venda ligada: usa 1 crédito da licença (com sessão) ou 1 leitura de teste (sem sessão). */
async function reservarCredito(req: Request, env: Env, deps: Deps, pessoa: string): Promise<Reserva | { erro: string }> {
  const s = storeOf(env, deps), cofre = cofreOf(env, deps), token = bearer(req);
  if (!s || !cofre) return { erro: 'nao_configurado' };
  if (token) {
    const email = await emailDaSessao(s, token);
    if (!email) return { erro: 'sessao' };
    const chave = await chaveLic(email);
    const d = await cofre(chave, { tipo: 'debitar', email });
    if (!d.ok) return { erro: d.erro };
    return { plano: 'pago', restantes: d.restantes, devolver: async () => { await cofre(chave, { tipo: 'devolver', email }); } };
  }
  const chave = chaveTeste(pessoa);
  const t = await cofre(chave, { tipo: 'testeReservar', pessoa, limite: leiturasTeste(env) });
  if (!t.ok) return { erro: 'teste_esgotado' };
  const devolver = async () => { await cofre(chave, { tipo: 'testeDevolver', pessoa }); };
  return { plano: 'teste', restantes: t.restantes, devolver };
}

async function lerJSON(req: Request, max = 64 * 1024): Promise<any> {
  return JSON.parse(await limitedText(req, max));
}

/** POST /api/kiwify/webhook?signature=<HMAC-SHA1 do corpo com o token do webhook> */
export async function handleKiwify(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (req.method !== 'POST') return erro('metodo');
  if (!env.KIWIFY_TOKEN) return erro('nao_configurado');
  let raw: string;
  try { raw = await limitedText(req, 256 * 1024); } catch { return erro('grande'); }
  const assinatura = (new URL(req.url).searchParams.get('signature') || '').toLowerCase();
  if (!assinatura || !igual(assinatura, await hmacSha1Hex(env.KIWIFY_TOKEN, raw))) return erro('assinatura');
  let p: unknown;
  try { p = JSON.parse(raw); } catch { return erro('invalido'); }
  const cofre = cofreOf(env, deps); if (!cofre) return erro('nao_configurado');
  const q = p as any;
  const r = await cofre(await chaveLic(normEmail(q?.Customer?.email ?? q?.customer?.email)), { tipo: 'kiwify', evento: p, mapa: env.KIWIFY_PRODUTOS, padrao: Number(env.CREDITOS_PADRAO || 50) });
  console.log(JSON.stringify({ evento: 'kiwify', acao: r.acao, creditos: r.creditos, motivo: r.motivo }));
  return json({ ok: true, ...r }, 200);
}

const resumoLic = (l: Licenca) => ({ email: l.email, restantes: saldo(l), comprados: l.creditos, usados: l.usados, status: l.status });

async function handleAcesso(req: Request, env: Env, deps: Deps, rota: string, cors: Record<string, string>): Promise<Response> {
  const s = storeOf(env, deps), cofre = cofreOf(env, deps), fetchImpl = deps.fetchImpl || fetch;
  if (!vendaLigada(env) || !s || !cofre) return erro('nao_configurado', cors);

  if (rota === 'saldo' && req.method === 'GET') {
    const email = await emailDaSessao(s, bearer(req)); if (!email) return erro('sessao', cors);
    const lic = await cofre(await chaveLic(email), { tipo: 'ler', email }); if (!lic) return erro('sessao', cors);
    return json({ ok: true, ...resumoLic(lic) }, 200, cors);
  }
  if (req.method !== 'POST') return erro('metodo', cors);
  if (rota === 'sair') { const t = bearer(req); if (t) await encerrarSessao(s, t); return json({ ok: true }, 200, cors); }

  let b: any; try { b = await lerJSON(req); } catch { return erro('invalido', cors); }
  const email = normEmail(b?.email);
  if (!validEmail(email)) return erro('email_invalido', cors);

  if (modoAtivacao(env) === 'codigo' && !envioConfigurado(env) && (rota === 'codigo' || rota === 'entrar')) return erro('login_indisponivel', cors);
  const chave = await chaveLic(email);

  if (rota === 'codigo') {
    if (modoAtivacao(env) !== 'codigo') return json({ ok: true, modo: 'email' }, 200, cors);
    const codigo = await cofre(chave, { tipo: 'novoCodigo', email });
    // A resposta é a mesma com ou sem compra, mesmo se o envio falhar, para não revelar quem comprou.
    if (codigo && !(await enviarCodigoEmail(env.RESEND_API_KEY!, env.EMAIL_REMETENTE!, email, codigo, fetchImpl)))
      console.log(JSON.stringify({ evento: 'acesso', ok: false, codigo: 'envio_email' }));
    return json({ ok: true, modo: 'codigo', mensagem: 'Se houver compra aprovada com este e-mail, enviamos um código de 6 dígitos. Confira também o spam.' }, 200, cors);
  }

  if (rota === 'entrar') {
    if (modoAtivacao(env) === 'codigo' && !(await cofre(chave, { tipo: 'conferirCodigo', email, codigo: String(b?.codigo ?? '') }))) return erro('acesso_negado', cors);
    const lic = await cofre(chave, { tipo: 'ler', email });
    if (!lic || !Object.keys(lic.pedidos).length && lic.creditos <= 0) return erro('acesso_negado', cors);
    if (lic.status !== 'ativa') return erro('licenca_bloqueada', cors);
    const token = await criarSessao(s, email);
    return json({ ok: true, token, ...resumoLic(lic) }, 200, cors);
  }
  return json({ ok: false, codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404, cors);
}

/** POST /api/admin/creditos  { email, creditos, motivo? }  com  Authorization: Bearer <ADMIN_TOKEN> */
async function handleAdmin(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (!env.ADMIN_TOKEN || !igual(bearer(req), env.ADMIN_TOKEN)) return erro('nao_autorizado');
  if (req.method !== 'POST') return erro('metodo');
  let b: any; try { b = await lerJSON(req); } catch { return erro('invalido'); }
  const email = normEmail(b?.email), n = Math.floor(Number(b?.creditos));
  if (!validEmail(email) || !Number.isFinite(n) || n === 0) return erro('invalido');
  const cofre = cofreOf(env, deps);
  if (!cofre) return erro('nao_configurado');
  const lic = await cofre(await chaveLic(email), { tipo: 'creditar', email, creditos: n, motivo: String(b?.motivo || 'manual').slice(0, 80), desbloquear: !!b?.desbloquear });
  return json({ ok: true, ...resumoLic(lic) }, 200);
}

async function infoVenda(req: Request, env: Env, deps: Deps) {
  const pessoa = await personKey(req.headers.get('cf-connecting-ip') || 'sem-ip', env.SAL_IP || 'dev');
  const limite = leiturasTeste(env), cofre = cofreOf(env, deps);
  return {
    venda: true, ativacao: modoAtivacao(env), linkCompra: env.LINK_COMPRA || '',
    leiturasTeste: limite, testeRestantes: cofre ? Math.max(0, limite - await cofre(chaveTeste(pessoa), { tipo: 'testeUsados', pessoa })) : 0,
    configurada: !!cofre,
  };
}

function ajuda(req: Request, env: Env, deps: Deps): Ajuda {
  const cors = corsHeaders(req, env);
  return {
    json: (body, status) => json(body, status, cors),
    erro: codigo => erro(codigo, cors),
    humano: async token => {
      if (env.EXIGIR_TURNSTILE === '1' && !env.TURNSTILE_SECRET) return erro('nao_configurado', cors);
      if (!env.TURNSTILE_SECRET) return null;
      const ok = await verifyTurnstile(req, env, typeof token === 'string' ? token : undefined, req.headers.get('cf-connecting-ip') || '', deps.fetchImpl || fetch, 'interesse');
      return ok ? null : erro('verificacao', cors);
    },
  };
}

async function route(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    if (url.pathname === '/api/saude' && req.method === 'GET') {
      const provider = providerFor(env, deps);
      return json({
        ok: true, build: env.BUILD_ID || env.VERSAO_PUBLICADA?.id || 'desenvolvimento', versao: VERSAO_WORKER, versaoRegras: DEFAULT_RULESET.versao,
        leitura: env.MANUTENCAO === '1' ? 'desligada' : provider ? (provider.nome === 'simulado' ? 'simulada' : 'ativa') : 'desligada',
        manutencao: env.MANUTENCAO === '1',
        limiteDiario: Number(env.LIMITE_DIARIO || 20), turnstile: !!env.TURNSTILE_SECRET,
        ...(interesseLigado(env) ? { interesse: true } : {}), ...(agendaLigada(env) ? { agenda: true } : {}),
        ...(vendaLigada(env) ? await infoVenda(req, env, deps) : { venda: false }),
      }, 200, corsHeaders(req, env));
    }
    if (url.pathname === '/api/kiwify/webhook') return handleKiwify(req, env, deps);
    if (url.pathname === '/api/admin/creditos') return handleAdmin(req, env, deps);
    if (url.pathname.startsWith('/api/admin/')) return rotaAdmin(req, env, deps, url.pathname.slice('/api/admin/'.length), ajuda(req, env, deps));
    if (url.pathname.startsWith('/api/interesse/')) return rotaInteresse(req, env, deps, url.pathname.slice('/api/interesse/'.length), ajuda(req, env, deps));
    if (url.pathname === '/api/eventos' || url.pathname.startsWith('/api/eventos/')) return rotaEventos(req, env, deps, url.pathname.slice('/api/eventos/'.length), ajuda(req, env, deps));
    if (url.pathname.startsWith('/api/acesso/')) return handleAcesso(req, env, deps, url.pathname.slice('/api/acesso/'.length), corsHeaders(req, env));
    if (url.pathname === '/api/ler') return req.method === 'POST' ? handleLer(req, env, deps) : erro('metodo', corsHeaders(req, env));
    return json({ ok: false, codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404);
  }
  if (env.ASSETS) return env.ASSETS.fetch(req);
  return new Response('CertificaR Acadêmico: serviço de leitura.', { status: 200 });
}

/** Limita rajadas antes de ler o corpo; limites financeiros usam o CofreDO. */
export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const path = new URL(req.url).pathname;
  if (env.MANUTENCAO === '1' && path.startsWith('/api/') && req.method !== 'OPTIONS' && path !== '/api/saude') {
    return secureResponse(json({ ok: false, codigo: 'manutencao', mensagem: 'Estamos atualizando o serviço. Tente novamente em alguns minutos.' }, 503, { ...corsHeaders(req, env), 'retry-after': '120' }));
  }
  const leitura = path === '/api/ler';
  const acesso = path === '/api/acesso/codigo' || path === '/api/acesso/entrar';
  // O descadastro em um clique chega dos servidores de e-mail: não passa pelo limite por IP.
  const cadastro = (interesseLigado(env) && path.startsWith('/api/interesse/') && !/\/(sair|excluir)$/.test(path)) || (agendaLigada(env) && path === '/api/eventos/sugerir');
  if (req.method === 'POST' && (leitura || acesso || cadastro)) {
    const limiter = leitura ? env.LEITURA_RATE_LIMIT : env.ACESSO_RATE_LIMIT;
    if (!limiter && env.EXIGIR_RATE_LIMIT === '1') return secureResponse(erro('nao_configurado', corsHeaders(req, env)));
    if (limiter) {
      // A conta é estável entre sessões. Para anônimos, IP pseudonimizado é a contenção inicial.
      const session = leitura && storeOf(env, deps);
      const email = session ? await emailDaSessao(session, bearer(req)) : null;
      const key = await personKey(email || req.headers.get('cf-connecting-ip') || 'sem-ip', env.SAL_IP || 'dev');
      let allowed = false;
      try { allowed = (await limiter.limit({ key: `${path}:${key}` })).success; } catch { /* falha fechada */ }
      if (!allowed) return secureResponse(erro('frequencia', { ...corsHeaders(req, env), 'retry-after': '60' }));
    }
  }
  return secureResponse(await route(req, env, deps));
}
