/**
 * Configuração do que ainda depende de decisão do autor.
 * Enquanto um valor for `null` (ou a lista estiver vazia), a tela mostra "em definição"
 * ou esconde o painel. Nunca preencher com dado de exemplo.
 */
export interface Pix { chave: string; titular: string; valorSugerido?: string; avisoFiscal: string }
export interface Patrocinador { nome: string; url: string; logo: string; nivel: 'institucional' | 'apoiador' }
export interface Contadores { certificados: number; curriculos: number; mediaAvaliacoes: number; avaliacoes: number; desde: string }

export const PIX: Pix | null = null;
export const PATROCINADORES: Patrocinador[] = [];
/** Só exibir com contadores reais e agregados vindos de um serviço. Hoje não há esse serviço. */
export const CONTADORES: Contadores | null = null;
export const CONTATO_URL = 'https://vambertosouza.pages.dev/sobre/#contato';
