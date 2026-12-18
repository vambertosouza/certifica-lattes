/** Modelo único do currículo, vindo do XML, do PDF ou do preenchimento manual. */
export type Sec =
  | 'formacao' | 'complementar' | 'atuacao' | 'projeto' | 'idioma' | 'premio'
  | 'artigo' | 'livro' | 'capitulo' | 'anais' | 'apresentacao' | 'curso_ministrado' | 'tecnica'
  | 'orientacao' | 'orientacao_andamento' | 'banca' | 'evento' | 'organizacao' | 'area';

export interface Item {
  sec: Sec;
  titulo: string;
  /** Nível, natureza ou papel (ex.: Mestrado, Palestra, Professor). */
  tipo?: string;
  ano?: number;
  mesInicio?: number;
  anoInicio?: number;
  mesFim?: number;
  anoFim?: number;
  situacao?: string;
  instituicao?: string;
  veiculo?: string;
  doi?: string;
  isbn?: string;
  issn?: string;
  horas?: string;
  nivel?: string;
  pessoa?: string;
  autores?: string;
}

export interface Contato { email?: string; telefone?: string; cidade?: string }

export interface Curriculo {
  fonte: 'xml' | 'pdf' | 'manual';
  nome: string;
  resumo: string;
  contato: Contato;
  lattesId?: string;
  orcid?: string;
  /** Data da última atualização no Lattes (AAAA-MM-DD). */
  atualizado?: string;
  itens: Item[];
}

export const emptyCurriculo = (fonte: Curriculo['fonte'] = 'manual'): Curriculo =>
  ({ fonte, nome: '', resumo: '', contato: {}, itens: [] });

export const SEC_LABEL: Record<Sec, string> = {
  formacao: 'Formação acadêmica/titulação', complementar: 'Formação complementar', atuacao: 'Atuação profissional',
  projeto: 'Projetos', idioma: 'Idiomas', premio: 'Prêmios e títulos', artigo: 'Artigos completos publicados em periódicos',
  livro: 'Livros publicados/organizados', capitulo: 'Capítulos de livros publicados', anais: 'Trabalhos publicados em anais de eventos',
  apresentacao: 'Apresentações de trabalho', curso_ministrado: 'Cursos de curta duração ministrados', tecnica: 'Produção técnica',
  orientacao: 'Orientações concluídas', orientacao_andamento: 'Orientações em andamento', banca: 'Participação em bancas',
  evento: 'Participação em eventos', organizacao: 'Organização de eventos', area: 'Áreas de atuação',
};
