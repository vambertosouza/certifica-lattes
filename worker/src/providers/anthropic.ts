import { type AIProvider, type ReadInput, type ReadOutput, ProviderError } from './types';

const API = 'https://api.anthropic.com/v1/messages';

interface AnthropicResponse {
  content?: { type: string; text?: string }[];
  model?: string;
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
  error?: { type?: string; message?: string };
}

/** Adaptador para a API de mensagens da Anthropic (Claude). */
export class AnthropicProvider implements AIProvider {
  readonly nome = 'anthropic';
  private apiKey: string;
  private fetchImpl: typeof fetch;
  constructor(apiKey: string, fetchImpl?: typeof fetch) {
    // No Cloudflare, `fetch` guardado como propriedade e chamado como método
    // dá "Illegal invocation". Por isso é sempre chamado solto.
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
    // Espaços ou quebras de linha coladas junto com a chave invalidam o cabeçalho.
    this.apiKey = apiKey.trim();
  }

  async read(input: ReadInput, modelo: string, signal?: AbortSignal): Promise<ReadOutput> {
    const content = [
      ...input.images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } })),
      { type: 'text', text: input.text },
    ];
    let res: Response;
    try {
      res = await this.fetchImpl(API, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: modelo,
        max_tokens: 4096,
        // Sem temperature/top_p/top_k: os modelos 5.5 recusam esses parâmetros (erro 400).
        // As instruções são iguais em toda leitura: o cache reduz o custo da entrada.
        system: [{ type: 'text', text: input.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content }],
      }),
      });
    } catch (e) {
      const msg = String((e as Error)?.message || e).slice(0, 120);
      throw new ProviderError(`Anthropic: falha de rede (${msg})`, 0, 'rede', msg);
    }
    let body: AnthropicResponse = {};
    try { body = await res.json() as AnthropicResponse; } catch { /* corpo vazio */ }
    if (!res.ok) {
      const tipo = body.error?.type || 'erro';
      throw new ProviderError(`Anthropic ${res.status}: ${tipo}`, res.status, tipo, String(body.error?.message || '').slice(0, 160));
    }
    const text = (body.content || []).filter(c => c.type === 'text').map(c => c.text || '').join('');
    const u = body.usage || {};
    return {
      text, modelo: body.model || modelo,
      tokensEntrada: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
      tokensSaida: u.output_tokens || 0,
    };
  }
}
