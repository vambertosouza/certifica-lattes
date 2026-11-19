/** Exemplos fictícios da demonstração (os mesmos da 1.0.0). Também servem de casos de teste. */
import type { Analysis, Classification, DocMeta, FieldValue, FieldStatus } from './types';
import { emptyFields, newAnalysis } from './fields';
import { suggestComplementar } from './core';

export interface DemoSpec {
  name: string; lines: string[]; blur?: boolean; meta: DocMeta;
  fields: Record<string, FieldValue>; cls: Omit<Classification, 'origem'>; alertas: string[];
}

function F(valor: string, trecho = '', status?: FieldStatus, pagina = 1): FieldValue {
  return { valor, status: status || (valor ? 'confirmado' : 'ausente'), trecho, pagina: valor || status === 'conferir' ? pagina : null };
}

export const DEMOS: DemoSpec[] = [
  {name:'exemplo-A-oficina-agente-ia.pdf', lines:['CERTIFICADO','Certificamos que Maria Exemplo da Silva participou da','oficina "Agente de IA e Automação", promovida pelo','Instituto Exemplo de Tecnologia em 12/08/2026,','com carga horária de 3 horas.','Recife, 15 de agosto de 2026.'],
   meta:{legibilidade:'boa',resumo:'Comprova a participação em uma oficina de 3 horas.',confianca_extracao:'alta'},
   fields:{participante:F('Maria Exemplo da Silva','Certificamos que Maria Exemplo da Silva participou'),atividade:F('Agente de IA e Automação','oficina "Agente de IA e Automação"'),tipo_atividade:F('Oficina','participou da oficina'),papel:F('Participante','participou da oficina'),instituicao_promotora:F('Instituto Exemplo de Tecnologia','promovida pelo Instituto Exemplo de Tecnologia'),instituicao_emissora:F('Instituto Exemplo de Tecnologia','promovida pelo Instituto Exemplo de Tecnologia','conferir'),carga_horaria:F('3','com carga horária de 3 horas'),carga_horaria_unidade:F('horas','com carga horária de 3 horas'),data_inicio:F('12/08/2026','Instituto Exemplo de Tecnologia em 12/08/2026'),data_emissao:F('15/08/2026','Recife, 15 de agosto de 2026'),cidade:F('Recife','Recife, 15 de agosto de 2026.')},
   cls:{regra:'formacao_complementar',justificativa:'Oficina frequentada como participante, com carga horária definida.',confianca:'alta',parametros:{nivel_formacao:'Curso de curta duração'},alternativa:null,confirmar:[]}, alertas:[]},
  {name:'exemplo-B-mentoria-empreendedorismo.pdf', lines:['DECLARAÇÃO','Declaramos que Maria Exemplo da Silva atuou como mentora','na Jornada Empreender Exemplo 2026, realizada pela','Incubadora Exemplo, de março a junho de 2026,','totalizando 20 horas de mentoria.'],
   meta:{legibilidade:'boa',resumo:'Comprova a atuação como mentora em uma jornada de empreendedorismo, sem detalhar as atividades.',confianca_extracao:'alta'},
   fields:{participante:F('Maria Exemplo da Silva','Declaramos que Maria Exemplo da Silva atuou como mentora'),atividade:F('Mentoria na Jornada Empreender Exemplo 2026','atuou como mentora na Jornada Empreender Exemplo 2026'),tipo_atividade:F('Mentoria','atuou como mentora'),papel:F('Mentor','atuou como mentora'),evento:F('Jornada Empreender Exemplo 2026','na Jornada Empreender Exemplo 2026'),instituicao_promotora:F('Incubadora Exemplo','realizada pela Incubadora Exemplo'),instituicao_emissora:F('Incubadora Exemplo','Declaramos','conferir'),carga_horaria:F('20','totalizando 20 horas de mentoria'),carga_horaria_unidade:F('horas','totalizando 20 horas de mentoria'),data_inicio:F('03/2026','de março a junho de 2026'),data_fim:F('06/2026','de março a junho de 2026')},
   cls:{regra:'assessoria_consultoria',justificativa:'Mentoria prestada a empreendedores tem natureza de apoio técnico especializado. O documento não descreve as entregas, então a seção depende da sua confirmação.',confianca:'media',parametros:{natureza:'Consultoria'},alternativa:{regra:'outras_informacoes',motivo:'Se a mentoria não envolveu trabalho técnico especializado, registre em Outras informações relevantes.'},confirmar:['Descreva o que foi feito na mentoria (temas, número de equipes, entregas).','Informe a duração em meses; o certificado traz horas.']}, alertas:['O documento não detalha a atividade de mentoria.']},
  {name:'exemplo-C-embaixadores-lei-do-bem.pdf', lines:['CERTIFICADO','Certificamos que Maria Exemplo da Silva concluiu o','Workshop de Formação Inicial de Embaixadores da Lei do Bem,','realizado em 10/09/2026, com carga horária de 8 horas.','Emitido em 20/09/2026.'],
   meta:{legibilidade:'boa',resumo:'Comprova a conclusão de um workshop de formação; não comprova nomeação como embaixadora.',confianca_extracao:'alta'},
   fields:{participante:F('Maria Exemplo da Silva','Certificamos que Maria Exemplo da Silva concluiu'),atividade:F('Workshop de Formação Inicial de Embaixadores da Lei do Bem','concluiu o Workshop de Formação Inicial de Embaixadores da Lei do Bem'),tipo_atividade:F('Workshop','Workshop de Formação Inicial'),papel:F('Participante','concluiu o Workshop'),carga_horaria:F('8','com carga horária de 8 horas'),carga_horaria_unidade:F('horas','com carga horária de 8 horas'),data_inicio:F('10/09/2026','realizado em 10/09/2026'),data_emissao:F('20/09/2026','Emitido em 20/09/2026.')},
   cls:{regra:'formacao_complementar',justificativa:'Workshop de capacitação concluído como participante, com carga horária.',confianca:'alta',parametros:{nivel_formacao:'Curso de curta duração'},alternativa:null,confirmar:['Informe a instituição promotora, que não aparece no texto.']}, alertas:[]},
  {name:'exemplo-D-unidade-ciberseguranca.png', lines:['CERTIFICADO DE CONCLUSÃO','Maria Exemplo da Silva concluiu a unidade','E-mail: Intermediário','do curso Noções básicas de cibersegurança.','Emitido em 02/10/2026.'],
   meta:{legibilidade:'boa',resumo:'Comprova a conclusão de uma unidade do curso Noções básicas de cibersegurança, sem carga horária.',confianca_extracao:'alta'},
   fields:{participante:F('Maria Exemplo da Silva','Maria Exemplo da Silva concluiu a unidade'),atividade:F('E-mail: Intermediário','concluiu a unidade E-mail: Intermediário'),tipo_atividade:F('Unidade de curso','concluiu a unidade'),papel:F('Participante','concluiu a unidade'),programa_maior:F('Noções básicas de cibersegurança','do curso Noções básicas de cibersegurança'),data_emissao:F('02/10/2026','Emitido em 02/10/2026.')},
   cls:{regra:'formacao_complementar',justificativa:'Unidade concluída como aluna de um curso; cabe em Formação complementar, mantendo a unidade no título.',confianca:'media',parametros:{nivel_formacao:'Curso de curta duração'},alternativa:null,confirmar:['Informe a carga horária, se tiver outra comprovação.','Informe a instituição promotora.']}, alertas:[]},
  {name:'exemplo-E-foto-ilegivel.jpg', lines:['C RT  IC  D','...  ...  part  ip  ...','.. h  ras ...'], blur:true,
   meta:{legibilidade:'ilegivel',resumo:'A foto está desfocada; não foi possível ler o documento com segurança.',confianca_extracao:'baixa'},
   fields:{atividade:F('','', 'conferir'),carga_horaria:F('','', 'conferir'),participante:F('','', 'conferir')},
   cls:{regra:null,justificativa:'Sem leitura confiável não há como sugerir uma seção.',confianca:'baixa',parametros:{},alternativa:null,confirmar:['Envie uma foto nítida ou o PDF original.']}, alertas:['Texto desfocado em toda a imagem.']},
];

/** Monta a análise de um exemplo, como se tivesse vindo da leitura. */
export function demoAnalysis(dm: DemoSpec, id: string): Analysis {
  const d = newAnalysis(id, dm.name);
  d.demo = true; d.meta = { ...dm.meta };
  d.fields = { ...emptyFields(), ...structuredClone(dm.fields) };
  d.cls = { ...structuredClone(dm.cls), parametros: { ...dm.cls.parametros }, origem: 'leitura' } as Classification;
  d.aiAlerts = [...dm.alertas];
  d.complementar = suggestComplementar(d);
  return d;
}
