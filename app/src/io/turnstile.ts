/** Proteção contra robôs (Cloudflare Turnstile), usada só quando o serviço pedir. */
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

export async function getTurnstileToken(acao = 'ler'): Promise<string | undefined> {
  if (!SITEKEY) return undefined;
  const ts = await load();
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:30';
  document.body.appendChild(box);
  let widgetId: string | undefined;
  try {
    return await new Promise<string>((res, rej) => {
      widgetId = ts.render(box, { sitekey: SITEKEY, action: acao, appearance: 'interaction-only', callback: res, 'error-callback': () => rej(new Error('verificação falhou')) });
    });
  } finally {
    if (widgetId !== undefined) ts.remove(widgetId);
    box.remove();
  }
}
