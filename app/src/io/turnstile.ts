/** Proteção contra robôs (Cloudflare Turnstile), usada só quando o serviço pedir. */
import { ApiError } from './api';

const SITEKEY = import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined;
let loader: Promise<any> | null = null;

function load(): Promise<any> {
  if (!loader) loader = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = () => res((window as any).turnstile); s.onerror = () => { loader = null; rej(new Error('Turnstile não carregou')); };
    document.head.appendChild(s);
  });
  return loader;
}

/** Erros que o Turnstile tolera antes de o app desistir: ele mesmo tenta de novo a cada 8 s. */
const MAX_ERROS = 3;
/** Teto de espera, para a leitura nunca ficar parada (inclui o tempo de a pessoa marcar a caixa, se ela aparecer). */
const ESPERA_MAX_MS = 120_000;

function falha(codigo: string): Error {
  const dica = codigo.startsWith('110') && codigo !== '110600' ? 'É um problema de configuração do site, não do seu documento.'
    : 'Recarregue a página ou tente em uma janela anônima, sem extensões nem VPN.';
  return new Error(`a verificação de segurança falhou (código ${codigo}). ${dica} Você também pode preencher manualmente.`);
}

export async function getTurnstileToken(signal?: AbortSignal): Promise<string | undefined> {
  if (!SITEKEY) return undefined;
  const ts = await load();
  const cancelado = () => new ApiError('cancelado', 'Leitura interrompida.');
  if (signal?.aborted) throw cancelado();
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:30';
  document.body.appendChild(box);
  let widgetId: string | undefined, prazo: ReturnType<typeof setTimeout> | undefined, parar: (() => void) | undefined;
  try {
    return await new Promise<string>((res, rej) => {
      let erros = 0;
      parar = () => rej(cancelado());
      signal?.addEventListener('abort', parar);
      prazo = setTimeout(() => rej(falha('tempo esgotado')), ESPERA_MAX_MS);
      widgetId = ts.render(box, {
        sitekey: SITEKEY, action: 'ler', appearance: 'interaction-only', callback: res,
        'error-callback': (codigo?: string | number) => {
          const c = String(codigo ?? 'desconhecido');
          // 1101xx e 110200 (chave ou domínio) não se resolvem com nova tentativa.
          const definitivo = c.startsWith('1101') || c === '110200';
          if (definitivo || ++erros >= MAX_ERROS) rej(falha(c));
          return false; // o Turnstile registra o código no console e tenta de novo
        },
        'unsupported-callback': () => rej(falha('navegador sem suporte')),
      });
    });
  } finally {
    clearTimeout(prazo);
    if (parar) signal?.removeEventListener('abort', parar);
    if (widgetId !== undefined) ts.remove(widgetId);
    box.remove();
  }
}
