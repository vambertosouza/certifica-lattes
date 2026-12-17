/**
 * Leitor do Lattes impresso em PDF, a partir das linhas de texto.
 * O PDF não separa os campos, então o que se extrai aqui é aproximado: o que faltar
 * vira "conferir" no diagnóstico, nunca um erro afirmado.
 */
import { emptyCurriculo, type Curriculo, type Item, type Sec } from './types';
import { norm } from '../util';

/** Títulos de seção do PDF. `null` encerra a seção atual sem abrir outra conhecida. */
const HEADS: [RegExp, Sec | null | 'resumo'][] = [
  [/^resumo( informado pelo autor)?$/, 'resumo'], [/^identificacao$/, null], [/^endereco( profissional)?$/, null],
  [/^formacao academica\s*\/\s*titulacao$/, 'formacao'], [/^formacao complementar$/, 'complementar'],
  [/^atuacao profissional$/, 'atuacao'], [/^linhas de pesquisa$/, null], [/^projetos?( de (pesquisa|extensao|desenvolvimento|ensino))?$/, 'projeto'],
  [/^outros projetos$/, 'projeto'], [/^areas de atuacao$/, 'area'], [/^idiomas$/, 'idioma'], [/^premios e titulos$/, 'premio'],
  [/^producoes$/, null], [/^producao bibliografica$/, null], [/^producao tecnica$/, null],
  [/^artigos completos publicados em periodicos$/, 'artigo'], [/^livros publicados(\/organizados ou edicoes)?$/, 'livro'],
  [/^capitulos de livros publicados$/, 'capitulo'], [/^(trabalhos (completos )?publicados em anais de (eventos|congressos)|resumos (expandidos )?publicados em anais de (eventos|congressos))$/, 'anais'],
  [/^apresentacoes? de trabalhos?( e palestras)?$/, 'apresentacao'], [/^cursos de curta duracao ministrados$/, 'curso_ministrado'],
  [/^(assessoria e consultoria|trabalhos tecnicos|produtos tecnologicos|programas de computador sem registro|demais tipos de producao tecnica|redes sociais, websites e blogs)$/, 'tecnica'],
  [/^bancas$/, null], [/^participacao em bancas( de trabalhos de conclusao| de comissoes julgadoras)?$/, 'banca'], [/^eventos$/, null],
  [/^participacao em eventos, congressos, exposicoes e feiras$/, 'evento'], [/^organizacao de eventos, congressos, exposicoes e feiras$/, 'organizacao'],
  [/^orientacoes$/, null], [/^(orientacoes e supervisoes concluidas)$/, 'orientacao'], [/^(orientacoes e supervisoes em andamento)$/, 'orientacao_andamento'],
  [/^(outras informacoes relevantes|inovacao|educacao e popularizacao de c ?& ?t|totais de producao)$/, null],
];

const PERIOD = /^(?:(\d{2})\/)?((?:19|20)\d{2})\s*-\s*(?:(?:(\d{2})\/)?((?:19|20)\d{2})|(atual))?(?=\s|$|\.)/i;
const PERIOD_SECS: Sec[] = ['formacao', 'complementar', 'atuacao', 'projeto', 'premio'];
const lastYear = (s: string) => { const a = s.match(/\b(19|20)\d{2}\b/g); return a ? Number(a[a.length - 1]) : undefined; };

export class NotLattesPDF extends Error { constructor() { super('Não encontrei as seções do Currículo Lattes neste PDF. Use "Imprimir currículo" no Lattes, ou envie o XML.'); } }

export function parseLattesText(lines: string[]): Curriculo {
  const cv = emptyCurriculo('pdf');
  const L = lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && !/^p[aá]gina \d+/i.test(l));
  let sec: Sec | null | 'resumo' = null, buf: string[] = [], period: RegExpMatchArray | null = null, found = 0;
  const flush = () => {
    if (sec && sec !== 'resumo' && buf.length) cv.itens.push(toItem(sec, buf, period));
    buf = []; period = null;
  };
  cv.nome = L.find(l => !/curr[ií]culo|lattes|cnpq|^http/i.test(l) && /^\p{Lu}[\p{L}'.-]+( [\p{L}'.-]+){1,8}$/u.test(l)) || '';
  for (const l of L) {
    const h = HEADS.find(([re]) => re.test(norm(l).replace(/:$/, '')));
    if (h) { flush(); sec = h[1]; if (sec) found++; continue; }
    let m;
    if ((m = l.match(/ID Lattes:?\s*(\d{16})/i)) || (m = l.match(/lattes\.cnpq\.br\/(\d{16})/i))) cv.lattesId ||= m[1];
    if ((m = l.match(/Última atualização do currículo em\s*(\d{2})\/(\d{2})\/(\d{4})/i))) { cv.atualizado = `${m[3]}-${m[2]}-${m[1]}`; continue; }
    if ((m = l.match(/orcid\.org\/([\d-]{15,18}[\dX])/i))) cv.orcid ||= m[1];
    if ((m = l.match(/[\w.+-]+@[\w-]+\.[\w.-]+/))) cv.contato.email ||= m[0];
    if (sec === 'resumo') { cv.resumo += (cv.resumo ? ' ' : '') + l; continue; }
    if (!sec) continue;
    if (PERIOD_SECS.includes(sec)) {
      const p = l.match(PERIOD), y = !p && sec === 'premio' ? l.match(/^((?:19|20)\d{2})\b/) : null;
      if (p || y) { flush(); period = p || null; buf.push(p ? l.slice(p[0].length).trim() : l); continue; }
      if (buf.length) buf.push(l);
      else if (sec === 'atuacao') { /* nome da instituição antes dos períodos */ (cv as any)._inst = l; }
    } else if (sec === 'idioma' || sec === 'area') {
      const item = l.replace(/^\d+\.\s*/, '');
      if (sec === 'idioma' && /^(compreende|fala|l[eê]|escreve)\b/i.test(item)) { const last = cv.itens[cv.itens.length - 1]; if (last?.sec === 'idioma') last.nivel = (last.nivel ? last.nivel + ' ' : '') + item; continue; }
      const im = sec === 'idioma' ? item.match(/^([\p{L}]+)\s*(.*)$/u) : null;
      cv.itens.push(im ? { sec, titulo: im[1], nivel: im[2] || undefined } : { sec, titulo: item });
    } else {
      if (/^\d{1,4}\.($|\s)/.test(l)) { flush(); buf.push(l.replace(/^\d{1,4}\.\s*/, '')); }
      else buf.push(l);
    }
    if (sec === 'atuacao' && period && buf.length === 1) (buf as any).inst = (cv as any)._inst;
  }
  flush();
  delete (cv as any)._inst;
  if (!found) throw new NotLattesPDF();
  return cv;
}

function toItem(sec: Sec, buf: string[], p: RegExpMatchArray | null): Item {
  const full = buf.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const it: Item = { sec, titulo: full };
  if (p) { it.mesInicio = p[1] ? +p[1] : undefined; it.anoInicio = +p[2]; it.mesFim = p[3] ? +p[3] : undefined; it.anoFim = p[4] ? +p[4] : undefined; if (p[5]) it.situacao = 'Em andamento'; }
  const doi = full.match(/\b10\.\d{4,9}\/[^\s,;\]]+/); if (doi) it.doi = doi[0].replace(/[.)]+$/, '');
  const isbn = full.match(/ISBN:?\s*([\d-]{10,17}[\dXx])/i); if (isbn) it.isbn = isbn[1];
  const horas = full.match(/Carga hor[aá]ria:?\s*(\d+)\s*h/i); if (horas) it.horas = horas[1];
  if (sec === 'formacao' || sec === 'complementar') {
    const nivel = full.match(/^(Doutorado|Mestrado( profissional)?|Gradua[cç][aã]o|Especializa[cç][aã]o|P[oó]s-Doutorado|Curso t[eé]cnico|Aperfei[cç]oamento|Ensino M[eé]dio)/i);
    it.tipo = nivel?.[1];
    const parts = full.split(/\.\s+/);
    it.titulo = parts[0].replace(/\s*\(Carga.*$/i, '');
    it.instituicao = parts.slice(1).find(s => /universidade|instituto|faculdade|escola|centro|funda[cç][aã]o|secretaria|servi[cç]o|\b[A-Z]{3,}\b/i.test(s))?.replace(/,\s*[A-Z]{2,}.*$/, '');
    if (/em andamento/i.test(full)) it.situacao = 'Em andamento';
  } else if (sec === 'atuacao') {
    it.instituicao = (buf as any).inst;
    it.titulo = full.match(/Enquadramento Funcional:\s*([^,.]+)/i)?.[1] || full.match(/V[ií]nculo:\s*([^,.]+)/i)?.[1] || full;
  } else if (sec === 'projeto') {
    it.titulo = buf[0]; it.situacao = full.match(/Situa[cç][aã]o:\s*([^;.]+)/i)?.[1] || it.situacao;
  } else if (sec === 'premio') {
    const m = full.match(/^(?:(?:19|20)\d{2}\s+)?(.*?),\s*([^,]+?)\.?$/);
    it.ano = it.anoInicio ?? lastYear(full.slice(0, 5)); it.anoInicio = undefined;
    it.titulo = (m ? m[1] : full.replace(/^(19|20)\d{2}\s+/, '')).trim(); it.instituicao = m?.[2];
  } else {
    // Padrão ABNT do Lattes: "AUTORES . Título. Veículo, v., p., ano."
    const after = full.split(/\s\.\s/);
    const rest = after.length > 1 ? after.slice(1).join(' . ') : full;
    if (after.length > 1) it.autores = after[0];
    const parts = rest.split(/(?<=[^\s.]{3})\.\s+/);
    it.titulo = parts[0].replace(/\.$/, '');
    it.veiculo = parts[1]?.replace(/,.*$/, '');
    it.ano = lastYear(full.replace(/\b10\.\d{4,9}\/\S+/, ''));
    if (sec === 'orientacao' || sec === 'orientacao_andamento' || sec === 'banca') it.tipo = full.match(/\((Mestrado|Doutorado|Gradua[cç][aã]o|Disserta[cç][aã]o[^)]*|Tese[^)]*|Trabalho de Conclus[aã]o[^)]*|Inicia[cç][aã]o Cient[ií]fica)[^)]*\)/i)?.[1];
    if (sec === 'orientacao_andamento') { it.anoInicio = it.ano ?? (Number(full.match(/In[ií]cio:\s*(\d{4})/i)?.[1]) || undefined); }
  }
  return it;
}
