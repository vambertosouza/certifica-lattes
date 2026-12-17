/** Tipos compartilhados entre a aplicação (navegador) e o Worker de leitura. */

export type FieldStatus = 'confirmado' | 'conferir' | 'ausente' | 'editado';
/** Situação exibida de um campo depois das travas de proteção. */
export type FieldState = 'ok' | 'editado' | 'interpretacao' | 'conferir' | 'ausente';
export type Confianca = 'alta' | 'media' | 'baixa' | '';
export type AlertLevel = 'critico' | 'alerta' | 'info' | 'leitura' | 'confirmar' | 'campo';

export interface FieldDef { k: string; l: string; d: string; multi?: boolean }

export interface FieldValue {
  valor: string;
  status: FieldStatus;
  /** Trecho literal do documento que sustenta o valor. */
  trecho: string;
  pagina: number | null;
}

export interface RuleField { nome: string; valor: string; dica: string }

export interface Rule {
  id: string;
  secao: string;
  subsecao: string;
  caminho: string[];
  verificacao: 'verificado' | 'parcial' | 'nao_verificado';
  nota_verificacao: string;
  fontes: string[];
  quando: string;
  evitar: string;
  campos: RuleField[];
}

export interface Source { id: string; titulo: string; url: string; tipo: string; conferido: string }

export interface RuleSet {
  versao: string;
  data: string;
  descricao?: string;
  fontes: Source[];
  regras: Rule[];
  /** Verdadeiro quando o usuário editou a base no navegador. */
  personalizada?: boolean;
}

export interface Classification {
  regra: string | null;
  justificativa: string;
  confianca: Confianca;
  parametros: Record<string, string>;
  alternativa: { regra: string; motivo: string } | null;
  confirmar: string[];
  origem?: 'leitura' | 'usuario';
}

export interface DocMeta {
  legibilidade?: 'boa' | 'parcial' | 'ilegivel' | '';
  orientacao?: 'normal' | 'girada';
  tipo_documento?: string;
  resumo?: string;
  confianca_extracao?: Confianca;
}

export interface Alert { nivel: AlertLevel; texto: string }

/** Uma análise de documento, sem os arquivos em si. */
export interface Analysis {
  id: string;
  name: string;
  demo?: boolean;
  meta: DocMeta;
  fields: Record<string, FieldValue>;
  cls: Classification;
  aiAlerts: string[];
  /** Valores digitados pelo usuário na tabela de campos do Lattes, por regra. */
  overrides: Record<string, Record<string, string>>;
  complementar: string;
  complEdited?: boolean;
  reviewed: boolean;
  reviewedAt?: string;
  /** Modelo de IA que fez a leitura (vazio em preenchimento manual ou demonstração). */
  modelo?: string;
  /** Versão da base de regras usada no enquadramento. */
  versaoRegras?: string;
  /** Leitura da IA como chegou, antes de qualquer correção (base das métricas do piloto). */
  leituraOriginal?: LeituraOriginal;
  /** Marcas de tempo (ISO) e duração da leitura, para medir o ganho de tempo. */
  tempos?: { enviadoEm?: string; lidoEm?: string; leituraMs?: number };
  _alerts?: Alert[];
  _flags?: Record<string, boolean>;
}

export interface LeituraOriginal {
  campos: Record<string, { valor: string; status: FieldStatus }>;
  regra: string | null;
  parametros: Record<string, string>;
  confianca_extracao: Confianca;
  confianca: Confianca;
  repassado?: boolean;
}

/** Resposta bruta da IA, no formato pedido nas instruções. */
export interface AIOutput {
  legibilidade?: string;
  orientacao?: string;
  tipo_documento?: string;
  resumo?: string;
  confianca_extracao?: string;
  campos?: Record<string, { valor?: unknown; status?: unknown; trecho?: unknown; pagina?: unknown }>;
  enquadramento?: {
    regra?: string;
    justificativa?: string;
    confianca?: string;
    parametros?: Record<string, string>;
    alternativa?: { regra?: string; motivo?: string } | null;
    confirmar?: unknown[];
  };
  alertas?: unknown[];
}

/** Contrato do serviço de leitura (POST /api/ler). */
export interface LerRequest {
  /** Páginas como imagens JPEG em base64, na ordem. No máximo 5. */
  imagens: string[];
  /** Texto por página (camada de texto do PDF ou OCR). */
  paginas: { n: number; texto: string }[];
  totalPaginas: number;
  /** O texto veio de OCR (pode conter erros de leitura). */
  textoDeOCR?: boolean;
  /** Token do Cloudflare Turnstile, quando a proteção estiver ligada. */
  turnstile?: string;
}

export interface LerResponse {
  ok: true;
  resultado: AIOutput;
  modelo: string;
  versaoRegras: string;
  repassado: boolean;
  restantesHoje: number;
  /** Com a venda ligada: "pago" (créditos) ou "teste" (leituras grátis). Sem venda: "livre". */
  plano?: 'pago' | 'teste' | 'livre';
  /** Créditos ou leituras de teste que sobraram. */
  restantes?: number;
}

export interface LerErro { ok: false; codigo: string; mensagem: string; /** Código técnico curto, para diagnóstico. */ detalhe?: string }
