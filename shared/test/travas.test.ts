import { describe, it, expect } from 'vitest';
import {
  DEMOS, demoAnalysis, DEFAULT_RULESET, recompute, pendencias, buildRows, fieldState, ruleById, newAnalysis,
  type Analysis,
} from '../src';

const rules = DEFAULT_RULESET.regras;
const demo = (i: number) => demoAnalysis(DEMOS[i], 'd' + i);
const textos = (d: Analysis) => recompute(d, rules).alerts.map(a => `${a.nivel}: ${a.texto}`);
const set = (d: Analysis, k: string, valor: string, trecho = '', status: any = 'confirmado') => { d.fields[k] = { valor, trecho, status, pagina: 1 }; };

describe('base de regras versionada', () => {
  it('tem versão 2.0.0, 13 regras e 5 fontes, todas referenciadas', () => {
    expect(DEFAULT_RULESET.versao).toBe('2.0.0');
    expect(rules).toHaveLength(13);
    const ids = new Set(DEFAULT_RULESET.fontes.map(f => f.id));
    for (const r of rules) for (const f of r.fontes) expect(ids.has(f), `${r.id} cita ${f}`).toBe(true);
  });
});

describe('exemplo A: oficina de 3 horas', () => {
  const d = demo(0);
  it('não tem alerta crítico', () => expect(textos(d).filter(t => t.startsWith('critico'))).toEqual([]));
  it('marca a cidade que só aparece junto da data de emissão', () => {
    recompute(d, rules);
    expect(fieldState(d, 'cidade')).toBe('conferir');
    expect(textos(d).some(t => t.includes('local de emissão não comprova'))).toBe(true);
  });
  it('preenche os campos de Formação complementar', () => {
    const rows = buildRows(d, ruleById(rules, 'formacao_complementar'));
    const by = Object.fromEntries(rows.map(r => [r.campo, r]));
    expect(by['Nível'].valor).toBe('Curso de curta duração');
    expect(by['Nível'].st).toBe('interpretacao');
    expect(by['Carga horária (horas)'].valor).toBe('3');
    expect(by['Ano de início'].valor).toBe('2026');
  });
});

describe('exemplo B: mentoria', () => {
  const d = demo(1);
  it('avisa que mentoria não é orientação acadêmica automática', () =>
    expect(textos(d).some(t => t.startsWith('info') && t.includes('mentoria foi analisada pela atividade'))).toBe(true));
  it('não converte horas em meses na duração', () => {
    const rows = buildRows(d, ruleById(rules, 'assessoria_consultoria'));
    const dur = rows.find(r => r.campo === 'Duração total (meses)')!;
    expect(dur.valor).toBe('');
    expect(dur.dica).toContain('20 horas');
  });
  it('traz o que a pessoa precisa confirmar nas pendências', () =>
    expect(pendencias(d, rules).filter(p => p.nivel === 'confirmar')).toHaveLength(2));
});

describe('exemplo C: workshop de embaixadores', () => {
  it('avisa que capacitação não comprova nomeação', () =>
    expect(textos(demo(2)).some(t => t.includes('não comprova, por si só, nomeação'))).toBe(true));
});

describe('exemplo D: unidade de curso', () => {
  const d = demo(3);
  it('avisa que a unidade não é o programa completo', () =>
    expect(textos(d).some(t => t.includes('uma parte de "Noções básicas de cibersegurança"'))).toBe(true));
  it('mantém a unidade no título do Lattes', () => {
    const rows = buildRows(d, ruleById(rules, 'formacao_complementar'));
    expect(rows.find(r => r.campo === 'Nome do curso')!.valor).toBe('E-mail: Intermediário (unidade de Noções básicas de cibersegurança)');
  });
  it('não usa o ano de emissão como ano de realização', () => {
    expect(textos(d).some(t => t.includes('traz só a data de emissão'))).toBe(true);
    const rows = buildRows(d, ruleById(rules, 'formacao_complementar'));
    expect(rows.find(r => r.campo === 'Ano de início')!.valor).toBe('');
  });
  it('não estima carga horária', () => expect(textos(d).some(t => t.includes('Nenhum valor foi estimado'))).toBe(true));
});

describe('exemplo E: foto ilegível', () => {
  const d = demo(4);
  it('dá alerta crítico e pede seção', () => {
    const t = textos(d);
    expect(t.some(x => x.startsWith('critico') && x.includes('ilegível'))).toBe(true);
    expect(t.some(x => x.includes('Nenhuma seção do Lattes foi escolhida'))).toBe(true);
  });
});

describe('travas isoladas', () => {
  const base = () => { const d = newAnalysis('x', 'x.pdf'); d.cls.regra = 'formacao_complementar'; return d; };

  it('data de realização igual à de emissão sem trecho próprio fica para conferência', () => {
    const d = base();
    set(d, 'data_emissao', '15/08/2026', 'Emitido em 15/08/2026');
    set(d, 'data_inicio', '15/08/2026', 'Emitido em 15/08/2026');
    recompute(d, rules);
    expect(fieldState(d, 'data_inicio')).toBe('conferir');
  });

  it('a correção do usuário tira a marcação', () => {
    const d = base();
    set(d, 'data_emissao', '15/08/2026', 'Emitido em 15/08/2026');
    set(d, 'data_inicio', '15/08/2026', '', 'editado');
    recompute(d, rules);
    expect(fieldState(d, 'data_inicio')).toBe('editado');
  });

  it('instituição achada por logotipo fica para conferência', () => {
    const d = base();
    set(d, 'instituicao_promotora', 'Universidade X', 'logotipo da Universidade X no topo');
    recompute(d, rules);
    expect(fieldState(d, 'instituicao_promotora')).toBe('conferir');
  });

  it('quem ministrou não vai para Formação complementar sem alerta crítico', () => {
    const d = base();
    set(d, 'papel', 'Instrutor', 'ministrou o curso como instrutor');
    expect(textos(d).some(t => t.startsWith('critico') && t.includes('de quem ministrou'))).toBe(true);
  });

  it('capacitação em Atuação profissional é alerta crítico', () => {
    const d = base(); d.cls.regra = 'atuacao_profissional';
    set(d, 'tipo_atividade', 'Curso', 'participou do curso');
    expect(textos(d).some(t => t.startsWith('critico') && t.includes('não comprova vínculo'))).toBe(true);
  });

  it('unidade "meses" com trecho em horas fica para conferência', () => {
    const d = base();
    set(d, 'carga_horaria', '40', 'carga horária de 40 horas');
    set(d, 'carga_horaria_unidade', 'meses', 'carga horária de 40 horas');
    recompute(d, rules);
    expect(fieldState(d, 'carga_horaria_unidade')).toBe('conferir');
  });

  it('campo "confirmado" sem trecho é marcado para conferência', () => {
    const d = base();
    set(d, 'atividade', 'Curso X', '');
    recompute(d, rules);
    expect(fieldState(d, 'atividade')).toBe('conferir');
  });
});
