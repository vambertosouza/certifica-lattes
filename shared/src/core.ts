/**
 * Travas de proteção e montagem dos campos do Lattes.
 * Lógica portada da versão 1.0.0 sem mudança de comportamento; agora pura e testável.
 */
import type { Alert, AlertLevel, Analysis, FieldState, Rule } from './types';
import { FIELD_DEFS, PARAMS, worst } from './fields';
import { norm, year } from './util';
import { ruleById } from './rules';

export interface GuardResult { alerts: Alert[]; flags: Record<string, boolean> }

/** Regras de proteção: apontam o que a leitura não pode afirmar sozinha. */
export function guard(doc: Analysis, rules: Rule[]): GuardResult {
  const F = doc.fields, alerts: Alert[] = [], flags: Record<string, boolean> = {};
  const v = (k: string) => (F[k]?.valor || '').trim(), st = (k: string) => F[k]?.status, ed = (k: string) => st(k) === 'editado';
  const add = (nivel: AlertLevel, texto: string) => { if (!alerts.some(a => a.texto === texto)) alerts.push({ nivel, texto }); };
  const flag = (k: string, msg?: string, nivel: AlertLevel = 'alerta') => { if (!ed(k)) flags[k] = true; if (msg) add(nivel, msg); };
  const rule = ruleById(rules, doc.cls?.regra);
  const leg = doc.meta?.legibilidade;

  if (leg === 'ilegivel') {
    FIELD_DEFS.forEach(f => { if (v(f.k)) flag(f.k); });
    add('critico', 'O documento está ilegível ou não pôde ser lido com segurança. Confira cada campo no original ou envie uma imagem mais nítida.');
  } else if (leg === 'parcial') add('alerta', 'Parte do documento não pôde ser lida com segurança. Confira os campos marcados.');
  if (doc.meta?.orientacao === 'girada') add('info', 'A leitura indicou que a imagem está girada. Se houver erros, use "Girar" e analise de novo.');

  let semTrecho = 0;
  FIELD_DEFS.forEach(f => { if (st(f.k) === 'confirmado' && v(f.k) && !(F[f.k].trecho || '').trim()) { flags[f.k] = true; semTrecho++; } });
  if (semTrecho) add('alerta', `${semTrecho} campo(s) vieram sem trecho do documento que os sustente e foram marcados para conferência.`);

  // Datas: emissão não é realização.
  const em = v('data_emissao');
  if (em) for (const k of ['data_inicio', 'data_fim']) {
    if (v(k) && !ed(k) && v(k).replace(/\s/g, '') === em.replace(/\s/g, '')) {
      const t = norm(F[k].trecho), te = norm(F.data_emissao.trecho);
      if (!t || t === te || /emit|emiss|expedi/.test(t)) flag(k, 'A data de realização é igual à data de emissão e o trecho não mostra quando a atividade ocorreu. A data de emissão não é usada automaticamente como data de realização.');
    }
  }
  if (!v('data_inicio') && !v('data_fim') && em) add('alerta', 'O documento traz só a data de emissão. A data e o ano de realização ficaram pendentes; o ano de emissão não foi usado no lugar deles.');

  // Carga horária: nada é estimado nem convertido.
  const ch = v('carga_horaria'), un = norm(v('carga_horaria_unidade'));
  if (!ch) add('alerta', 'Carga horária não informada no documento. Nenhum valor foi estimado.');
  else {
    if (!/^\d+([.,]\d+)?$/.test(ch.replace(/\s/g, ''))) flag('carga_horaria', 'A carga horária não é um número simples. Confira no documento.');
    if (!un) flag('carga_horaria_unidade', 'A unidade da carga horária não foi identificada.');
    else if (!/^(h\b|hs\b|hr|hora|h\/a|h\.)/.test(un)) add('alerta', `A carga horária está em "${v('carga_horaria_unidade')}". Seções que pedem horas devem receber horas; o app não converte unidades.`);
    if (/mes/.test(un) && /hora|\d\s*h\b/.test(norm(F.carga_horaria?.trecho))) flag('carga_horaria_unidade', 'A unidade "meses" não bate com o trecho, que fala em horas.');
  }

  // Unidade ou módulo não é o programa inteiro.
  const parte = v('programa_maior'), tit = v('atividade');
  if (parte || /\b(unidade|modulo|etapa)\b/.test(norm(tit))) add('alerta', `O certificado comprova ${parte ? `uma parte de "${parte}"` : 'uma unidade ou módulo'}, não a conclusão do programa completo. O título sugerido mantém a unidade identificada.`);

  // Capacitação para uma função não é nomeação.
  const blob = norm([tit, v('tipo_atividade'), v('conteudo'), v('evento')].join(' '));
  if (/embaixador|multiplicador|formacao inicial|capacitacao para|habilitacao para|formacao de (agentes|instrutores|tutores|mentores|embaixadores)/.test(blob) && !/nomead|designad|portaria/.test(blob))
    add('alerta', 'Este documento comprova a participação em uma capacitação. Ele não comprova, por si só, nomeação nem atuação na função mencionada.');

  // Papel x seção.
  const papel = norm(v('papel'));
  if (rule) {
    if (rule.id === 'curso_ministrado' && /participante|ouvinte|aluno|cursista|discente/.test(papel)) add('critico', 'O papel indicado é de participante, mas a seção escolhida é para cursos ministrados.');
    if (rule.id === 'formacao_complementar' && /professor|instrutor|ministrante|palestrante|facilitador|docente/.test(papel)) add('critico', 'O papel indicado é de quem ministrou. Formação complementar é para cursos frequentados como aluno.');
    if (rule.id === 'apresentacao_trabalho' && /ouvinte/.test(papel)) add('critico', 'O papel indicado é de ouvinte; Apresentação de trabalho é para quem apresentou.');
    if (rule.id === 'orientacoes_outra' && /mentor/.test(papel)) add('alerta', 'Orientações no Lattes se referem a orientação acadêmica formal. Uma mentoria só cabe aqui se houver orientando e trabalho acadêmico identificados.');
    if (rule.id === 'atuacao_profissional' && /capacita|curso|oficina|workshop|treinamento/.test(norm(v('tipo_atividade')))) add('critico', 'Uma capacitação não comprova vínculo nem exercício de função. Revise a seção.');
    if (rule.verificacao !== 'verificado') add('info', `Caminho ${rule.verificacao === 'parcial' ? 'parcialmente verificado' : 'não verificado'}: confira os nomes na tela do Lattes. ${rule.nota_verificacao || ''}`);
  } else add('alerta', 'Nenhuma seção do Lattes foi escolhida. Selecione uma em "Revisar enquadramento".');
  if (/mentor/.test(papel)) add('info', 'A mentoria foi analisada pela atividade descrita, não como orientação acadêmica automática. Confirme o que foi feito, a carga e o período.');

  // Cidade de emissão não é local da atividade.
  const ct = F.cidade?.trecho || '';
  if (v('cidade') && !ed('cidade') && ((em && ct.includes(em)) || /emit|emiss|expedi/.test(norm(ct)) || /,\s*\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}/i.test(ct)))
    flag('cidade', 'A cidade aparece junto à data de emissão. O local de emissão não comprova onde a atividade ocorreu.');

  // Logotipo não comprova quem organizou.
  if (v('instituicao_promotora') && !ed('instituicao_promotora') && /logo|logotipo|marca/.test(norm(F.instituicao_promotora.trecho)))
    flag('instituicao_promotora', 'A instituição promotora foi identificada por logotipo. Logotipos não comprovam quem organizou a atividade.');

  (doc.aiAlerts || []).forEach(t => add('leitura', t));
  return { alerts, flags };
}

/** Recalcula alertas e marcações (e o texto complementar, se o usuário não o editou). */
export function recompute(doc: Analysis, rules: Rule[]): GuardResult {
  if (!doc.complEdited) doc.complementar = suggestComplementar(doc);
  const g = guard(doc, rules); doc._alerts = g.alerts; doc._flags = g.flags; return g;
}

export function fieldState(doc: Analysis, k: string): FieldState {
  const f = doc.fields[k]; if (!f) return 'ausente';
  if (f.status === 'editado') return f.valor.trim() ? 'editado' : 'ausente';
  if (!f.valor.trim()) return f.status === 'conferir' ? 'conferir' : 'ausente';
  if (doc._flags?.[k] || f.status === 'conferir') return 'conferir';
  return 'ok';
}

interface VarResult { v: string; st: FieldState; skip?: boolean }

export function varValue(doc: Analysis, key: string): VarResult {
  const fv = (k: string) => (doc.fields[k]?.valor || '').trim(), fs = (k: string) => fieldState(doc, k);
  switch (key) {
    case 'ano_inicio': { const y = year(fv('data_inicio')); return { v: y, st: y ? fs('data_inicio') : 'ausente' }; }
    case 'ano_fim': case 'ano': {
      const yf = year(fv('data_fim')), yi = year(fv('data_inicio'));
      if (yf) return { v: yf, st: fs('data_fim') }; if (yi) return { v: yi, st: fs('data_inicio') }; return { v: '', st: 'ausente' };
    }
    case 'carga_horas': {
      const n = fv('carga_horaria'), u = norm(fv('carga_horaria_unidade'));
      if (!n) return { v: '', st: 'ausente' }; if (!u) return { v: n, st: 'conferir' };
      if (/^(h\b|hs\b|hr|hora|h\/a|h\.)/.test(u)) return { v: n, st: worst(fs('carga_horaria'), fs('carga_horaria_unidade')) };
      return { v: '', st: 'conferir' };
    }
    case 'titulo_lattes': {
      const a = fv('atividade'), p = fv('programa_maior'); if (!a) return { v: '', st: 'ausente' };
      return p ? { v: `${a} (unidade de ${p})`, st: worst(fs('atividade'), fs('programa_maior')) } : { v: a, st: fs('atividade') };
    }
    case 'atividade_se_sem_evento':
      return fv('evento') ? { v: '', st: 'ok', skip: true } : { v: fv('atividade'), st: fv('atividade') ? worst(fs('atividade'), 'interpretacao') : 'ausente' };
    case 'texto_complementar': return { v: doc.complementar || '', st: doc.complementar ? 'interpretacao' : 'ausente' };
  }
  if (PARAMS[key]) { const v = (doc.cls?.parametros?.[key] || '').trim(); return { v, st: v ? 'interpretacao' : 'ausente' }; }
  if (doc.fields[key]) return { v: fv(key), st: fs(key) };
  return { v: '', st: 'ausente' };
}

export function fillTemplate(doc: Analysis, tpl: string): { v: string; st: FieldState } {
  const vars = [...String(tpl).matchAll(/\{(\w+)\}/g)].map(m => m[1]);
  if (!vars.length) return { v: tpl, st: String(tpl).trim() ? 'interpretacao' : 'ausente' };
  let st = 'ok' as FieldState, any = false;
  const v = String(tpl).replace(/\{(\w+)\}/g, (_, k) => {
    const r = varValue(doc, k); if (r.skip) return '';
    // Evento ausente, mas a atividade entra no lugar: a situação é a da atividade, não "não informado".
    if (k === 'evento' && r.st === 'ausente' && vars.includes('atividade_se_sem_evento')) return '';
    if (r.v) { any = true; st = worst(st, r.st); } else st = worst(st, r.st === 'conferir' ? 'conferir' : 'ausente');
    return r.v;
  }).replace(/^[\s\-–,;]+|[\s\-–,;]+$/g, '').trim();
  if (!any) return { v: '', st: st === 'conferir' ? 'conferir' : 'ausente' };
  return { v, st };
}

export const fillText = (doc: Analysis, s: string): string => String(s || '').replace(/\{(\w+)\}/g, (_, k) => varValue(doc, k).v || 'não informado');

export interface Row { campo: string; valor: string; st: FieldState; dica: string }

/** Campos do formulário do Lattes para a regra escolhida, já preenchidos. */
export function buildRows(doc: Analysis, rule: Rule | null): Row[] {
  if (!rule) return [];
  const ov = doc.overrides?.[rule.id] || {};
  return rule.campos.map(c => {
    const r = Object.prototype.hasOwnProperty.call(ov, c.nome)
      ? { v: ov[c.nome], st: (ov[c.nome].trim() ? 'editado' : 'ausente') as FieldState }
      : fillTemplate(doc, c.valor);
    return { campo: c.nome, valor: r.v, st: r.st, dica: fillText(doc, c.dica) };
  });
}

export function pendencias(doc: Analysis, rules: Rule[]): Alert[] {
  recompute(doc, rules);
  const rule = ruleById(rules, doc.cls?.regra), out: Alert[] = [...(doc._alerts || [])];
  (doc.cls?.confirmar || []).forEach(t => { if (!out.some(a => a.texto === t)) out.push({ nivel: 'confirmar', texto: t }); });
  buildRows(doc, rule).forEach(r => {
    if (r.st === 'ausente') out.push({ nivel: 'campo', texto: `"${r.campo}": não informado no documento. Preencha com base em outra comprovação ou deixe em branco.` });
    else if (r.st === 'conferir') out.push({ nivel: 'campo', texto: `"${r.campo}": precisa de conferência no documento original.` });
  });
  return out;
}

/** Texto para "informações complementares", montado só com campos encontrados. */
export function suggestComplementar(doc: Analysis): string {
  const fv = (k: string) => { const f = doc.fields[k]; return f && f.valor.trim() && f.status !== 'ausente' ? f.valor.trim() : ''; };
  const p: string[] = [];
  if (fv('atividade')) p.push(`${(fv('tipo_atividade') || 'Atividade').replace(/^./, c => c.toUpperCase())}: ${fv('atividade')}${fv('programa_maior') ? ` (unidade de ${fv('programa_maior')})` : ''}.`);
  if (fv('papel')) p.push(`Papel: ${fv('papel')}.`);
  if (fv('evento')) p.push(`Realizada no âmbito de ${fv('evento')}.`);
  if (fv('instituicao_promotora')) p.push(`Promoção: ${fv('instituicao_promotora')}.`);
  if (fv('parceiros')) p.push(`Parceiros: ${fv('parceiros')}.`);
  if (fv('carga_horaria')) p.push(`Carga horária: ${fv('carga_horaria')} ${fv('carga_horaria_unidade')}.`.replace(/\s+\./, '.'));
  if (fv('data_inicio')) p.push(fv('data_fim') && fv('data_fim') !== fv('data_inicio') ? `Período: ${fv('data_inicio')} a ${fv('data_fim')}.` : `Data: ${fv('data_inicio')}.`);
  if (fv('modalidade')) p.push(`Modalidade: ${fv('modalidade')}.`);
  if (fv('codigo_validacao')) p.push(`Código de validação: ${fv('codigo_validacao')}.`);
  return p.join(' ').slice(0, 2000);
}
