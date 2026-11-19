/** Remove acentos e passa para minúsculas, para comparações tolerantes. */
export const norm = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Primeiro ano (19xx ou 20xx) encontrado no texto. */
export const year = (s: unknown): string => (String(s ?? '').match(/\b(19|20)\d{2}\b/) || [''])[0];
export const fmtDate = (iso: string): string => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || ''); };
export const slug = (s: string): string => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'certificado';
/** CPF em qualquer formatação comum. */
export const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
/** Remove CPF de qualquer texto que vá para uma saída (guia, CSV, JSON). */
export const clean = (s: unknown): string => String(s ?? '').replace(CPF, '[removido]');
export function oneOf<T extends string>(v: unknown, list: readonly T[], dflt: T): T {
  const n = norm(v); return list.find(x => norm(x) === n) ?? dflt;
}
