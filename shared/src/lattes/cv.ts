/** Montagem do currículo gerado: um modelo de blocos comum à tela, ao PDF e ao DOCX. */
import type { Curriculo, Item, Sec } from './types';

export type ModelId = 'acad' | 'ingles' | 'cron' | 'func' | 'misto' | 'info';
export const MODELS: Record<ModelId, { nome: string; desc: string; grupo: 'Acadêmico' | 'Profissional' }> = {
  acad: { nome: 'Acadêmico', desc: 'Padrão para editais e bancas', grupo: 'Acadêmico' },
  ingles: { nome: 'Academic CV', desc: 'Títulos das seções em inglês', grupo: 'Acadêmico' },
  cron: { nome: 'Cronológico', desc: 'Experiências da mais recente à mais antiga', grupo: 'Profissional' },
  func: { nome: 'Funcional', desc: 'Organizado por competências', grupo: 'Profissional' },
  misto: { nome: 'Misto', desc: 'Competências e histórico', grupo: 'Profissional' },
  info: { nome: 'Infográfico', desc: 'Com produção por ano em barras', grupo: 'Profissional' },
};

export type BlockId = 'resumo' | 'competencias' | 'formacao' | 'atuacao' | 'artigos' | 'producao' | 'projetos' | 'orientacoes' | 'bancas' | 'eventos' | 'complementar' | 'premios' | 'idiomas' | 'grafico';

export const ORDERS: Record<ModelId, BlockId[]> = {
  acad: ['resumo', 'formacao', 'atuacao', 'artigos', 'producao', 'projetos', 'orientacoes', 'bancas', 'eventos', 'complementar', 'premios', 'idiomas'],
  ingles: ['resumo', 'formacao', 'atuacao', 'artigos', 'producao', 'projetos', 'orientacoes', 'bancas', 'eventos', 'complementar', 'premios', 'idiomas'],
  cron: ['resumo', 'atuacao', 'formacao', 'projetos', 'complementar', 'premios', 'idiomas'],
  func: ['resumo', 'competencias', 'atuacao', 'formacao', 'idiomas'],
  misto: ['resumo', 'competencias', 'atuacao', 'formacao', 'artigos', 'idiomas'],
  info: ['resumo', 'competencias', 'grafico', 'atuacao', 'formacao', 'premios', 'idiomas'],
};

export const TITLES: Record<'pt' | 'en', Record<BlockId, string>> = {
  pt: { resumo: 'Perfil', competencias: 'Competências', formacao: 'Formação', atuacao: 'Atuação profissional', artigos: 'Artigos publicados', producao: 'Outras produções', projetos: 'Projetos', orientacoes: 'Orientações', bancas: 'Bancas', eventos: 'Eventos', complementar: 'Formação complementar', premios: 'Prêmios e distinções', idiomas: 'Idiomas', grafico: 'Produção por ano' },
  en: { resumo: 'Profile', competencias: 'Core skills', formacao: 'Education', atuacao: 'Professional experience', artigos: 'Journal articles', producao: 'Other outputs', projetos: 'Projects', orientacoes: 'Supervision', bancas: 'Examination committees', eventos: 'Events', complementar: 'Additional training', premios: 'Awards', idiomas: 'Languages', grafico: 'Output per year' },
};

export interface Entry { quando?: string; titulo: string; detalhe?: string }
export interface Block { id: BlockId; titulo: string; texto?: string; entradas?: Entry[]; barras?: [string, number][] }

export interface CVOptions {
  modelo: ModelId;
  idioma: 'pt' | 'en';
  /** Últimos N anos; 0 = tudo. */
  periodo: number;
  ordem: BlockId[];
  ocultas: BlockId[];
  contato: boolean;
  resumo: boolean;
  /** Competências digitadas pelo usuário, uma por linha; vazio = áreas de atuação do Lattes. */
  competencias: string;
  anoAtual?: number;
}

const SECS: Partial<Record<BlockId, Sec[]>> = {
  formacao: ['formacao'], atuacao: ['atuacao'], artigos: ['artigo'], producao: ['livro', 'capitulo', 'anais', 'apresentacao', 'curso_ministrado', 'tecnica'],
  projetos: ['projeto'], orientacoes: ['orientacao', 'orientacao_andamento'], bancas: ['banca'], eventos: ['evento', 'organizacao'],
  complementar: ['complementar'], premios: ['premio'], idiomas: ['idioma'],
};

const endYear = (i: Item) => (/andamento/i.test(i.situacao || '') || (i.sec === 'atuacao' && !i.anoFim) ? 9999 : i.ano ?? i.anoFim ?? i.anoInicio ?? 0);

export function periodLabel(i: Item, en: boolean): string {
  if (i.anoInicio) {
    const fim = i.anoFim ? String(i.anoFim) : endYear(i) === 9999 ? (en ? 'present' : 'atual') : '';
    return fim && fim !== String(i.anoInicio) ? `${i.anoInicio}–${fim}` : String(i.anoInicio);
  }
  return i.ano ? String(i.ano) : i.anoFim ? String(i.anoFim) : '';
}

function entry(i: Item, en: boolean): Entry {
  const quando = periodLabel(i, en) || undefined;
  if (i.sec === 'formacao') return { quando, titulo: i.tipo && !i.titulo.startsWith(i.tipo) ? `${i.tipo}: ${i.titulo}` : i.titulo, detalhe: i.instituicao };
  if (i.sec === 'atuacao') return { quando, titulo: i.titulo || i.tipo || i.instituicao || '', detalhe: i.titulo || i.tipo ? i.instituicao : undefined };
  if (i.sec === 'idioma') return { titulo: i.titulo, detalhe: i.nivel };
  const det = [i.pessoa, i.veiculo, i.instituicao, i.horas ? `${i.horas} h` : '', i.doi ? `DOI ${i.doi}` : ''].filter(Boolean).join(' · ');
  return { quando, titulo: i.autores ? `${i.autores}. ${i.titulo}` : i.titulo, detalhe: det || undefined };
}

export function buildCV(cv: Curriculo, o: CVOptions): Block[] {
  const en = o.idioma === 'en', min = o.periodo ? (o.anoAtual || new Date().getFullYear()) - o.periodo + 1 : 0;
  const inPeriod = (i: Item) => !min || ['formacao', 'idioma'].includes(i.sec) || !endYear(i) || endYear(i) >= min;
  const items = (secs: Sec[]) => cv.itens.filter(i => secs.includes(i.sec) && inPeriod(i)).sort((a, b) => endYear(b) - endYear(a) || (b.anoInicio || 0) - (a.anoInicio || 0));
  const blocks: Block[] = [];
  for (const id of o.ordem) {
    if (o.ocultas.includes(id)) continue;
    const b: Block = { id, titulo: TITLES[o.idioma][id] };
    if (id === 'resumo') { if (o.resumo && cv.resumo.trim()) b.texto = cv.resumo.trim(); }
    else if (id === 'competencias') {
      const typed = o.competencias.split('\n').map(s => s.trim()).filter(Boolean);
      const areas = [...new Set(cv.itens.filter(i => i.sec === 'area').map(i => i.titulo).filter(Boolean))];
      b.entradas = (typed.length ? typed : areas).map(t => ({ titulo: t }));
    } else if (id === 'grafico') {
      const c = new Map<number, number>();
      for (const i of items(['artigo', 'livro', 'capitulo', 'anais', 'apresentacao', 'curso_ministrado', 'tecnica'])) if (i.ano) c.set(i.ano, (c.get(i.ano) || 0) + 1);
      b.barras = [...c].sort((a, b) => a[0] - b[0]).slice(-8).map(([y, n]) => [String(y), n]);
    } else b.entradas = items(SECS[id]!).map(i => entry(i, en));
    if (b.texto || b.entradas?.length || b.barras?.length) blocks.push(b);
  }
  return blocks;
}

export const lattesURL = (cv: Curriculo): string => (cv.lattesId && /^\d{16}$/.test(cv.lattesId) ? `http://lattes.cnpq.br/${cv.lattesId}` : '');
