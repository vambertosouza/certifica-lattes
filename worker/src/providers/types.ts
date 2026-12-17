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
  /**
   * @param httpStatus status HTTP devolvido pelo provedor (0 = falha de rede)
   * @param tipo tipo de erro informado pelo provedor (ex.: authentication_error)
   * @param detalhe mensagem curta do provedor; nunca contém dados do documento
   */
  constructor(message: string, readonly httpStatus = 0, readonly tipo = '', readonly detalhe = '') { super(message); }
}
