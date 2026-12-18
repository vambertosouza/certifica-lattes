/** Cadastro de interesse em eventos: áreas aceitas e sugestão de área, feita no próprio aparelho. */
export const AREAS = { administracao: 'Administração', contabeis: 'Contábeis', economia: 'Economia', outra: 'Outra' } as const;
export type AreaId = keyof typeof AREAS;
export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;
/** Mude junto com o texto da política: o cadastro guarda qual versão a pessoa aceitou. */
export const POLITICA_VERSAO = '2026-12-17';

export const areasValidas = (v: unknown): AreaId[] =>
  Array.isArray(v) ? [...new Set(v.filter((a): a is AreaId => typeof a === 'string' && Object.hasOwn(AREAS, a)))] : [];
export const ufValida = (v: unknown): string => (UFS as readonly string[]).includes(String(v)) ? String(v) : '';

const TERMOS: [Exclude<AreaId, 'outra'>, RegExp][] = [
  ['contabeis', /\b(contab\w*|contador\w*|auditoria|controladoria|pericia contabil|tributari\w*)\b/g],
  ['economia', /\b(economia|economic[oa]s?|economista\w*|econometria|macroeconomia|microeconomia)\b/g],
  ['administracao', /\b(administracao de empresas|administracao publica|curso de administracao|administrador\w*|gestao|marketing|empreendedorismo|logistica|recursos humanos)\b/g],
];

/** Sugestão por palavras-chave. A pessoa sempre confirma; sem indício claro, não sugere nada. */
export function sugerirArea(textos: string[]): Exclude<AreaId, 'outra'> | null {
  const t = textos.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let melhor: Exclude<AreaId, 'outra'> | null = null, n = 0;
  for (const [area, re] of TERMOS) { const c = t.match(re)?.length || 0; if (c > n) { melhor = area; n = c; } }
  return melhor;
}
