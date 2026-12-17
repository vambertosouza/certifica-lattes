/** Leitor do XML exportado pelo Lattes. Sem dependências, para rodar igual no navegador e nos testes. */
import { emptyCurriculo, type Curriculo, type Item, type Sec } from './types';

export interface Node { tag: string; a: Record<string, string>; c: Node[] }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, e: string) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n <= 0x10ffff ? String.fromCodePoint(n) : m;
});

/** Árvore mínima de elementos e atributos (o XML do Lattes não usa texto entre tags). */
export function parseTree(xml: string): Node {
  const root: Node = { tag: '#', a: {}, c: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<![^>]*>|<\/([\w.:-]+)\s*>|<([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    if (!m[2]) continue;
    const n: Node = { tag: m[2], a: {}, c: [] };
    for (const at of m[3].matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) n.a[at[1]] = decode(at[2] ?? at[3]).trim();
    stack[stack.length - 1].c.push(n);
    if (!m[4]) stack.push(n);
  }
  return root;
}

/** Decodifica os bytes conforme a declaração (o Lattes exporta em ISO-8859-1). */
export function decodeXML(bytes: Uint8Array): string {
  const head = String.fromCharCode(...bytes.slice(0, 120));
  const enc = head.match(/encoding=["']([\w-]+)["']/i)?.[1] || 'utf-8';
  return new TextDecoder(enc.toLowerCase()).decode(bytes);
}

const walk = (n: Node, f: (n: Node, path: string[]) => void, path: string[] = []) => {
  f(n, path); const p = [...path, n.tag]; n.c.forEach(c => walk(c, f, p));
};
const num = (s?: string) => (s && /^\d{4}$/.test(s) ? Number(s) : undefined);
const mon = (s?: string) => (s && Number(s) >= 1 && Number(s) <= 12 ? Number(s) : undefined);
/** Primeiro atributo cujo nome começa com um dos prefixos, no elemento ou nos filhos diretos. */
const pick = (n: Node, ...prefixes: string[]): string | undefined => {
  for (const p of prefixes) for (const x of [n, ...n.c]) {
    const k = Object.keys(x.a).find(k => k === p || k.startsWith(p + '-'));
    if (k && x.a[k]) return x.a[k];
  }
  return undefined;
};
const nice = (s?: string) => (s ? s.toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : undefined);
const authors = (n: Node) => n.c.filter(c => c.tag === 'AUTORES').map(c => c.a['NOME-PARA-CITACAO']?.split(';')[0] || c.a['NOME-COMPLETO-DO-AUTOR']).filter(Boolean).join('; ') || undefined;

const NIVEIS: Record<string, string> = {
  'CURSO-TECNICO-PROFISSIONALIZANTE': 'Curso técnico', GRADUACAO: 'Graduação', APERFEICOAMENTO: 'Aperfeiçoamento', ESPECIALIZACAO: 'Especialização',
  MESTRADO: 'Mestrado', 'MESTRADO-PROFISSIONALIZANTE': 'Mestrado profissional', DOUTORADO: 'Doutorado', 'POS-DOUTORADO': 'Pós-doutorado',
  'LIVRE-DOCENCIA': 'Livre-docência', 'RESIDENCIA-MEDICA': 'Residência médica', 'ENSINO-MEDIO-SEGUNDO-GRAU': 'Ensino médio', 'ENSINO-FUNDAMENTAL-PRIMEIRO-GRAU': 'Ensino fundamental',
};

export class NotLattes extends Error { constructor() { super('Este arquivo não parece ser o XML do Currículo Lattes (falta o elemento CURRICULO-VITAE).'); } }

export function parseLattesXML(xml: string): Curriculo {
  const tree = parseTree(xml);
  const root = tree.c.find(n => n.tag === 'CURRICULO-VITAE');
  if (!root) throw new NotLattes();
  const cv = emptyCurriculo('xml');
  cv.lattesId = root.a['NUMERO-IDENTIFICADOR'] || undefined;
  const d = root.a['DATA-ATUALIZACAO']?.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (d) cv.atualizado = `${d[3]}-${d[2]}-${d[1]}`;
  const push = (sec: Sec, i: Omit<Item, 'sec' | 'titulo'> & { titulo?: string }) => cv.itens.push({ ...i, sec, titulo: i.titulo || '' });

  walk(root, (n, path) => {
    const t = n.tag, parent = path[path.length - 1];
    if (t === 'DADOS-GERAIS') { cv.nome = n.a['NOME-COMPLETO'] || ''; cv.orcid = n.a['ORCID-ID'] || undefined; }
    else if (t === 'RESUMO-CV') cv.resumo = n.a['TEXTO-RESUMO-CV-RH'] || '';
    else if (t === 'ENDERECO-PROFISSIONAL') {
      cv.contato.email ||= n.a['E-MAIL'] || n.a['HOME-PAGE-E-MAIL'] || undefined;
      cv.contato.telefone ||= n.a['TELEFONE'] ? [n.a['DDD'], n.a['TELEFONE']].filter(Boolean).join(' ') : undefined;
      cv.contato.cidade ||= [n.a['CIDADE'], n.a['UF']].filter(Boolean).join(', ') || undefined;
    } else if (parent === 'FORMACAO-ACADEMICA-TITULACAO') push('formacao', {
      tipo: NIVEIS[t] || nice(t.replace(/-/g, ' ')), titulo: n.a['NOME-CURSO'] || NIVEIS[t] || '', instituicao: n.a['NOME-INSTITUICAO'],
      anoInicio: num(n.a['ANO-DE-INICIO']), anoFim: num(n.a['ANO-DE-CONCLUSAO']), situacao: nice(n.a['STATUS-DO-CURSO'] || n.a['STATUS-DO-ESTAGIO']),
    });
    else if (parent === 'FORMACAO-COMPLEMENTAR') push('complementar', {
      titulo: pick(n, 'NOME-CURSO'), instituicao: n.a['NOME-INSTITUICAO'], horas: n.a['CARGA-HORARIA'],
      anoInicio: num(n.a['ANO-DE-INICIO']), anoFim: num(n.a['ANO-DE-CONCLUSAO']), situacao: nice(n.a['STATUS-DO-CURSO']),
    });
    else if (t === 'VINCULOS') {
      const inst = findParentAttr(root, n, 'NOME-INSTITUICAO');
      push('atuacao', {
        titulo: n.a['OUTRO-ENQUADRAMENTO-FUNCIONAL-INFORMADO'] || n.a['ENQUADRAMENTO-FUNCIONAL'] || n.a['OUTRO-VINCULO-INFORMADO'] || '',
        tipo: nice(n.a['TIPO-DE-VINCULO']), instituicao: inst, anoInicio: num(n.a['ANO-INICIO']), mesInicio: mon(n.a['MES-INICIO']), anoFim: num(n.a['ANO-FIM']), mesFim: mon(n.a['MES-FIM']),
      });
    } else if (t === 'PROJETO-DE-PESQUISA') push('projeto', {
      titulo: n.a['NOME-DO-PROJETO'], anoInicio: num(n.a['ANO-INICIO']), anoFim: num(n.a['ANO-FIM']), situacao: nice(n.a['SITUACAO']), tipo: nice(n.a['NATUREZA']),
    });
    else if (t === 'IDIOMA') {
      const p = [['lê', 'PROFICIENCIA-DE-LEITURA'], ['fala', 'PROFICIENCIA-DE-FALA'], ['escreve', 'PROFICIENCIA-DE-ESCRITA'], ['compreende', 'PROFICIENCIA-DE-COMPREENSAO']]
        .filter(([, k]) => n.a[k]).map(([l, k]) => `${l} ${n.a[k].toLowerCase()}`);
      push('idioma', { titulo: n.a['DESCRICAO-DO-IDIOMA'] || n.a['IDIOMA'], nivel: p.join(', ') || undefined });
    } else if (t === 'PREMIO-TITULO') push('premio', { titulo: n.a['NOME-DO-PREMIO-OU-TITULO'], instituicao: n.a['NOME-DA-ENTIDADE-PROMOTORA'], ano: num(n.a['ANO-DA-PREMIACAO']) });
    else if (t === 'AREA-DE-ATUACAO') push('area', { titulo: n.a['NOME-DA-ESPECIALIDADE'] || n.a['NOME-DA-SUB-AREA-DO-CONHECIMENTO'] || n.a['NOME-DA-AREA-DO-CONHECIMENTO'] });
    else {
      const sec = productionSec(t, path);
      if (!sec) return;
      push(sec, {
        titulo: pick(n, 'TITULO-DO-ARTIGO', 'TITULO-DO-TRABALHO', 'TITULO-DO-CAPITULO', 'TITULO-DO-LIVRO', 'TITULO'),
        ano: num(pick(n, 'ANO-DO-ARTIGO', 'ANO-DO-TRABALHO', 'ANO')),
        tipo: nice(pick(n, 'NATUREZA', 'TIPO')),
        doi: pick(n, 'DOI'), issn: pick(n, 'ISSN'), isbn: pick(n, 'ISBN'),
        veiculo: pick(n, 'TITULO-DO-PERIODICO-OU-REVISTA', 'NOME-DO-EVENTO', 'TITULO-DOS-ANAIS'),
        instituicao: pick(n, 'NOME-INSTITUICAO', 'NOME-DA-INSTITUICAO', 'INSTITUICAO-PROMOTORA', 'NOME-DA-EDITORA'),
        pessoa: pick(n, 'NOME-DO-ORIENTADO', 'NOME-DO-ORIENTANDO', 'NOME-DO-CANDIDATO'),
        situacao: pick(n, 'FORMA-PARTICIPACAO'),
        autores: authors(n),
      });
    }
  });
  return cv;
}

function findParentAttr(root: Node, target: Node, attr: string): string | undefined {
  let out: string | undefined;
  const go = (n: Node): boolean => {
    if (n === target) return true;
    for (const c of n.c) if (go(c)) { out ||= n.a[attr]; return true; }
    return false;
  };
  go(root); return out;
}

function productionSec(t: string, path: string[]): Sec | null {
  if (t === 'ARTIGO-PUBLICADO' || t === 'ARTIGO-ACEITO-PARA-PUBLICACAO') return 'artigo';
  if (t === 'TRABALHO-EM-EVENTOS') return 'anais';
  if (t === 'LIVRO-PUBLICADO-OU-ORGANIZADO') return 'livro';
  if (t === 'CAPITULO-DE-LIVRO-PUBLICADO') return 'capitulo';
  if (t === 'APRESENTACAO-DE-TRABALHO') return 'apresentacao';
  if (t === 'CURSO-DE-CURTA-DURACAO-MINISTRADO') return 'curso_ministrado';
  if (t === 'ORGANIZACAO-DE-EVENTO') return 'organizacao';
  if (/^ORIENTACAO-EM-ANDAMENTO/.test(t)) return 'orientacao_andamento';
  if (/^(ORIENTACOES-CONCLUIDAS-PARA|OUTRAS-ORIENTACOES-CONCLUIDAS)/.test(t)) return 'orientacao';
  if (/^PARTICIPACAO-EM-BANCA-DE/.test(t) || /^BANCA-JULGADORA-/.test(t)) return 'banca';
  if (/^PARTICIPACAO-EM-(CONGRESSO|FEIRA|SEMINARIO|SIMPOSIO|OFICINA|ENCONTRO|EXPOSICAO|OLIMPIADA|OUTROS-EVENTOS)/.test(t) || t === 'OUTRAS-PARTICIPACOES-EM-EVENTOS-CONGRESSOS') return 'evento';
  if ((path.includes('PRODUCAO-TECNICA') && /^(SOFTWARE|PRODUTO-TECNOLOGICO|PROCESSOS-OU-TECNICAS|TRABALHO-TECNICO|RELATORIO-DE-PESQUISA|DESENVOLVIMENTO-DE-MATERIAL|EDITORACAO|MIDIA-SOCIAL|MANUTENCAO|ORGANIZACAO-DE-EVENTO)/.test(t))) return 'tecnica';
  return null;
}
