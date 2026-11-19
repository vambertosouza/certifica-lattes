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
import { type Counter, MemoryCounter, personKey, reserve } from './limits';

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
  /** Origens extras autorizadas (separadas por vírgula), quando o app roda em outro domínio. */
  ORIGENS?: string;
}

export interface Deps { provider?: AIProvider; counter?: Counter; now?: Date; fetchImpl?: typeof fetch }

export const VERSAO_WORKER = '2.0.0-alpha.1';
export const MAX_BODY = 15 * 1024 * 1024;
export const MAX_IMG_B64 = 3 * 1024 * 1024;
const INSTRUCTIONS = buildInstructions(DEFAULT_RULESET.regras);
const memCounter = new MemoryCounter();

const MSG: Record<string, [number, string]> = {
  metodo: [405, 'Use POST.'],
  invalido: [400, 'O pedido veio em formato inesperado.'],
  grande: [413, 'O documento é grande demais. Envie no máximo 5 páginas como imagem.'],
  sem_conteudo: [400, 'O documento não tem imagem nem texto para ler.'],
  verificacao: [403, 'Não foi possível confirmar que o pedido veio de uma pessoa. Recarregue a página e tente de novo.'],
  limite_pessoa: [429, 'Você chegou ao limite de leituras de hoje. Amanhã o limite é renovado; enquanto isso, use o preenchimento manual.'],
  limite_global: [429, 'O serviço atingiu o limite de leituras de hoje. Tente amanhã ou use o preenchimento manual.'],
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
  if (origin && allowed.includes(origin)) return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };
  return {};
}

const json = (body: unknown, status: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

const erro = (codigo: string, extra: Record<string, string> = {}, detalhe?: string) => {
  const [status, mensagem] = MSG[codigo] || [500, 'Erro inesperado.'];
  return json({ ok: false, codigo, mensagem, ...(detalhe ? { detalhe } : {}) } satisfies LerErro, status, extra);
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

async function verifyTurnstile(secret: string, token: string | undefined, ip: string, fetchImpl: typeof fetch): Promise<boolean> {
  if (!token) return false;
  const form = new FormData(); form.append('secret', secret); form.append('response', token); if (ip) form.append('remoteip', ip);
  try {
    const r = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    return !!((await r.json()) as { success?: boolean }).success;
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
    const text = await req.text();
    if (text.length > MAX_BODY) return erro('grande', cors);
    raw = JSON.parse(text);
  } catch { return erro('invalido', cors); }
  const v = validate(raw);
  if ('erro' in v) return erro(v.erro, cors);

  const ip = req.headers.get('cf-connecting-ip') || '';
  const fetchImpl = deps.fetchImpl || fetch;
  if (env.TURNSTILE_SECRET && !(await verifyTurnstile(env.TURNSTILE_SECRET, v.req.turnstile, ip, fetchImpl))) return erro('verificacao', cors);

  const provider = providerFor(env, deps);
  if (!provider) return erro('nao_configurado', cors);

  const counter = deps.counter || env.USO || memCounter;
  // Sal secreto: SAL_IP, ou a própria chave da API (que nunca é pública).
  const pessoa = await personKey(ip || 'sem-ip', env.SAL_IP || env.ANTHROPIC_API_KEY || 'dev');
  const lim = await reserve(counter, pessoa, Number(env.LIMITE_DIARIO || 20), Number(env.LIMITE_GLOBAL_DIARIO || 500), deps.now);
  if (!lim.ok) return erro(lim.motivo === 'global' ? 'limite_global' : 'limite_pessoa', cors);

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
      // Modelo padrão indisponível: tenta direto o modelo de repasse.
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
    const detalhe = pe ? (pe.httpStatus ? `Anthropic ${pe.httpStatus} ${pe.tipo}${pe.httpStatus === 400 && pe.detalhe ? `: ${pe.detalhe}` : ''}` : `falha de rede: ${pe.detalhe}`) : `erro interno: ${String((e as Error)?.message || e).slice(0, 120)}`;
    logLeitura({ ok: false, codigo, modelo, ms: Date.now() - t0, imagens: v.images.length, paginas: v.req.totalPaginas, tokens_entrada: tin, tokens_saida: tout, provedor_status: pe?.httpStatus ?? null, provedor_tipo: pe?.tipo ?? '', provedor_msg: pe?.detalhe ?? String((e as Error)?.message || e).slice(0, 160) });
    return erro(codigo, cors, detalhe);
  }
  if (!resultado) {
    logLeitura({ ok: false, codigo: 'resposta_invalida', modelo, ms: Date.now() - t0, tokens_entrada: tin, tokens_saida: tout });
    return erro('resposta_invalida', cors);
  }
  logLeitura({
    ok: true, modelo, repassado, ms: Date.now() - t0, imagens: v.images.length, paginas: v.req.totalPaginas,
    ocr: !!v.req.textoDeOCR, tokens_entrada: tin, tokens_saida: tout, versao_regras: DEFAULT_RULESET.versao,
  });
  const body: LerResponse = { ok: true, resultado, modelo, versaoRegras: DEFAULT_RULESET.versao, repassado, restantesHoje: lim.restantes };
  return json(body, 200, cors);
}

export async function handle(req: Request, env: Env, deps: Deps = {}): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    if (url.pathname === '/api/saude' && req.method === 'GET') {
      const provider = providerFor(env, deps);
      return json({
        ok: true, versao: VERSAO_WORKER, versaoRegras: DEFAULT_RULESET.versao,
        leitura: provider ? (provider.nome === 'simulado' ? 'simulada' : 'ativa') : 'desligada',
        limiteDiario: Number(env.LIMITE_DIARIO || 20), turnstile: !!env.TURNSTILE_SECRET,
      }, 200, corsHeaders(req, env));
    }
    if (url.pathname === '/api/ler') return req.method === 'POST' ? handleLer(req, env, deps) : erro('metodo', corsHeaders(req, env));
    return json({ ok: false, codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404);
  }
  if (env.ASSETS) return env.ASSETS.fetch(req);
  return new Response('Certifica Lattes: serviço de leitura.', { status: 200 });
}

