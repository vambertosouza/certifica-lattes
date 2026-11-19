import type { AIProvider, ReadInput, ReadOutput } from './types';

/**
 * Provedor simulado, para desenvolvimento e prévias sem chave de API.
 * Devolve uma leitura fixa e marcada como simulada; não lê o documento de verdade.
 */
export class SimulatedProvider implements AIProvider {
  readonly nome = 'simulado';
  async read(input: ReadInput, modelo: string): Promise<ReadOutput> {
    const temTexto = /<<<DOCUMENTO\n(?!\(sem camada)/.test(input.text);
    const out = {
      legibilidade: 'boa', orientacao: 'normal', tipo_documento: 'certificado',
      resumo: 'Leitura simulada: o serviço de IA não está ligado nesta instalação.',
      confianca_extracao: 'media',
      campos: {
        atividade: { valor: 'Atividade de exemplo (leitura simulada)', status: 'conferir', trecho: '', pagina: 1 },
        tipo_atividade: { valor: 'Curso', status: 'conferir', trecho: '', pagina: 1 },
        papel: { valor: 'Participante', status: 'conferir', trecho: '', pagina: 1 },
      },
      enquadramento: {
        regra: 'formacao_complementar', confianca: 'media',
        justificativa: 'Sugestão fixa da leitura simulada, usada só para testar o fluxo.',
        parametros: { nivel_formacao: 'Curso de curta duração' }, alternativa: null,
        confirmar: ['Esta é uma leitura simulada. Preencha os campos a partir do documento.'],
      },
      alertas: [`Leitura simulada (${input.images.length} imagem(ns), ${temTexto ? 'com' : 'sem'} texto).`],
    };
    return { text: JSON.stringify(out), modelo: `simulado:${modelo}`, tokensEntrada: 0, tokensSaida: 0 };
  }
}
