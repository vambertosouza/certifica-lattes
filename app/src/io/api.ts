/** Cliente do serviço de leitura (Worker). */
import { MAX_IMAGES, type LerRequest, type LerResponse, type LerErro } from '@cl/shared';
import { S, type AppDoc } from '../state';
import { blobToBase64 } from './files';

/** Endereço do serviço. Vazio = mesmo domínio do app. */
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '';

export async function checkHealth(): Promise<void> {
  try {
    const r = await fetch(`${BASE}/api/saude`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json() as { leitura: 'ativa' | 'simulada' | 'desligada'; limiteDiario: number; turnstile: boolean };
    S.api.estado = j.leitura; S.api.limiteDiario = j.limiteDiario; S.api.turnstile = j.turnstile;
  } catch { S.api.estado = 'offline'; }
}

export class ApiError extends Error { constructor(readonly codigo: string, msg: string) { super(msg); } }

export async function lerDocumento(doc: AppDoc, signal: AbortSignal, turnstile?: string): Promise<LerResponse> {
  const imgs = doc.pages.filter(p => p.blob).slice(0, MAX_IMAGES);
  const body: LerRequest = {
    imagens: await Promise.all(imgs.map(p => blobToBase64(p.blob!))),
    paginas: doc.pages.filter(p => p.text).map(p => ({ n: p.n, texto: p.text })),
    totalPaginas: doc.pageCount,
    textoDeOCR: doc.pages.some(p => p.ocr),
    turnstile,
  };
  let r: Response;
  try {
    r = await fetch(`${BASE}/api/ler`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new ApiError('cancelado', 'Leitura interrompida.');
    throw new ApiError('rede', 'Sem conexão com o serviço de leitura. Confira a internet e tente de novo.');
  }
  let j: LerResponse | LerErro;
  try { j = await r.json(); } catch { throw new ApiError('resposta_invalida', 'O serviço de leitura respondeu fora do formato esperado.'); }
  if (!j.ok) throw new ApiError(j.codigo, j.mensagem + (j.detalhe ? ` (detalhe técnico: ${j.detalhe})` : ''));
  if (typeof j.restantesHoje === 'number') S.api.restantes = j.restantesHoje;
  return j;
}
