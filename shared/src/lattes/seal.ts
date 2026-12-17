import type { Curriculo } from './types';

export interface SealState {
  /** O usuário marcou que conferiu os dados importados com o Lattes dele. */
  conferido: boolean;
  /** Algum dado do currículo foi digitado ou alterado à mão depois da importação. */
  editado: boolean;
}

/** Selo "Conferido com o Lattes": só com dados importados do Lattes, conferidos e sem alteração manual. */
export const canSeal = (cv: Curriculo | null, s: SealState): boolean =>
  !!cv && (cv.fonte === 'xml' || cv.fonte === 'pdf') && s.conferido && !s.editado;
