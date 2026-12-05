/** Exportação em JSON e CSV (RF16). CPF é removido de tudo que sai. */
import type { Analysis, RuleSet } from './types';
import { FIELD_DEFS } from './fields';
import { buildRows, fieldState, recompute } from './core';
import { ruleById } from './rules';
import { clean } from './util';
import { pilotDoc, linhasEditadas } from './pilot';

export const JSON_SCHEMA_VERSION = '1';

/** Registro de uma análise no formato do item 6.3 do documento de arquitetura. */
export function analysisRecord(d: Analysis, rs: RuleSet, appVersion: string) {
  recompute(d, rs.regras);
  const rule = ruleById(rs.regras, d.cls.regra);
  return {
    id: d.id,
    arquivo: d.name,
    demonstracao: !!d.demo,
    tipo_documento: d.meta.tipo_documento || '',
    resumo: clean(d.meta.resumo),
    legibilidade: d.meta.legibilidade || '',
    confianca_extracao: d.meta.confianca_extracao || '',
    campos: Object.fromEntries(FIELD_DEFS.map(f => {
      const x = d.fields[f.k];
      return [f.k, { valor: clean(x.valor), situacao: fieldState(d, f.k), trecho: clean(x.trecho), pagina: x.pagina }];
    })),
    enquadramento: {
      regra: d.cls.regra,
      secao: rule ? `${rule.secao} > ${rule.subsecao}` : '',
      caminho: rule?.caminho || [],
      justificativa: clean(d.cls.justificativa),
      confianca: d.cls.origem === 'usuario' ? 'escolhido pelo usuário' : d.cls.confianca,
      parametros: d.cls.parametros,
      alternativa: d.cls.alternativa,
      campos_lattes: buildRows(d, rule).map(r => ({ campo: r.campo, valor: clean(r.valor), situacao: r.st })),
    },
    texto_complementar: clean(d.complementar),
    versao_regras: d.versaoRegras || rs.versao,
    modelo: d.modelo || (d.demo ? 'demonstracao' : 'manual'),
    revisao: { revisado: d.reviewed, data: d.reviewedAt || null },
    tempos: { enviado_em: d.tempos?.enviadoEm || null, lido_em: d.tempos?.lidoEm || null, leitura_ms: d.tempos?.leituraMs ?? null },
    leitura_original: d.leituraOriginal ? {
      ...d.leituraOriginal,
      campos: Object.fromEntries(Object.entries(d.leituraOriginal.campos).map(([k, v]) => [k, { ...v, valor: clean(v.valor) }])),
    } : null,
    piloto: (() => { const p = pilotDoc(d); return p ? { ...p, linhas_lattes_editadas: linhasEditadas(d, rs.regras) } : null; })(),
    versao_app: appVersion,
  };
}

export function toJSON(docs: Analysis[], rs: RuleSet, appVersion: string, geradoEm = new Date()): string {
  return JSON.stringify({
    formato: 'certifica-lattes-analises', versao_formato: JSON_SCHEMA_VERSION,
    gerado_em: geradoEm.toISOString(), versao_app: appVersion, versao_regras: rs.versao,
    aviso: 'Ferramenta independente; não é serviço oficial do CNPq.',
    analises: docs.map(d => analysisRecord(d, rs, appVersion)),
  }, null, 2);
}

const CSV_COLS: [string, (d: Analysis, rs: RuleSet) => string][] = [
  ['arquivo', d => d.name],
  ...FIELD_DEFS.map(f => [f.l, (d: Analysis) => d.fields[f.k].valor] as [string, (d: Analysis) => string]),
  ['Seção do Lattes', (d, rs) => { const r = ruleById(rs.regras, d.cls.regra); return r ? `${r.secao} > ${r.subsecao}` : ''; }],
  ['Caminho', (d, rs) => ruleById(rs.regras, d.cls.regra)?.caminho.join(' > ') || ''],
  ['Confiança do enquadramento', d => d.cls.origem === 'usuario' ? 'escolhido pelo usuário' : d.cls.confianca],
  ['Texto complementar', d => d.complementar],
  ['Revisado', d => d.reviewed ? 'sim' : 'não'],
  ['Versão das regras', (d, rs) => d.versaoRegras || rs.versao],
  ['Modelo de IA', d => d.modelo || (d.demo ? 'demonstração' : 'manual')],
];

/** Impede que o Excel trate como fórmula um texto vindo do documento. */
const semFormula = (s: string) => (/^\s*[=+\-@]/.test(s) ? `'${s}` : s);
const cell = (s: string) => `"${semFormula(clean(s).replace(/\r?\n/g, ' ')).replace(/"/g, '""')}"`;

/** CSV separado por ponto e vírgula, com BOM, para abrir direto no Excel em português. */
export function toCSV(docs: Analysis[], rs: RuleSet): string {
  const head = CSV_COLS.map(c => cell(c[0])).join(';');
  const body = docs.map(d => CSV_COLS.map(c => cell(c[1](d, rs) || '')).join(';'));
  return '﻿' + [head, ...body].join('\r\n') + '\r\n';
}
