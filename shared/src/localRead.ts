/**
 * Leitura de certificado no próprio aparelho, por regras (sem IA e sem rede).
 * Só preenche o que está escrito no documento; o que não encontra fica ausente
 * e o que depende de interpretação é marcado como "conferir".
 */
import type { AIOutput } from './types';
import { norm } from './util';

export interface LocalPage { n: number; texto: string }

const MONTHS = 'janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
const DATE = `(?:\\d{1,2}[/.]\\d{1,2}[/.](?:19|20)\\d{2}|\\d{1,2}º?\\s+de\\s+(?:${MONTHS})\\s+de\\s+(?:19|20)\\d{2}|(?:${MONTHS})\\s+de\\s+(?:19|20)\\d{2})`;

type Campo = { valor: string; status: 'confirmado' | 'conferir'; trecho: string; pagina: number };

export function readLocal(pages: LocalPage[], ocr = false): AIOutput {
  const flat = pages.map(p => ({ n: p.n, t: p.texto.replace(/\s+/g, ' ').trim() })).filter(p => p.t);
  const campos: Record<string, Campo> = {};
  const set = (k: string, valor: string, trecho: string, pagina: number, sure = true) => {
    const v = valor.replace(/\s+/g, ' ').replace(/^[\s"“”'‘’:–-]+|[\s"“”'‘’.,;:–-]+$/g, '');
    if (v && !campos[k]) campos[k] = { valor: v, status: sure && !ocr ? 'confirmado' : 'conferir', trecho: trecho.slice(0, 300), pagina };
  };
  const find = (re: RegExp) => { for (const p of flat) { const m = p.t.match(re); if (m) return { m, n: p.n, t: m[0] }; } return null; };
  let r;

  // Nome do evento: "do II Congresso de …", "na VI Semana …".
  if ((r = find(/(?:\b(?:do|da|no|na)\s+)((?:(?:[IVXLl1|]+|\d{1,3}\s?[ºªo°]?)\.?\s+)?(?:Congresso|Semin[aá]rio|Simp[oó]sio|Encontro|Jornada|Semana|F[oó]rum|Webin[aá]r(?:io)?|Feira)\b[^,.;()"“”]{0,110})/u)))
    set('evento', r.m[1].replace(/\s+(realizad[oa]|promovid[oa]|organizad[oa]|ocorrid[oa]|no per[ií]odo|nos? dias?|em \d|de \d|com carga|como)\b.*$/i, ''), r.t, r.n);

  if ((r = find(/(?:[Cc]ertificamos|[Dd]eclaramos|[Cc]ertifica-se|[Dd]eclara-se|[Aa]testamos|CERTIFICAMOS|DECLARAMOS)(?:,?\s+para os devidos fins,?)?\s+que\s+(?:[oa]\s+)?(?:(?:[Ss]r|[Ss]ra)\.?\s+)?(\p{Lu}[\p{L}'-]+(?:\s+(?:(?:d[aeo]s?|e)(?=\s)|\p{Lu}[\p{L}'-]+))+)/u)))
    set('participante', r.m[1].replace(/\s+(participou|concluiu|atuou|ministrou|apresentou|foi|esteve|cursou|integrou|proferiu)\b.*$/i, ''), r.t, r.n);

  if ((r = find(/\b(oficina|minicurso|mini-curso|curso|workshop|palestra|semin[aá]rio|congresso|simp[oó]sio|encontro|jornada|semana|f[oó]rum|webinar|webin[aá]rio|mentoria|banca|treinamento|capacita[cç][aã]o)\b\s*(?:de\s+[\p{L} ]{0,30}?)?[:\s]*["“']([^"”']{4,160})["”']/iu)))
    { set('atividade', r.m[2], r.t, r.n); set('tipo_atividade', r.m[1].replace(/^./, c => c.toUpperCase()), r.t, r.n); }
  else {
    if ((r = find(/["“]([^"”]{6,160})["”]/))) set('atividade', r.m[1], r.t, r.n, false);
    else if ((r = find(/\b(?:curso|oficina|minicurso|workshop|palestra)\s+(?:de\s+|sobre\s+|em\s+)?([\p{Lu}][^,.;]{4,120})/u))) set('atividade', r.m[1], r.t, r.n, false);
    if ((r = find(/\b(oficina|minicurso|curso|workshop|palestra|semin[aá]rio|congresso|simp[oó]sio|mentoria|banca|treinamento|pr[eê]mio)\b/i))) set('tipo_atividade', r.m[1].replace(/^./, c => c.toUpperCase()), r.t, r.n, false);
  }

  const PAPEIS: [RegExp, string][] = [
    [/\b(ministrou|lecionou|como (?:ministrante|instrutora?|professora?|facilitadora?))\b/i, 'Ministrante'], [/\b(proferiu|como palestrante)\b/i, 'Palestrante'],
    [/\b(apresentou)\b/i, 'Apresentador'], [/\b(como mentora?|atuou como mentora?)\b/i, 'Mentor'], [/\b(como avaliadora?|avaliou|banca)\b/i, 'Avaliador'],
    [/\b(comiss[aã]o organizadora|como organizadora?|organizou)\b/i, 'Organizador'], [/\b(premiad[oa]|recebeu o pr[eê]mio|men[cç][aã]o honrosa)\b/i, 'Premiado'],
    [/\b(como ouvinte)\b/i, 'Ouvinte'], [/\b(participou|concluiu|cursou|frequentou|como participante)\b/i, 'Participante'],
  ];
  for (const [re, papel] of PAPEIS) if ((r = find(re))) { set('papel', papel, r.t, r.n); break; }

  if ((r = find(/(?:carga hor[aá]ria(?: total)?(?: de)?|dura[cç][aã]o(?: total)? de|totalizando|com um total de|perfazendo)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:\([^)]*\)\s*)?(horas?(?:[-/ ]aula)?|h\b|hs\b)/i)) || (r = find(/\b(\d+(?:[.,]\d+)?)\s*(horas?(?:[-/ ]aula)?)\b/i)))
    { set('carga_horaria', r.m[1], r.t, r.n); set('carga_horaria_unidade', r.m[2], r.t, r.n); }

  // Emissão: "Cidade, 15 de agosto de 2026" ou "emitido em".
  let emissao = '';
  if ((r = find(new RegExp(`(?:emitid[oa]|expedid[oa])(?:\\s+em)?\\s*:?\\s*(${DATE})`, 'i')))) { emissao = r.m[1]; set('data_emissao', r.m[1], r.t, r.n); }
  else if ((r = find(new RegExp(`\\b[\\p{Lu}][\\p{L}]+(?:\\s[\\p{Lu}d][\\p{L}]+){0,3}(?:\\s*[-/]\\s*[A-Z]{2})?,\\s*(\\d{1,2}º?\\s+de\\s+(?:${MONTHS})\\s+de\\s+(?:19|20)\\d{2})`, 'u')))) { emissao = r.m[1]; set('data_emissao', r.m[1], r.t, r.n, false); }

  if ((r = find(new RegExp(`\\b(?:de|entre|no per[ií]odo de)\\s+(${DATE}|\\d{1,2}|(?:${MONTHS}))\\s+(?:a|at[eé]|e)\\s+(${DATE})`, 'i')))) {
    const fim = r.m[2], ini = /^\d{1,2}$/.test(r.m[1]) ? fim.replace(/^\d{1,2}/, r.m[1]) : /^\p{L}+$/u.test(r.m[1]) ? `${r.m[1]} de ${fim.match(/\d{4}$/)?.[0]}` : r.m[1];
    set('data_inicio', ini, r.t, r.n); set('data_fim', fim, r.t, r.n);
  } else {
    for (const p of flat) {
      const all = [...p.t.matchAll(new RegExp(`(?:\\b(?:em|no dia|realizad[oa] em|ocorrid[oa] em)\\s+)(${DATE})`, 'gi'))].filter(m => !/(emitid|expedid)[oa]\s*$/i.test(p.t.slice(0, m.index)) && m[1] !== emissao);
      if (all[0]) { set('data_inicio', all[0][1], all[0][0], p.n); break; }
    }
  }

  const ORG = '(?:Universidade|Instituto|Faculdade|Centro|Funda[cç][aã]o|Associa[cç][aã]o|Sociedade|Escola|Secretaria|Servi[cç]o|Conselho|Incubadora|SEBRAE|SENAI|SENAC|UFPE|UPE|IFPE)';
  if ((r = find(new RegExp(`(?:promovid[oa]|realizad[oa]|organizad[oa]|ofertad[oa]|oferecid[oa])\\s+(?:pel[oa]s?|por)\\s+(${ORG}[^,.;()]{0,90})`, 'i'))))
    set('instituicao_promotora', r.m[1].replace(/\s+(em|no dia|entre|de \d|com)\b.*$/i, ''), r.t, r.n);
  else if ((r = find(new RegExp(`\\b(${ORG}(?:\\s+(?:d[aeo]s?|e|[\\p{Lu}][\\p{L}]+)){0,8})`, 'u')))) set('instituicao_emissora', r.m[1], r.t, r.n, false);

  if ((r = find(/\b(presencial|on-?line|h[ií]brid[oa]|remot[oa])\b/i))) set('modalidade', /pres/i.test(r.m[1]) ? 'presencial' : /h[ií]b/i.test(r.m[1]) ? 'híbrida' : 'online', r.t, r.n);
  if ((r = find(/(?:c[oó]digo(?: de (?:valida[cç][aã]o|autenticidade|verifica[cç][aã]o))?|autentica[cç][aã]o)\s*:?\s*([A-Z0-9][A-Z0-9.-]{5,40})/i)) && /\d/.test(r.m[1])) set('codigo_validacao', r.m[1], r.t, r.n);
  if ((r = find(/\bhttps?:\/\/[^\s,;]+|\bwww\.[^\s,;]+/i))) set('url_validacao', r.m[0].replace(/[.)]+$/, ''), r.t, r.n, false);

  const papel = campos.papel?.valor || '', tipo = norm(campos.tipo_atividade?.valor);
  let regra = '';
  if (papel === 'Premiado' || tipo === 'premio') regra = 'premios';
  else if (papel === 'Ministrante' && /curso|oficina|workshop|treinamento|capacitacao/.test(tipo)) regra = 'curso_ministrado';
  else if (/Palestrante|Apresentador|Ministrante/.test(papel)) regra = 'apresentacao_trabalho';
  else if (papel === 'Organizador') regra = 'organizacao_eventos';
  else if (papel === 'Avaliador') regra = flat.some(p => /monografia|disserta|tese|trabalho de conclus|\btcc\b|qualifica/i.test(p.t)) ? 'bancas_trabalho' : 'bancas_comissoes';
  else if (papel === 'Mentor') regra = 'assessoria_consultoria';
  else if (/curso|oficina|workshop|treinamento|capacitacao/.test(tipo) && /Participante|^$/.test(papel)) regra = 'formacao_complementar';
  else if (/congresso|seminario|simposio|encontro|jornada|semana|forum|webinar|palestra/.test(tipo)) regra = 'participacao_eventos';

  if (!campos.atividade && campos.evento) campos.atividade = { ...campos.evento, status: 'conferir' };
  const parametros: Record<string, string> = {};
  if (regra === 'formacao_complementar') parametros.nivel_formacao = 'Curso de curta duração';
  if (regra === 'participacao_eventos') {
    const t = norm(campos.evento?.valor || campos.tipo_atividade?.valor);
    const tipoEv = [['congresso', 'Congresso'], ['seminario', 'Seminário'], ['simposio', 'Simpósio'], ['oficina', 'Oficina'], ['encontro', 'Encontro']].find(([k]) => t.includes(k));
    if (tipoEv) parametros.tipo_evento = tipoEv[1];
    if (papel === 'Participante' || papel === 'Ouvinte') parametros.forma_participacao = papel;
  }

  const n = Object.keys(campos).length;
  return {
    legibilidade: !flat.length ? 'ilegivel' : ocr || n < 3 ? 'parcial' : 'boa',
    resumo: flat.length ? 'Lido no seu aparelho, por regras. Compare cada campo com o documento.' : 'Não foi possível reconhecer texto no documento.',
    confianca_extracao: n >= 5 && !ocr ? 'media' : 'baixa',
    campos,
    enquadramento: {
      regra, confianca: regra && campos.papel ? 'media' : 'baixa',
      justificativa: regra ? `Sugestão por regras, a partir do tipo "${campos.tipo_atividade?.valor || 'não identificado'}" e do papel "${papel || 'não identificado'}".` : 'As regras locais não identificaram a seção. Escolha em "Trocar seção".',
      parametros,
    },
    alertas: ocr ? ['O texto veio de reconhecimento de imagem (OCR) e pode conter erros.'] : [],
  };
}
