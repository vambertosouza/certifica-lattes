import { describe, it, expect } from 'vitest';
import { applyAI, newAnalysis, pilotDoc, pilotSummary, toJSON, DEFAULT_RULESET } from '../src';

const rules = DEFAULT_RULESET.regras;
const leitura = {
  confianca_extracao: 'alta',
  campos: {
    atividade: { valor: 'Oficina X', status: 'confirmado', trecho: 'oficina X', pagina: 1 },
    carga_horaria: { valor: '3', status: 'confirmado', trecho: '3 horas', pagina: 1 },
    cidade: { valor: 'Recife', status: 'conferir', trecho: 'Recife, 1 de maio', pagina: 1 },
  },
  enquadramento: { regra: 'formacao_complementar', confianca: 'alta' },
};

function revisado() {
  const d = newAnalysis('a', 'a.pdf');
  d.tempos = { enviadoEm: '2026-11-19T10:00:00.000Z' };
  applyAI(d, leitura, rules, { modelo: 'haiku', versaoRegras: '2.0.0', leituraMs: 8000, repassado: false });
  d.fields.carga_horaria = { ...d.fields.carga_horaria, valor: '4', status: 'editado' };   // corrigido
  d.fields.cidade = { ...d.fields.cidade, valor: '', status: 'editado' };                  // apagado
  d.fields.papel = { valor: 'Participante', status: 'editado', trecho: '', pagina: null }; // omitido pela IA
  d.reviewed = true; d.reviewedAt = '2026-11-19T10:02:00.000Z';
  return d;
}

describe('métricas do piloto', () => {
  it('compara a leitura original com a revisão', () => {
    const p = pilotDoc(revisado())!;
    expect(p.preenchidos).toBe(3); expect(p.mantidos).toBe(1);
    expect(p.corrigidos.sort()).toEqual(['carga_horaria', 'cidade']);
    expect(p.omitidos).toEqual(['papel']);
    expect(p.secaoMantida).toBe(true); expect(p.ateRevisaoS).toBe(120); expect(p.leituraMs).toBe(8000);
  });
  it('ignora documentos não revisados ou sem leitura', () => {
    const d = revisado(); d.reviewed = false;
    expect(pilotDoc(d)).toBeNull(); expect(pilotDoc(newAnalysis('x', 'x'))).toBeNull();
  });
  it('resume em porcentagens', () => {
    const a = pilotDoc(revisado())!, b = { ...a, secaoMantida: false, corrigidos: [], mantidos: 3 };
    const s = pilotSummary([a, b]);
    expect(s.documentos).toBe(2); expect(s.precisaoCampos).toBe(66.7); expect(s.acuraciaSecao).toBe(50);
    expect(s.camposMaisCorrigidos[0]).toEqual(['carga_horaria', 1]);
  });
  it('vai no JSON exportado', () => {
    const j = JSON.parse(toJSON([revisado()], DEFAULT_RULESET, 't'));
    expect(j.analises[0].leitura_original.campos.carga_horaria.valor).toBe('3');
    expect(j.analises[0].piloto.corrigidos).toContain('carga_horaria');
    expect(j.analises[0].tempos.leitura_ms).toBe(8000);
  });
});
