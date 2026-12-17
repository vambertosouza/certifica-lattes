/** Modelo do guia de cadastro, comum a PDF e DOCX (portado da 1.0.0). */
import type { Analysis, RuleSet } from './types';
import { buildRows, fieldState, pendencias, recompute } from './core';
import { NIVEL_LABEL, ST_LABEL, VERIF_LABEL } from './fields';
import { ruleById } from './rules';
import { clean, fmtDate } from './util';

export const AVISO = 'As sugestões de enquadramento são interpretações apoiadas em manuais do CNPq e de instituições. Não são regras oficiais do CNPq. Confira cada tela antes de salvar.';
export const AVISO_INDEPENDENTE = 'O CertificaR Acadêmico é uma ferramenta independente. Não é serviço oficial do CNPq nem é certificado por ele.';

export interface GuideEntry {
  demo: boolean; titulo: string; ident: [string, string][]; secao: string; justificativa: string;
  confExtr: string; confEnq: string; caminho: string; verif: string; notaVerif: string;
  passos: string[]; rows: [string, string, string][]; complementar: string; pend: string[]; fontes: string[];
  versaoRegras: string; modelo: string;
}

export function guideModel(docs: Analysis[], rs: RuleSet): GuideEntry[] {
  return docs.map(d => {
    recompute(d, rs.regras);
    const rule = ruleById(rs.regras, d.cls.regra);
    if (!rule) throw new Error(`"${d.name}" não tem seção escolhida.`);
    const rows = buildRows(d, rule);
    const fv = (k: string) => { const st = fieldState(d, k); return st === 'ausente' ? 'Não informado no documento' : clean(d.fields[k].valor) + (st === 'conferir' ? ' (precisa de conferência)' : ''); };
    const titulo = d.fields.atividade.valor || d.name;
    const passos = [
      'Acesse a Plataforma Lattes (lattes.cnpq.br), entre com seu login e abra a atualização do currículo.',
      `Abra o caminho: ${rule.caminho.join(' > ')}.${rule.verificacao !== 'verificado' ? ' Este caminho não foi totalmente verificado na tela atual; confira os nomes dos menus.' : ''}`,
      ...rows.map(r => `Preencha "${r.campo}": ${r.valor ? clean(r.valor) : (r.st === 'conferir' ? '[confira no documento]' : '[não informado no documento]')}${r.dica ? ` (${clean(r.dica)})` : ''}`),
      ...(d.complementar && rule.id !== 'outras_informacoes' ? ['Se o formulário tiver campo de informações adicionais, use o texto sugerido na seção 6.'] : []),
      'Resolva as pendências da seção 7 antes de salvar.',
      'Salve o item e confira como ele aparece no currículo.',
    ];
    const f = d.fields;
    return {
      demo: !!d.demo, titulo: clean(titulo),
      ident: [
        ['Atividade', fv('atividade')], ['Tipo', fv('tipo_atividade')], ['Papel', fv('papel')], ['Participante', fv('participante')],
        ['Instituição promotora', fv('instituicao_promotora')], ['Instituição emissora', fv('instituicao_emissora')],
        ['Carga horária', fieldState(d, 'carga_horaria') === 'ausente' ? 'Não informado no documento' : `${fv('carga_horaria')} ${f.carga_horaria_unidade.valor}`.trim()],
        ['Realização', [f.data_inicio.valor, f.data_fim.valor].filter(Boolean).join(' a ') || 'Não informado no documento'],
        ['Emissão', fv('data_emissao')],
        ['Validação', [f.codigo_validacao.valor, f.url_validacao.valor].filter(Boolean).map(clean).join(' · ') || 'Não informado no documento'],
        ['Arquivo', d.name],
      ],
      secao: `${rule.secao} > ${rule.subsecao}`, justificativa: clean(d.cls.justificativa),
      confExtr: d.meta?.confianca_extracao || 'não avaliada',
      confEnq: d.cls.origem === 'usuario' ? 'escolhido por você' : (d.cls.confianca || 'não avaliada'),
      caminho: rule.caminho.join(' > '), verif: VERIF_LABEL[rule.verificacao], notaVerif: rule.nota_verificacao,
      passos, rows: rows.map(r => [r.campo, r.valor ? clean(r.valor) : 'Não informado no documento', ST_LABEL[r.st]]),
      complementar: clean(d.complementar),
      pend: pendencias(d, rs.regras).map(p => `${NIVEL_LABEL[p.nivel]}: ${clean(p.texto)}`),
      fontes: rule.fontes.map(id => rs.fontes.find(s => s.id === id)).filter((s): s is NonNullable<typeof s> => !!s)
        .map(s => `${s.titulo}. ${s.url} (consultado em ${fmtDate(s.conferido)})`),
      versaoRegras: d.versaoRegras || rs.versao, modelo: d.modelo || (d.demo ? 'demonstração' : 'preenchimento manual'),
    };
  });
}
