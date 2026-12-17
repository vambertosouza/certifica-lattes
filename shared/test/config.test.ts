import { describe, expect, it } from 'vitest';
import { CONTADORES, PATROCINADORES, PIX } from '../../app/src/config';

describe('produção sem dados fictícios', () => {
  it('sem chave Pix, patrocinador ou contador até o autor definir', () => {
    expect(PIX).toBeNull();
    expect(PATROCINADORES).toEqual([]);
    expect(CONTADORES).toBeNull();
  });
});
