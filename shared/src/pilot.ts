/**
 * Métricas do piloto (item 9 do projeto). A revisão humana é o gabarito:
 * cada campo que a pessoa corrigiu conta como erro da leitura.
 */
import type { Analysis, Rule } from './types';
import { FIELD_DEFS } from './fields';
import { buildRows } from './core';
import { ruleById } from './rules';
import { norm } from './util';

const same = (a: string, b: string) => norm(a).replace(/\s+/g, ' ').trim() === norm(b).replace(/\s+/g, ' ').trim();

export interface PilotDoc {
  /** Campos que a IA preencheu. */
  preenchidos: number;
  /** Preenchidos pela IA e mantidos pelo revisor. */
  mantidos: number;
  /** Preenchidos pela IA e alterados ou apagados pelo revisor. */
  corrigidos: string[];
  /** Deixados vazios pela IA e preenchidos pelo revisor. */
  omitidos: string[];
  /** Campos que a IA marcou para conferência. */
  marcadosConferir: number;
  secaoOriginal: string | null;
  secaoFinal: string | null;
  secaoMantida: boolean;
  repassado: boolean;
  leituraMs: number | null;
  /** Do envio do arquivo até a marcação de revisado, em segundos. */
  ateRevisaoS: number | null;
}

/** Comparação entre a leitura original e a versão revisada. Só faz sentido para documentos revisados. */
export function pilotDoc(d: Analysis): PilotDoc | null {
  const o = d.leituraOriginal; if (!o || !d.reviewed) return null;
  const r: PilotDoc = {
    preenchidos: 0, mantidos: 0, corrigidos: [], omitidos: [], marcadosConferir: 0,
    secaoOriginal: o.regra, secaoFinal: d.cls.regra, secaoMantida: o.regra === d.cls.regra,
    repassado: !!o.repassado, leituraMs: d.tempos?.leituraMs ?? null, ateRevisaoS: null,
  };
  for (const f of FIELD_DEFS) {
    const orig = o.campos[f.k]?.valor || '', fin = d.fields[f.k]?.valor || '';
    if (o.campos[f.k]?.status === 'conferir') r.marcadosConferir++;
    if (orig) { r.preenchidos++; if (same(orig, fin)) r.mantidos++; else r.corrigidos.push(f.k); }
    else if (fin) r.omitidos.push(f.k);
  }
  const t0 = Date.parse(d.tempos?.enviadoEm || ''), t1 = Date.parse(d.reviewedAt || '');
  if (Number.isFinite(t0) && Number.isFinite(t1) && t1 >= t0) r.ateRevisaoS = Math.round((t1 - t0) / 1000);
  return r;
}

export interface PilotSummary {
  documentos: number;
  precisaoCampos: number | null;
  coberturaCampos: number | null;
  acuraciaSecao: number | null;
  taxaRepasse: number | null;
  leituraMediaS: number | null;
  ateRevisaoMedianaS: number | null;
  camposMaisCorrigidos: [string, number][];
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ratio = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

/** Resumo das métricas do piloto, em porcentagem com uma casa. */
export function pilotSummary(docs: PilotDoc[]): PilotSummary {
  const pre = docs.reduce((s, d) => s + d.preenchidos, 0), man = docs.reduce((s, d) => s + d.mantidos, 0);
  const omi = docs.reduce((s, d) => s + d.omitidos.length, 0);
  const cont = new Map<string, number>();
  docs.forEach(d => d.corrigidos.forEach(k => cont.set(k, (cont.get(k) || 0) + 1)));
  const lms = docs.map(d => d.leituraMs).filter((x): x is number => typeof x === 'number');
  return {
    documentos: docs.length,
    precisaoCampos: ratio(man, pre),
    coberturaCampos: ratio(man, man + (pre - man) + omi),
    acuraciaSecao: ratio(docs.filter(d => d.secaoMantida).length, docs.length),
    taxaRepasse: ratio(docs.filter(d => d.repassado).length, docs.length),
    leituraMediaS: lms.length ? Math.round(lms.reduce((a, b) => a + b, 0) / lms.length / 100) / 10 : null,
    ateRevisaoMedianaS: median(docs.map(d => d.ateRevisaoS).filter((x): x is number => x !== null)),
    camposMaisCorrigidos: [...cont.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
  };
}

/** Linhas do Lattes alteradas pelo revisor (indicador de qualidade do preenchimento). */
export const linhasEditadas = (d: Analysis, rules: Rule[]) =>
  buildRows(d, ruleById(rules, d.cls.regra)).filter(r => r.st === 'editado').map(r => r.campo);
