import { describe, expect, it } from 'vitest';
import { DEFAULT_RULESET, buildRows, newAnalysis, pendencias, type Analysis } from '../src/index';

const regra = DEFAULT_RULESET.regras.find(r => r.campos.some(c => c.valor === '{evento}{atividade_se_sem_evento}'))!;
function analise(campos: Record<string, [valor: string, status: 'confirmado' | 'conferir' | 'ausente']>): Analysis {
  const d = newAnalysis('x', 'certificado.pdf');
  d.cls.regra = regra.id;
  for (const [k, [valor, status]] of Object.entries(campos)) d.fields[k] = { valor, status, trecho: valor, pagina: 1 };
  return d;
}
const nome = (d: Analysis) => buildRows(d, regra).find(r => r.campo === 'Nome do evento')!;
const avisos = (d: Analysis) => pendencias(d, DEFAULT_RULESET.regras).filter(p => p.texto.startsWith('"Nome do evento"'));

describe('Nome do evento no guia', () => {
  it('sem evento, usa a atividade como sugestão e não diz "não informado"', () => {
    const d = analise({ atividade: ['II Seminário Exemplo', 'confirmado'] });
    expect(nome(d)).toMatchObject({ valor: 'II Seminário Exemplo', st: 'interpretacao' });
    expect(avisos(d)).toEqual([]);
  });
  it('com evento lido, continua confirmado', () => {
    const d = analise({ atividade: ['Palestra Exemplo', 'confirmado'], evento: ['Semana Exemplo', 'confirmado'] });
    expect(nome(d)).toMatchObject({ valor: 'Semana Exemplo', st: 'ok' });
  });
  it('sem evento e sem atividade, continua não informado', () => {
    const d = analise({});
    expect(nome(d)).toMatchObject({ valor: '', st: 'ausente' });
    expect(avisos(d)).toHaveLength(1);
  });
  it('atividade ou evento duvidoso continua pedindo conferência', () => {
    expect(nome(analise({ atividade: ['II Seminário Exemplo', 'conferir'] })).st).toBe('conferir');
    expect(nome(analise({ atividade: ['II Seminário Exemplo', 'confirmado'], evento: ['', 'conferir'] })).st).toBe('conferir');
  });
});
