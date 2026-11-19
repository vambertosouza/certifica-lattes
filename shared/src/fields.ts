import type { FieldDef, FieldState, Analysis, FieldValue } from './types';

/** Os 21 campos extraídos de cada documento (iguais aos da versão 1.0). */
export const FIELD_DEFS: FieldDef[] = [
  {
    "k": "participante",
    "l": "Nome do participante",
    "d": "Nome da pessoa certificada (sem CPF ou outros documentos)."
  },
  {
    "k": "atividade",
    "l": "Nome da atividade",
    "d": "Título do curso, oficina, evento, palestra, mentoria etc. Se o certificado for de uma unidade ou módulo, o nome da unidade."
  },
  {
    "k": "tipo_atividade",
    "l": "Tipo de atividade",
    "d": "Ex.: oficina, curso, workshop, palestra, mentoria, banca, prêmio, declaração de vínculo."
  },
  {
    "k": "papel",
    "l": "Papel desempenhado",
    "d": "participante, ouvinte, palestrante, professor/instrutor, mentor, avaliador, organizador, premiado ou outro."
  },
  {
    "k": "evento",
    "l": "Evento ou programa em que ocorreu",
    "d": "Nome do evento, jornada ou programa no qual a atividade aconteceu, se houver."
  },
  {
    "k": "programa_maior",
    "l": "Programa do qual é unidade ou módulo",
    "d": "Só quando o certificado for de uma parte (unidade, módulo, etapa) de um programa maior."
  },
  {
    "k": "instituicao_promotora",
    "l": "Instituição promotora",
    "d": "Quem realizou ou organizou a atividade, segundo o texto."
  },
  {
    "k": "instituicao_emissora",
    "l": "Instituição emissora",
    "d": "Quem emite ou assina o certificado."
  },
  {
    "k": "parceiros",
    "l": "Parceiros e suas funções",
    "d": "Apoio, patrocínio, realização conjunta etc., com a função de cada um."
  },
  {
    "k": "carga_horaria",
    "l": "Carga horária",
    "d": "Só o número, como aparece no documento."
  },
  {
    "k": "carga_horaria_unidade",
    "l": "Unidade da carga horária",
    "d": "horas, dias, semanas, meses... como aparece."
  },
  {
    "k": "data_inicio",
    "l": "Realização: início",
    "d": "Quando a atividade começou ou ocorreu."
  },
  {
    "k": "data_fim",
    "l": "Realização: término",
    "d": "Quando terminou, se houver."
  },
  {
    "k": "data_emissao",
    "l": "Data de emissão",
    "d": "Quando o certificado foi emitido."
  },
  {
    "k": "cidade",
    "l": "Cidade da atividade",
    "d": "Cidade onde a atividade ocorreu (não a cidade de emissão)."
  },
  {
    "k": "estado",
    "l": "Estado",
    "d": "UF onde a atividade ocorreu."
  },
  {
    "k": "pais",
    "l": "País",
    "d": "País onde a atividade ocorreu."
  },
  {
    "k": "modalidade",
    "l": "Modalidade",
    "d": "presencial, online ou híbrida."
  },
  {
    "k": "conteudo",
    "l": "Conteúdo programático",
    "d": "Tópicos listados no documento.",
    "multi": true
  },
  {
    "k": "codigo_validacao",
    "l": "Código de validação",
    "d": "Código de autenticidade."
  },
  {
    "k": "url_validacao",
    "l": "Endereço de validação",
    "d": "Site indicado para validar o certificado."
  }
];

/** Parâmetros de enquadramento que a IA escolhe dentro de cada seção. */
export const PARAMS: Record<string, string> = {
  "nivel_formacao": "Nível na Formação complementar",
  "natureza": "Natureza, nível ou tipo pedido pela seção",
  "tipo_evento": "Tipo de evento",
  "forma_participacao": "Forma de participação"
};

export const ST_LABEL: Record<string, string> = {
  ok: 'Confirmado no documento', confirmado: 'Confirmado no documento', editado: 'Corrigido por você',
  interpretacao: 'Sugestão: confira', conferir: 'Precisa de conferência', ausente: 'Não informado no documento',
};
export const VERIF_LABEL: Record<string, string> = { verificado: 'Seção confirmada em manual', parcial: 'Parcialmente verificado', nao_verificado: 'Não verificado' };
export const VERIF_CLASS: Record<string, string> = { verificado: 'ok', parcial: 'conferir', nao_verificado: 'erro' };
export const NIVEL_LABEL: Record<string, string> = { critico: 'Crítico', alerta: 'Alerta', info: 'Informação', leitura: 'Observação da leitura', confirmar: 'Confirmar', campo: 'Campo' };

const RANK: Record<string, number> = { ok: 0, editado: 1, interpretacao: 2, conferir: 3, ausente: 4 };
/** Entre duas situações, devolve a mais grave. */
export const worst = (a: FieldState, b: FieldState): FieldState => ((RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b);

export const emptyFields = (): Record<string, FieldValue> =>
  Object.fromEntries(FIELD_DEFS.map(f => [f.k, { valor: '', status: 'ausente', trecho: '', pagina: null } as FieldValue]));

/** Análise vazia, pronta para ser preenchida pela leitura ou pelo usuário. */
export function newAnalysis(id: string, name: string): Analysis {
  return {
    id, name, meta: {}, fields: emptyFields(),
    cls: { regra: null, parametros: {}, confirmar: [], alternativa: null, justificativa: '', confianca: '' },
    aiAlerts: [], overrides: {}, complementar: '', reviewed: false,
  };
}
