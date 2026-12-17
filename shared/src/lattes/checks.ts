/** As 16 conferências do Diagnóstico do Lattes. */
import { SEC_LABEL, type Curriculo, type Item, type Sec } from './types';
import { norm } from '../util';

export type CheckId =
  | 'duplicidade' | 'secao' | 'data' | 'vazios' | 'futuras' | 'identificadores' | 'ordem' | 'titulo'
  | 'instituicoes' | 'orientacoes' | 'idiomas' | 'sem_ano' | 'projetos' | 'eventos' | 'premios' | 'contato';

export const CHECKS: Record<CheckId, string> = {
  duplicidade: 'Duplicidade', secao: 'Seção trocada', data: 'Data incoerente', vazios: 'Campos vazios', futuras: 'Datas futuras',
  identificadores: 'Vínculos e identificadores', ordem: 'Ordem cronológica', titulo: 'Formatação de título', instituicoes: 'Instituições',
  orientacoes: 'Orientações', idiomas: 'Idiomas', sem_ano: 'Produções sem ano', projetos: 'Projetos', eventos: 'Eventos', premios: 'Prêmios', contato: 'Contato',
};

export type Sev = 'crit' | 'warn' | 'info';
export interface Finding { check: CheckId; sev: Sev; evidencia: string; explica: string; correcao: string; caminho: string }

const PATH: Record<Sec, string> = {
  formacao: 'Formação › Formação acadêmica/titulação', complementar: 'Formação › Formação complementar', atuacao: 'Atuação › Atuação profissional',
  projeto: 'Projetos › Projetos de pesquisa, extensão e desenvolvimento', idioma: 'Dados gerais › Idiomas', premio: 'Dados gerais › Prêmios e títulos',
  artigo: 'Produções › Produção bibliográfica › Artigos completos publicados em periódicos', livro: 'Produções › Produção bibliográfica › Livros e capítulos',
  capitulo: 'Produções › Produção bibliográfica › Livros e capítulos', anais: 'Produções › Produção bibliográfica › Trabalhos publicados em anais de eventos',
  apresentacao: 'Produções › Produção técnica › Apresentação de trabalho e palestra', curso_ministrado: 'Produções › Produção técnica › Curso de curta duração ministrado',
  tecnica: 'Produções › Produção técnica', orientacao: 'Orientações › Orientações e supervisões concluídas', orientacao_andamento: 'Orientações › Orientações e supervisões em andamento',
  banca: 'Bancas', evento: 'Eventos › Participação em eventos', organizacao: 'Eventos › Organização de eventos', area: 'Atuação › Áreas de atuação',
};

const PRODUCOES: Sec[] = ['artigo', 'livro', 'capitulo', 'anais', 'apresentacao', 'curso_ministrado', 'tecnica'];
const key = (s?: string) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();
const yearOf = (i: Item) => i.ano ?? i.anoFim ?? i.anoInicio;
const q = (s: string) => `"${s.length > 110 ? s.slice(0, 107) + '…' : s}"`;
const label = (i: Item) => `${q(i.titulo || '(sem título)')}${yearOf(i) ? ` (${yearOf(i)})` : ''}`;
const idx = (i: Item) => i.sec === 'atuacao' ? [i.titulo, i.instituicao].filter(Boolean).join(', ') : i.titulo;

export interface CheckOptions { hoje?: Date }

export function runChecks(cv: Curriculo, opt: CheckOptions = {}): Finding[] {
  const hoje = opt.hoje || new Date(), ANO = hoje.getFullYear(), MES = hoje.getMonth() + 1;
  const out: Finding[] = [];
  const add = (check: CheckId, sev: Sev, evidencia: string, explica: string, correcao: string, caminho: string) =>
    out.push({ check, sev, evidencia, explica, correcao, caminho });
  const pdf = cv.fonte === 'pdf';
  const PDFNOTE = ' O PDF não mostra todos os campos; confira no Lattes ou envie o XML.';
  /** Falta de um campo: certeza só no XML. */
  const missing = (check: CheckId, sev: Sev, evidencia: string, explica: string, correcao: string, caminho: string) =>
    add(check, pdf ? 'info' : sev, evidencia, explica + (pdf ? PDFNOTE : ''), correcao, caminho);
  const of = (...s: Sec[]) => cv.itens.filter(i => s.includes(i.sec));

  // 1. Duplicidade (inclui DOI divergente entre versões)
  const groups = new Map<string, Item[]>();
  for (const i of cv.itens) {
    if (!key(i.titulo) || i.sec === 'area') continue;
    const bib = PRODUCOES.includes(i.sec);
    const k = bib ? `p|${key(i.titulo)}` : `${i.sec}|${key(i.titulo)}|${key(i.instituicao)}|${key(i.pessoa)}|${i.anoInicio ?? ''}|${yearOf(i) ?? ''}|${key(i.veiculo)}|${key(i.tipo)}`;
    groups.set(k, [...(groups.get(k) || []), i]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const dois = [...new Set(g.map(i => norm(i.doi)).filter(Boolean))];
    if (dois.length > 1) add('duplicidade', 'crit', `${label(g[0])}: DOI divergente entre as versões (${dois.join(' e ')})`, 'O mesmo título aparece com DOIs diferentes.', 'Confira o DOI na página da publicação. Se forem trabalhos diferentes, deixe isso claro no título.', PATH[g[0].sec]);
    const secs = [...new Set(g.map(i => SEC_LABEL[i.sec]))];
    if (secs.length === 1) add('duplicidade', 'crit', `${label(g[0])} aparece ${g.length} vezes em ${secs[0]}`, 'Itens repetidos inflam a produção e costumam ser apontados em bancas e editais.', 'Exclua o registro repetido.', PATH[g[0].sec]);
    else add('duplicidade', 'warn', `${label(g[0])} aparece em ${secs.join(' e em ')}`, 'Pode ser o mesmo texto lançado em dois lugares, ou versões diferentes.', 'Se for o mesmo texto, mantenha só a seção correta.', PATH[g[0].sec]);
  }

  // 2. Seção trocada
  for (const i of of('artigo')) {
    if (i.isbn || /(^|\s)in:\s|\borg(s)?\.\)|cap[ií]tulo/i.test(`${i.titulo} ${i.veiculo || ''}`))
      add('secao', 'crit', `${label(i)} está em artigos, mas tem sinais de capítulo de livro (ISBN, "In:" ou organizador)`, 'Capítulo lançado como artigo conta na seção errada.', 'Cadastre como capítulo de livro e exclua o artigo.', PATH.capitulo);
  }
  for (const i of of('evento')) if (/palestrante|conferencista|apresentador|ministrante/i.test(`${i.situacao || ''} ${i.tipo || ''}`))
    add('secao', 'warn', `${label(i)}: participação marcada como palestrante ou apresentador`, 'Quem palestrou também deve registrar a palestra em Apresentação de trabalho.', 'Cadastre a apresentação; mantenha a participação só se também assistiu ao evento.', PATH.apresentacao);
  for (const i of of('evento', 'complementar')) {
    if (i.sec === 'evento' && /^(curso|minicurso|oficina)\b/i.test(i.titulo))
      add('secao', 'warn', `${label(i)} está em eventos, mas o título é de curso ou oficina`, 'Curso com carga horária costuma ir em Formação complementar.', 'Confira o certificado e, se for curso, mova o item.', PATH.complementar);
    if (i.sec === 'complementar' && /^(palestra|congresso|semin[aá]rio|simp[oó]sio)\b/i.test(i.titulo))
      add('secao', 'warn', `${label(i)} está em formação complementar, mas o título é de evento`, 'Presença em evento vai em Eventos.', 'Confira o certificado e, se for evento, mova o item.', PATH.evento);
  }

  // 3, 5. Datas incoerentes e futuras
  for (const i of cv.itens) {
    const nome = idx(i) || SEC_LABEL[i.sec];
    if (i.anoInicio && i.anoFim && (i.anoFim < i.anoInicio || (i.anoFim === i.anoInicio && i.mesInicio && i.mesFim && i.mesFim < i.mesInicio))) {
      const txt = `${q(nome)}: fim (${i.anoFim}) antes do início (${i.anoInicio})`;
      add(i.sec === 'projeto' ? 'projetos' : 'data', 'crit', txt, 'O período está invertido.', 'Corrija o ano de início ou de fim.', PATH[i.sec]);
    }
    if (/conclu/i.test(i.situacao || '') && ['formacao', 'complementar'].includes(i.sec) && !i.anoFim)
      missing('data', 'warn', `${q(nome)}: marcado como concluído, sem ano de conclusão`, 'Situação e datas não combinam.', 'Informe o ano de conclusão.', PATH[i.sec]);
    const prazo = /andamento/i.test(i.situacao || '');
    const futuro = [i.ano, i.anoInicio, prazo ? undefined : i.anoFim].find(a => a && a > ANO);
    const mesFuturo = (i.anoInicio === ANO && (i.mesInicio || 0) > MES) || (!prazo && i.anoFim === ANO && (i.mesFim || 0) > MES);
    if (futuro || mesFuturo) add('futuras', 'warn', `${q(nome)}: data no futuro (${futuro || ANO})`, 'O Lattes registra o que já aconteceu ou está em andamento.', 'Confira o ano e o mês.', PATH[i.sec]);
  }

  // 4. Campos vazios
  for (const i of of('complementar')) if (!i.horas) missing('vazios', 'warn', `${label(i)} sem carga horária`, 'A carga horária costuma ser exigida em editais.', 'Informe a carga horária que consta no certificado; não estime.', PATH.complementar);
  const semDoi = of('artigo').filter(i => !i.doi);
  if (semDoi.length) add('vazios', 'info', `${semDoi.length} artigo(s) sem DOI: ${semDoi.slice(0, 3).map(label).join('; ')}`, 'O DOI aumenta a visibilidade. Nem todo artigo tem.' + (pdf ? PDFNOTE : ''), 'Informe o DOI quando o artigo tiver.', PATH.artigo);
  const semIssn = of('artigo').filter(i => !i.issn);
  if (semIssn.length && !pdf) add('vazios', 'info', `${semIssn.length} artigo(s) sem ISSN`, 'O ISSN identifica o periódico.', 'Informe o ISSN do periódico.', PATH.artigo);
  if (!cv.resumo.trim()) missing('vazios', 'warn', 'Resumo do currículo em branco', 'É o primeiro texto que avaliadores leem.', 'Escreva o resumo em Dados gerais › Texto inicial do currículo.', 'Dados gerais › Texto inicial');
  for (const i of cv.itens) if (!i.titulo.trim() && i.sec !== 'atuacao') missing('vazios', 'warn', `Item sem título em ${SEC_LABEL[i.sec]}${yearOf(i) ? ` (${yearOf(i)})` : ''}`, 'O item fica ilegível no currículo.', 'Preencha o título ou exclua o item.', PATH[i.sec]);

  // 6. Vínculos e identificadores
  if (!cv.orcid) missing('identificadores', 'info', 'ORCID não informado', 'O ORCID liga sua produção ao seu nome.', 'Cadastre o ORCID em Dados gerais › Identificação.', 'Dados gerais › Identificação');
  if (!cv.lattesId) add('identificadores', 'info', 'Número identificador do Lattes não encontrado no arquivo', 'Sem ele não dá para montar o endereço e o QR code do currículo.', 'Envie o XML exportado, que traz o identificador.', 'Página inicial do currículo');
  for (const i of of('atuacao')) {
    if (!i.anoInicio) missing('identificadores', 'warn', `Vínculo sem ano de início: ${q(idx(i) || 'sem nome')}`, 'Vínculo sem início não mostra o tempo de atuação.', 'Informe mês e ano de início.', PATH.atuacao);
    if (!i.instituicao) missing('identificadores', 'warn', `Vínculo sem instituição: ${q(i.titulo || 'sem nome')}`, 'Todo vínculo precisa de instituição.', 'Selecione a instituição no vínculo.', PATH.atuacao);
  }

  // 7. Ordem cronológica
  for (const sec of ['formacao', 'atuacao'] as Sec[]) {
    // O Lattes ordena sozinho; o que se confere são períodos que se sobrepõem de forma suspeita.
    const atuais = of(sec).filter(i => !i.anoFim && i.anoInicio && (sec === 'atuacao' || /andamento/i.test(i.situacao || '')));
    for (const i of atuais) if (sec === 'formacao' && ANO - i.anoInicio! > 8)
      add('ordem', 'warn', `${label(i)}: em andamento desde ${i.anoInicio}`, 'Curso em andamento há mais de 8 anos quebra a sequência da formação.', 'Se terminou ou foi interrompido, atualize a situação.', PATH[sec]);
  }
  const nivel = (re: RegExp) => of('formacao').find(i => re.test(`${i.tipo || ''}`) && i.anoFim);
  const grad = nivel(/^gradua/i), mest = nivel(/^mestrado/i), dout = nivel(/^doutorado/i);
  if (grad && mest && mest.anoFim! < grad.anoFim!) add('ordem', 'warn', `Mestrado concluído em ${mest.anoFim}, antes da graduação (${grad.anoFim})`, 'A ordem dos títulos parece invertida.', 'Confira os anos.', PATH.formacao);
  if (mest && dout && dout.anoFim! < mest.anoFim!) add('ordem', 'info', `Doutorado concluído em ${dout.anoFim}, antes do mestrado (${mest.anoFim})`, 'É possível, mas incomum.', 'Confira os anos.', PATH.formacao);

  // 8. Formatação de título
  for (const i of cv.itens) {
    const t = i.titulo; if (i.sec === 'idioma' || i.sec === 'area' || i.sec === 'atuacao' || t.length < 12) continue;
    const letras = t.replace(/[^\p{L}]/gu, '');
    const why = letras.length > 10 && letras === letras.toUpperCase() ? 'está todo em maiúsculas' : / {2,}/.test(t) ? 'tem espaços repetidos' : /^\p{Ll}/u.test(t) ? 'começa com minúscula' : '';
    if (why) add('titulo', 'info', `${label(i)} ${why}`, 'Padronizar os títulos facilita a leitura e a busca por duplicidades.', 'Reescreva o título no padrão da publicação.', PATH[i.sec]);
  }

  // 9. Instituições escritas de formas diferentes
  const inst = new Map<string, Set<string>>();
  for (const i of cv.itens) if (i.instituicao) {
    const k = key(i.instituicao).replace(/\b(de|da|do|das|dos|e)\b/g, ' ').replace(/\s+/g, ' ').trim();
    inst.set(k, (inst.get(k) || new Set()).add(i.instituicao.trim()));
  }
  for (const s of inst.values()) if (s.size > 1) add('instituicoes', 'info', `Mesma instituição escrita de formas diferentes: ${[...s].map(q).join(', ')}`, 'Grafias diferentes separam o que é da mesma instituição.', 'Selecione o mesmo cadastro da instituição em todos os itens.', 'Itens que citam a instituição');

  // 10. Orientações
  for (const i of of('orientacao')) if (!i.ano) missing('orientacoes', 'crit', `Orientação concluída sem data de defesa: ${label(i)}${i.pessoa ? `, ${i.pessoa}` : ''}`, 'Orientação concluída precisa do ano da defesa.', 'Informe o ano de conclusão.', PATH.orientacao);
  for (const i of of('orientacao_andamento')) {
    const ini = i.anoInicio ?? i.ano;
    if (!ini) missing('orientacoes', 'warn', `Orientação em andamento sem ano de início: ${label(i)}`, 'Sem início não dá para saber se ainda está ativa.', 'Informe o ano.', PATH.orientacao_andamento);
    else if (ANO - ini >= (/doutor|tese/i.test(i.tipo || '') ? 6 : 3)) add('orientacoes', 'warn', `${label(i)}: orientação "em andamento" desde ${ini}`, 'Pode já ter terminado.', 'Se terminou, mude para concluída e informe o ano.', PATH.orientacao_andamento);
  }

  // 11. Idiomas
  for (const i of of('idioma')) if (!i.nivel) missing('idiomas', 'warn', `Idioma sem nível de proficiência: ${q(i.titulo)}`, 'Sem nível, o idioma não informa nada ao avaliador.', 'Informe leitura, fala, escrita e compreensão.', PATH.idioma);

  // 12. Produções sem ano
  for (const i of of(...PRODUCOES)) if (!i.ano) missing('sem_ano', 'crit', `Produção sem ano: ${label(i)} (${SEC_LABEL[i.sec]})`, 'Sem ano, o item não entra nas contagens por período.', 'Informe o ano.', PATH[i.sec]);

  // 13. Projetos (o período invertido é conferido nas datas)
  for (const i of of('projeto')) {
    if (!i.anoInicio) missing('projetos', 'warn', `Projeto sem ano de início: ${label(i)}`, 'O período do projeto fica indefinido.', 'Informe o início.', PATH.projeto);
    else if (!i.anoFim && /conclu/i.test(i.situacao || '')) missing('projetos', 'warn', `Projeto concluído sem ano de fim: ${label(i)}`, 'Situação e datas não combinam.', 'Informe o ano de encerramento.', PATH.projeto);
    else if (i.anoFim && i.anoFim < ANO && /andamento/i.test(i.situacao || '')) add('projetos', 'warn', `${label(i)}: "em andamento" com fim em ${i.anoFim}`, 'Situação e datas não combinam.', 'Atualize a situação para concluído.', PATH.projeto);
  }

  // 14. Eventos
  for (const i of of('evento', 'organizacao')) {
    if (!yearOf(i)) missing('eventos', 'warn', `Evento sem ano: ${label(i)}`, 'Sem ano, o evento não conta no período.', 'Informe o ano.', PATH[i.sec]);
    if (!i.titulo && !i.veiculo) missing('eventos', 'warn', 'Participação sem nome do evento', 'O item não diz de que evento se trata.', 'Informe o nome do evento.', PATH[i.sec]);
  }

  // 15. Prêmios
  for (const i of of('premio')) {
    if (!i.instituicao) missing('premios', 'warn', `Prêmio sem instituição concedente: ${label(i)}`, 'Sem quem concedeu, o prêmio não pode ser comprovado.', 'Informe a entidade promotora.', PATH.premio);
    if (!i.ano) missing('premios', 'warn', `Prêmio sem ano: ${label(i)}`, 'O ano é obrigatório.', 'Informe o ano.', PATH.premio);
  }

  // 16. Contato
  if (!cv.contato.email && !cv.contato.telefone) missing('contato', 'info', 'Nenhum e-mail ou telefone no arquivo', 'O Lattes pode ocultar o contato na versão exportada.', 'Se quiser o contato no currículo gerado, preencha na tela de geração.', 'Dados gerais › Endereço');

  const peso: Record<Sev, number> = { crit: 0, warn: 1, info: 2 };
  return out.sort((a, b) => peso[a.sev] - peso[b.sev]);
}

/** Nota de 0 a 100: desconta 6 por item a corrigir, 3 por item a revisar e 1 por item a conferir. */
export const score = (f: Finding[]): number =>
  Math.max(0, 100 - f.reduce((s, x) => s + (x.sev === 'crit' ? 6 : x.sev === 'warn' ? 3 : 1), 0));
