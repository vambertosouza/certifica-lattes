/** Cabeçalhos aplicados a HTML, recursos estáticos e respostas da API. */
export function secureResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Content-Security-Policy', [
    "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
    "form-action 'self'", "script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
    "connect-src 'self' data: blob: https://challenges.cloudflare.com", "worker-src 'self' blob:",
    "frame-src https://challenges.cloudflare.com", "manifest-src 'self'",
  ].join('; '));
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** Contrato mínimo do binding Cloudflare: não é uma cota financeira global. */
export interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }

/** Lê corpos em fluxo: não aloca todo um pedido enorme antes de conferir o limite. */
export async function limitedText(req: Request, maxBytes: number): Promise<string> {
  if (Number(req.headers.get('content-length') || 0) > maxBytes) throw new Error('grande');
  if (!req.body) return '';
  const reader = req.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error('grande'); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}
