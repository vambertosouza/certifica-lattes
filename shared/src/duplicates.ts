import type { Analysis } from './types';
import { norm, year } from './util';

export interface Duplicate { com: string[]; motivo: string }

const key = (s: string) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Aponta possíveis duplicidades entre documentos (RF13).
 * Critérios: mesmo código de validação; ou mesmo título, mesmo ano e mesma instituição promotora.
 * É só um aviso: a pessoa decide se é o mesmo certificado.
 */
export function findDuplicates(docs: Analysis[]): Map<string, Duplicate> {
  const out = new Map<string, Duplicate>();
  const mark = (a: Analysis, b: Analysis, motivo: string) => {
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const cur = out.get(x.id);
      if (cur) { if (!cur.com.includes(y.id)) cur.com.push(y.id); }
      else out.set(x.id, { com: [y.id], motivo });
    }
  };
  for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) {
    const a = docs[i], b = docs[j];
    const fa = (k: string) => (a.fields[k]?.valor || '').trim(), fb = (k: string) => (b.fields[k]?.valor || '').trim();
    const ca = key(fa('codigo_validacao')), cb = key(fb('codigo_validacao'));
    if (ca && ca.length >= 4 && ca === cb) { mark(a, b, 'mesmo código de validação'); continue; }
    const ta = key(fa('atividade')), tb = key(fb('atividade'));
    const ya = year(fa('data_fim')) || year(fa('data_inicio')) || year(fa('data_emissao'));
    const yb = year(fb('data_fim')) || year(fb('data_inicio')) || year(fb('data_emissao'));
    const ia = key(fa('instituicao_promotora')), ib = key(fb('instituicao_promotora'));
    if (ta && ta === tb && ya && ya === yb && ia === ib) mark(a, b, 'mesmo título, ano e instituição');
  }
  return out;
}
