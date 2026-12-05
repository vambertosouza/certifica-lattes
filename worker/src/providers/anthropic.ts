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
  private fetchImpl: typeof fetch;
  /**
   * O fetch do Cloudflare não pode ser chamado como método de outro objeto ("Illegal invocation"):
   * por isso ele é embrulhado numa função solta.
   */
  constructor(private apiKey: string, fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ? (i, init) => fetchImpl(i, init) : (i, init) => fetch(i, init);
  }

  async read(input: ReadInput, modelo: string, signal?: AbortSignal): Promise<ReadOutput> {
    const content = [
      ...input.images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } })),
      { type: 'text', text: input.text },
    ];
    const res = await this.fetchImpl(API, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-api-key': this.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: modelo,
        max_tokens: 4096,
        // sem "temperature": os modelos Claude 5 recusam esse parâmetro
        // As instruções são iguais em toda leitura: o cache reduz o custo da entrada.
        system: [{ type: 'text', text: input.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content }],
      }),
    });
    let body: AnthropicResponse = {};
    try { body = await res.json() as AnthropicResponse; } catch { /* corpo vazio */ }
    if (!res.ok) {
      const retry = res.status === 429 || res.status === 529 || res.status >= 500;
      throw new ProviderError(`Anthropic ${res.status}: ${body.error?.type || 'erro'}: ${(body.error?.message || '').slice(0, 200)}`, res.status === 400 ? 422 : 502, retry);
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
