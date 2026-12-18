import { describe, expect, it } from 'vitest';
import { canSeal, CHECKS, emptyCurriculo, parseLattesText, parseLattesXML, runChecks, score, buildCV, ORDERS, readLocal, type CheckId, type Curriculo, type Item } from '../src';

const hoje = new Date('2026-12-16T12:00:00Z');
const run = (itens: Item[], extra: Partial<Curriculo> = {}) =>
  runChecks({ ...emptyCurriculo('xml'), resumo: 'r', orcid: '0', lattesId: '1'.repeat(16), contato: { email: 'a@b.c' }, itens, ...extra }, { hoje });
const has = (itens: Item[], c: CheckId, re = /./, extra?: Partial<Curriculo>) => expect(run(itens, extra).some(f => f.check === c && re.test(f.evidencia))).toBe(true);
const art = (o: Partial<Item> = {}): Item => ({ sec: 'artigo', titulo: 'Coleta seletiva em municípios', ano: 2024, doi: '10.1/a', issn: '1', ...o });

describe('as 16 conferências', () => {
  const casos: Record<CheckId, () => void> = {
    duplicidade: () => has([art(), art()], 'duplicidade', /2 vezes/),
    secao: () => has([art({ isbn: '978-0' })], 'secao', /capítulo/),
    data: () => has([{ sec: 'formacao', titulo: 'Engenharia', anoInicio: 2020, anoFim: 2019 }], 'data'),
    vazios: () => has([{ sec: 'complementar', titulo: 'Introdução ao QGIS', anoFim: 2022 }], 'vazios', /carga/),
    futuras: () => has([art({ ano: 2031 })], 'futuras'),
    identificadores: () => has([], 'identificadores', /ORCID/, { orcid: undefined }),
    ordem: () => has([{ sec: 'formacao', tipo: 'Graduação', titulo: 'A', anoFim: 2020 }, { sec: 'formacao', tipo: 'Mestrado', titulo: 'B', anoFim: 2018 }], 'ordem'),
    titulo: () => has([art({ titulo: 'GESTÃO DE RESÍDUOS SÓLIDOS' })], 'titulo', /maiúsculas/),
    instituicoes: () => has([art({ instituicao: 'Universidade de Pernambuco' }), { sec: 'premio', titulo: 'P', ano: 2020, instituicao: 'Universidade Pernambuco' }], 'instituicoes'),
    orientacoes: () => has([{ sec: 'orientacao', titulo: 'Dissertação X' }], 'orientacoes', /sem data de defesa/),
    idiomas: () => has([{ sec: 'idioma', titulo: 'Inglês' }], 'idiomas', /sem nível/),
    sem_ano: () => has([art({ ano: undefined })], 'sem_ano'),
    projetos: () => has([{ sec: 'projeto', titulo: 'Observatório', anoInicio: 2024, anoFim: 2022 }], 'projetos', /antes do início/),
    eventos: () => has([{ sec: 'evento', titulo: 'Congresso' }], 'eventos', /sem ano/),
    premios: () => has([{ sec: 'premio', titulo: 'Melhor tese', ano: 2025 }], 'premios', /sem instituição concedente/),
    contato: () => has([], 'contato', /e-mail/, { contato: {} }),
  };
  it('são 16', () => expect(Object.keys(CHECKS)).toHaveLength(16));
  for (const [id, fn] of Object.entries(casos)) it(id, fn);
  it('DOI divergente entre versões', () => has([art(), art({ doi: '10.1/b' })], 'duplicidade', /DOI divergente/));
  it('currículo em ordem não gera apontamento', () => { const f = run([art()]); expect(f).toEqual([]); expect(score(f)).toBe(100); });
  it('no PDF, campo ausente é "conferir"', () => expect(run([{ sec: 'idioma', titulo: 'Inglês' }], { fonte: 'pdf' }).find(f => f.check === 'idiomas')!.sev).toBe('info'));
});

const XML = `<?xml version="1.0" encoding="ISO-8859-1"?><CURRICULO-VITAE NUMERO-IDENTIFICADOR="1234567890123456" DATA-ATUALIZACAO="01102026">
<DADOS-GERAIS NOME-COMPLETO="Pessoa &amp; Teste" ORCID-ID=""><RESUMO-CV TEXTO-RESUMO-CV-RH="Resumo."/>
<FORMACAO-ACADEMICA-TITULACAO><MESTRADO NOME-CURSO="Engenharia" NOME-INSTITUICAO="UFPE" ANO-DE-INICIO="2018" ANO-DE-CONCLUSAO="2020" STATUS-DO-CURSO="CONCLUIDO"/></FORMACAO-ACADEMICA-TITULACAO>
<ATUACOES-PROFISSIONAIS><ATUACAO-PROFISSIONAL NOME-INSTITUICAO="UPE"><VINCULOS ANO-INICIO="2021" ENQUADRAMENTO-FUNCIONAL="Docente"/>
<ATIVIDADES-DE-PARTICIPACAO-EM-PROJETO><PARTICIPACAO-EM-PROJETO><PROJETO-DE-PESQUISA NOME-DO-PROJETO="Obs" ANO-INICIO="2024" ANO-FIM="2022"/></PARTICIPACAO-EM-PROJETO></ATIVIDADES-DE-PARTICIPACAO-EM-PROJETO></ATUACAO-PROFISSIONAL></ATUACOES-PROFISSIONAIS>
<IDIOMAS><IDIOMA DESCRICAO-DO-IDIOMA="Inglês"/></IDIOMAS><PREMIOS-TITULOS><PREMIO-TITULO NOME-DO-PREMIO-OU-TITULO="Destaque" ANO-DA-PREMIACAO="2025"/></PREMIOS-TITULOS></DADOS-GERAIS>
<PRODUCAO-BIBLIOGRAFICA><ARTIGOS-PUBLICADOS>
<ARTIGO-PUBLICADO><DADOS-BASICOS-DO-ARTIGO TITULO-DO-ARTIGO="Artigo repetido" ANO-DO-ARTIGO="2024" DOI="10.1/a"/><DETALHAMENTO-DO-ARTIGO TITULO-DO-PERIODICO-OU-REVISTA="Rev" ISSN="1"/><AUTORES NOME-PARA-CITACAO="TESTE, P."/></ARTIGO-PUBLICADO>
<ARTIGO-PUBLICADO><DADOS-BASICOS-DO-ARTIGO TITULO-DO-ARTIGO="Artigo repetido" ANO-DO-ARTIGO="2024" DOI="10.1/b"/></ARTIGO-PUBLICADO>
<ARTIGO-PUBLICADO><DADOS-BASICOS-DO-ARTIGO TITULO-DO-ARTIGO="Capítulo sobre água" ANO-DO-ARTIGO="2023"/><DETALHAMENTO-DO-ARTIGO TITULO-DO-PERIODICO-OU-REVISTA="In: SILVA (Org.)"/></ARTIGO-PUBLICADO>
</ARTIGOS-PUBLICADOS></PRODUCAO-BIBLIOGRAFICA>
<OUTRA-PRODUCAO><ORIENTACOES-CONCLUIDAS><ORIENTACOES-CONCLUIDAS-PARA-MESTRADO><DADOS-BASICOS-DE-ORIENTACOES-CONCLUIDAS-PARA-MESTRADO TITULO="Dissertação Y" ANO=""/><DETALHAMENTO-DE-ORIENTACOES-CONCLUIDAS-PARA-MESTRADO NOME-DO-ORIENTADO="Aluno"/></ORIENTACOES-CONCLUIDAS-PARA-MESTRADO></ORIENTACOES-CONCLUIDAS></OUTRA-PRODUCAO></CURRICULO-VITAE>`;

describe('XML do Lattes', () => {
  const cv = parseLattesXML(XML);
  it('lê identificação e itens', () => {
    expect([cv.nome, cv.lattesId, cv.atualizado]).toEqual(['Pessoa & Teste', '1234567890123456', '2026-10-01']);
    expect(cv.itens.find(i => i.sec === 'atuacao')).toMatchObject({ instituicao: 'UPE', titulo: 'Docente' });
    expect(cv.itens.find(i => i.sec === 'orientacao')).toMatchObject({ titulo: 'Dissertação Y', pessoa: 'Aluno' });
  });
  it('detecta os 7 achados do exemplo', () => {
    const e = runChecks(cv, { hoje }).map(f => f.evidencia).join('\n');
    for (const re of [/"Artigo repetido" \(2024\) aparece 2 vezes/, /capítulo de livro/, /sem data de defesa/, /DOI divergente/, /sem nível de proficiência/, /fim \(2022\) antes do início/, /sem instituição concedente/]) expect(e).toMatch(re);
  });
  it('recusa outro XML', () => expect(() => parseLattesXML('<a/>')).toThrow(/CURRICULO-VITAE/));
});

describe('PDF do Lattes (texto)', () => {
  const cv = parseLattesText(['Pessoa de Teste', 'ID Lattes: 1234567890123456', 'Formação acadêmica/titulação', '2018 - 2020 Mestrado em Engenharia. Universidade Federal, UF, Brasil.',
    'Idiomas', 'Inglês', 'Projetos de pesquisa', '2024 - 2022 Observatório', 'Artigos completos publicados em periódicos', '1.', 'TESTE, P. . Um artigo sobre água. Revista X, v. 1, 2024.']);
  it('separa as seções', () => {
    expect(cv.itens.map(i => i.sec)).toEqual(['formacao', 'idioma', 'projeto', 'artigo']);
    expect(cv.itens[3]).toMatchObject({ titulo: 'Um artigo sobre água', ano: 2024 });
    expect(runChecks(cv, { hoje }).some(f => f.check === 'projetos' && f.sev === 'crit')).toBe(true);
  });
  it('recusa outro PDF', () => expect(() => parseLattesText(['Nota fiscal'])).toThrow());
});

describe('selo "Conferido com o Lattes"', () => {
  const xml = { ...emptyCurriculo('xml') }, ok = { conferido: true, editado: false };
  it('só com Lattes importado e conferido', () => {
    expect(canSeal(xml, ok)).toBe(true);
    expect(canSeal({ ...xml, fonte: 'pdf' }, ok)).toBe(true);
    expect(canSeal(xml, { conferido: false, editado: false })).toBe(false);
  });
  it('nunca para dado digitado', () => {
    expect(canSeal(emptyCurriculo('manual'), ok)).toBe(false);
    expect(canSeal(xml, { conferido: true, editado: true })).toBe(false);
    expect(canSeal(null, ok)).toBe(false);
  });
});

describe('currículo gerado', () => {
  it('respeita período, ordem e seções ocultas, sem inventar', () => {
    const cv = { ...emptyCurriculo('xml'), itens: [art({ ano: 2010, titulo: 'Antigo' }), art()] };
    const o = { modelo: 'acad' as const, idioma: 'en' as const, periodo: 5, ordem: ORDERS.acad, ocultas: [], contato: true, resumo: true, competencias: '', anoAtual: 2026 };
    const b = buildCV(cv, o);
    expect(b.map(x => x.titulo)).toEqual(['Journal articles']);
    expect(b[0].entradas).toHaveLength(1);
  });
});

describe('leitura local de certificado', () => {
  const r = readLocal([{ n: 1, texto: 'CERTIFICADO Certificamos que Maria Exemplo da Silva participou da oficina "Agente de IA", promovida pelo Instituto Exemplo de Tecnologia em 12/08/2026, com carga horária de 3 horas. Recife, 15 de agosto de 2026.' }]);
  it('preenche o que está escrito', () => {
    const v = Object.fromEntries(Object.entries(r.campos!).map(([k, c]) => [k, c.valor]));
    expect(v).toMatchObject({ participante: 'Maria Exemplo da Silva', atividade: 'Agente de IA', tipo_atividade: 'Oficina', papel: 'Participante', carga_horaria: '3', data_inicio: '12/08/2026', data_emissao: '15 de agosto de 2026', instituicao_promotora: 'Instituto Exemplo de Tecnologia' });
    expect(r.enquadramento!.regra).toBe('formacao_complementar');
  });
  it('não inventa carga horária nem data', () => {
    const s = readLocal([{ n: 1, texto: 'Certificamos que João Teste participou do curso "Excel". Emitido em 02/10/2026.' }]);
    expect(s.campos!.carga_horaria).toBeUndefined();
    expect(s.campos!.data_inicio).toBeUndefined();
  });
});

describe('leitura local: participação em evento', () => {
  it('pega nome e tipo do evento sem inventar o que falta', () => {
    const r = readLocal([{ n: 1, texto: 'CERTIFICADO\nCertificamos que Pessoa Exemplo participou do\nII Congresso de Educação, realizado de 10 a 12 de maio de 2025,\ncom carga horária de 20 horas, promovido pela Universidade Modelo.' }]);
    expect(r.campos!.evento?.valor).toBe('II Congresso de Educação');
    expect(r.enquadramento!.regra).toBe('participacao_eventos');
    expect(r.enquadramento!.parametros).toEqual({ tipo_evento: 'Congresso', forma_participacao: 'Participante' });
    expect(r.campos!.codigo_validacao).toBeUndefined();
  });
  it('aceita algarismo romano mal reconhecido pelo OCR', () => {
    const r = readLocal([{ n: 1, texto: 'Certificamos que Pessoa Exemplo participou do Il Congresso de Educacao, realizado em 2025.' }], true);
    expect(r.campos!.evento?.valor).toMatch(/Congresso de Educacao$/);
  });
});
