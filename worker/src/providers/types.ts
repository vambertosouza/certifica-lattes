/**
 * Camada de abstração de IA (RNF12). O Worker só conhece esta interface;
 * trocar de provedor, ou comparar dois no piloto, é trocar o adaptador.
 */
export interface ReadInput {
  /** Instruções fixas (iguais para todo documento). */
  system: string;
  /** Mensagem com o texto do documento. */
  text: string;
  /** Páginas como imagem, em base64. */
  images: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }[];
}

export interface ReadOutput {
  text: string;
  modelo: string;
  tokensEntrada: number;
  tokensSaida: number;
}

export interface AIProvider {
  readonly nome: string;
  read(input: ReadInput, modelo: string, signal?: AbortSignal): Promise<ReadOutput>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly status = 502, readonly retryable = false) { super(message); }
}
