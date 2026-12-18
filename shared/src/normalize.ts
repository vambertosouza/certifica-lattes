import type { AIOutput, Analysis, Classification, DocMeta, FieldValue, Rule } from './types';
import { FIELD_DEFS, PARAMS, emptyFields } from './fields';
import { oneOf } from './util';
import { ruleById } from './rules';
import { suggestComplementar } from './core';

export class InvalidAIOutput extends Error { code = 'invalid_json'; }

/** Lê o JSON devolvido pelo modelo, tolerando cercas de código e texto em volta. */
export function parseAIText(text: string): AIOutput {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new InvalidAIOutput('sem objeto JSON');
  try { return JSON.parse(t.slice(a, b + 1)); } catch { throw new InvalidAIOutput('JSON inválido'); }
}

export interface Normalized { meta: DocMeta; fields: Record<string, FieldValue>; cls: Classification; aiAlerts: string[] }

/** Valida e limpa a resposta da IA. Valores fora das listas viram o padrão mais cauteloso. */
export function normalizeAI(out: AIOutput, rules: Rule[]): Normalized {
  if (!out || typeof out !== 'object' || !out.campos || typeof out.campos !== 'object') throw new InvalidAIOutput('sem campos');
  const meta: DocMeta = {
    legibilidade: oneOf(out.legibilidade, ['boa', 'parcial', 'ilegivel'] as const, 'parcial'),
    orientacao: oneOf(out.orientacao, ['normal', 'girada'] as const, 'normal'),
    tipo_documento: String(out.tipo_documento || ''),
    resumo: String(out.resumo || ''),
    confianca_extracao: oneOf(out.confianca_extracao, ['alta', 'media', 'baixa'] as const, 'baixa'),
  };
  const fields = emptyFields();
  for (const def of FIELD_DEFS) {
    const c = out.campos[def.k]; if (!c || typeof c !== 'object') continue;
    const valor = String(c.valor ?? '').trim();
    let status = oneOf(c.status, ['confirmado', 'conferir', 'ausente'] as const, 'conferir');
    if (!valor && status === 'confirmado') status = 'ausente';
    const pg = Number(c.pagina);
    fields[def.k] = {
      valor,
      status: valor || status === 'conferir' ? status : 'ausente',
      trecho: String(c.trecho || '').slice(0, 300),
      pagina: Number.isFinite(pg) && pg > 0 ? pg : null,
    };
  }
  const e = out.enquadramento || {};
  const regra = ruleById(rules, e.regra) ? e.regra! : null;
  const altRegra = e.alternativa?.regra;
  const alternativa = altRegra && ruleById(rules, altRegra) && altRegra !== regra ? { regra: altRegra, motivo: String(e.alternativa?.motivo || '') } : null;
  const parametros: Record<string, string> = {};
  for (const k of Object.keys(PARAMS)) parametros[k] = String(e.parametros?.[k] || '').trim();
  const cls: Classification = {
    regra, alternativa, parametros, origem: 'leitura',
    justificativa: String(e.justificativa || '') || (regra ? '' : 'A leitura não indicou uma seção da base de regras.'),
    confianca: oneOf(e.confianca, ['alta', 'media', 'baixa'] as const, 'baixa'),
    confirmar: Array.isArray(e.confirmar) ? e.confirmar.map(String).filter(Boolean).slice(0, 8) : [],
  };
  const aiAlerts = Array.isArray(out.alertas) ? out.alertas.map(String).filter(Boolean).slice(0, 10) : [];
  return { meta, fields, cls, aiAlerts };
}

/** Aplica uma leitura normalizada a uma análise, zerando correções anteriores. */
export function applyAI(doc: Analysis, out: AIOutput, rules: Rule[], extra: { modelo?: string; versaoRegras?: string; leituraMs?: number; repassado?: boolean } = {}): Analysis {
  const n = normalizeAI(out, rules);
  doc.meta = n.meta; doc.fields = n.fields; doc.cls = n.cls; doc.aiAlerts = n.aiAlerts;
  doc.overrides = {}; doc.reviewed = false; doc.reviewedAt = undefined; doc.complEdited = false;
  doc.modelo = extra.modelo; doc.versaoRegras = extra.versaoRegras;
  doc.leituraOriginal = {
    campos: Object.fromEntries(Object.entries(n.fields).map(([k, f]) => [k, { valor: f.valor, status: f.status }])),
    regra: n.cls.regra, parametros: { ...n.cls.parametros },
    confianca_extracao: n.meta.confianca_extracao || '', confianca: n.cls.confianca, repassado: extra.repassado,
  };
  doc.tempos = { ...doc.tempos, lidoEm: new Date().toISOString(), leituraMs: extra.leituraMs };
  doc.complementar = suggestComplementar(doc);
  return doc;
}

/** A leitura precisa ser refeita por um modelo maior? */
export function needsEscalation(out: AIOutput, rules: Rule[]): boolean {
  try {
    const n = normalizeAI(out, rules);
    return n.meta.confianca_extracao === 'baixa' || n.cls.confianca === 'baixa' || !n.cls.regra;
  } catch { return true; }
}
