import { DEFAULT_RULESET, newAnalysis, recompute, ruleById, type Analysis, type RuleSet } from '@cl/shared';

export const APP_VERSION = __APP_VERSION__;

export interface Page { n: number; text: string; blob: Blob | null; url: string | null; ocr?: boolean }
export type DocStatus = 'carregando' | 'pronto' | 'analisando' | 'analisado' | 'manual' | 'erro';

/** Documento na tela: a análise (compartilhada) mais os arquivos, que só existem nesta aba. */
export interface AppDoc extends Analysis {
  kind: 'pdf' | 'image';
  file: File | null;
  size: number;
  pages: Page[];
  pageCount: number;
  status: DocStatus;
  error: string;
  include: boolean;
  progress: string;
  ctl?: AbortController | null;
}

export type ApiState = 'verificando' | 'ativa' | 'simulada' | 'desligada' | 'offline';

const RULES_KEY = 'cl2_regras';

export function store<T>(key: string, val?: T | null): T | null {
  try {
    if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
    if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
  } catch { /* armazenamento indisponível */ }
  return null;
}

/** Base salva no navegador só vale se for da mesma versão da base oficial. */
function loadRules(): RuleSet {
  const saved = store<RuleSet>(RULES_KEY);
  if (saved && saved.versao === DEFAULT_RULESET.versao && Array.isArray(saved.regras)) return saved;
  return structuredClone(DEFAULT_RULESET);
}

export const S = {
  step: 'enviar', view: 'enviar',
  docs: [] as AppDoc[],
  activeId: null as string | null,
  rs: loadRules(),
  api: { estado: 'verificando' as ApiState, limiteDiario: 0, restantes: null as number | null, turnstile: false },
  pdfOk: true,
  /** Recursos que o serviço informa como ligados. Desligados, não aparecem. */
  flags: { interesse: false, agenda: false },
  /** Venda pela Kiwify: acesso com o e-mail da compra e saldo de créditos. */
  acesso: {
    venda: false, ativacao: 'email' as 'email' | 'codigo', linkCompra: '', leiturasTeste: 0, testeRestantes: null as number | null,
    token: store<string>('cl2_token'), email: store<string>('cl2_email'), restantes: null as number | null,
    etapa: 'email' as 'email' | 'codigo', enviando: false, aberto: false, msg: '',
  },
  blocked: '' as string,
};

export const saveRules = () => { S.rs.personalizada = true; store(RULES_KEY, S.rs); };
export const resetRules = () => { S.rs = structuredClone(DEFAULT_RULESET); store(RULES_KEY, null); };

export const rules = () => S.rs.regras;
export const ruleOf = (d: Analysis) => ruleById(S.rs.regras, d.cls?.regra);
export const docById = (id: string | null | undefined) => S.docs.find(d => d.id === id) || null;
export const activeDoc = () => docById(S.activeId) || S.docs[0] || null;
export const isReady = (d: AppDoc) => d.status === 'analisado' || d.status === 'manual';
export const recalc = (d: Analysis) => recompute(d, S.rs.regras);

export const uid = () => crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), '').slice(0, 10);

export function newDoc(file: File | null, kind: 'pdf' | 'image'): AppDoc {
  return {
    ...newAnalysis(uid(), file?.name || 'documento'),
    kind, file, size: file?.size || 0, pages: [], pageCount: 0, status: 'carregando', error: '', include: true, progress: '',
  };
}

let toastT: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  const t = document.getElementById('toast')!;
  t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4200);
}

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const fmtSize = (b: number) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
export const nowBR = () => new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
