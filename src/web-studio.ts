import { type IncomingMessage, type ServerResponse } from 'node:http';
import { STUDIO_PAGE } from './studio-page.js';

export type StudioRequest = {
  link: string;
  start?: string;
  end?: string;
  mode: 'som' | 'fig';
  fit: 'cortar' | 'inteiro';
  loadedId?: string;
};
export type StudioLoaded = { id: string; video: Buffer; durationMs: number; title?: string; notice?: string };
export type StudioPreview = {
  id: string;
  sticker: Buffer;
  audio?: Buffer;
  video: Buffer;
  durationMs: number;
  title?: string;
  notice?: string;
};
export type StudioTarget = { id: string; name: string };
export type StudioSendRequest = { id: string; kind: 'own' | 'group' | 'phone'; target?: string };
export type StudioOptions = {
  online(): boolean;
  load(request: StudioRequest): Promise<StudioLoaded>;
  getLoaded(id: string): StudioLoaded | undefined;
  prepare(request: StudioRequest): Promise<StudioPreview>;
  getPreview(id: string): StudioPreview | undefined;
  targets(): Promise<StudioTarget[]>;
  send(request: StudioSendRequest): Promise<{ withSound: boolean; to: string; notice?: string }>;
  onError?(error: unknown): void;
};

const MAX_REQUEST_BYTES = 4096;
const NO_CACHE = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };

async function jsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    const chunk = Buffer.from(part as Buffer);
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) throw new StudioError('Pedido grande demais.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
  catch { throw new StudioError('Não entendi os dados enviados pela página.'); }
}

export class StudioError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function studioPage(res: ServerResponse): void {
  res.writeHead(200, { ...NO_CACHE, 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; media-src 'self' blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
  res.end(STUDIO_PAGE);
}

/** Chamado pela página do QR após conferir a chave de acesso. */
export async function handleStudioRequest(req: IncomingMessage, res: ServerResponse, options: StudioOptions, url: URL): Promise<boolean> {
  if (!url.pathname.startsWith('/estudio/')) return false;
  const reply = (status: number, body: object) => {
    res.writeHead(status, { ...NO_CACHE, 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  if (req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) throw new Error('origem diferente');
    } catch {
        reply(403, { ok: false, erro: 'Abra esta página pelo link com chave mostrado na janela do bot.' });
      return true;
    }
  }
  if (!options.online()) { reply(503, { ok: false, erro: 'O WhatsApp ainda não conectou.' }); return true; }
  try {
    if (req.method === 'GET' && url.pathname === '/estudio/estado') {
      reply(200, { ok: true, online: true });
      return true;
    }
    if (req.method === 'GET' && url.pathname === '/estudio/destinos') {
      reply(200, { ok: true, grupos: await options.targets() });
      return true;
    }
    const asset = /^\/estudio\/(carregado|previa)\/([a-f0-9]{32})\/video$/.exec(url.pathname);
    if (req.method === 'GET' && asset) {
      const content = asset[1] === 'carregado' ? options.getLoaded(asset[2]!) : options.getPreview(asset[2]!);
      if (!content) throw new StudioError('O vídeo venceu. Carregue o trecho de novo.', 404);
      const video = content.video;
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Number(range[2]) : video.length - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || end >= video.length) {
          res.writeHead(416, { ...NO_CACHE, 'content-range': `bytes */${video.length}` });
          res.end();
          return true;
        }
        res.writeHead(206, { ...NO_CACHE, 'content-type': 'video/mp4', 'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${video.length}`, 'content-length': end - start + 1 });
        res.end(video.subarray(start, end + 1));
      } else {
        res.writeHead(200, { ...NO_CACHE, 'content-type': 'video/mp4', 'accept-ranges': 'bytes',
          'content-length': video.length });
        res.end(video);
      }
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/estudio/carregar') {
      const body = await jsonBody(req) as Partial<StudioRequest>;
      if (typeof body.link !== 'string' || body.link.length > 2048) throw new StudioError('Cole um link válido.');
      if (body.mode !== 'som' && body.mode !== 'fig') throw new StudioError('Escolha o tipo de figurinha.');
      const loaded = await options.load({ link: body.link, mode: body.mode,
        fit: body.fit === 'inteiro' ? 'inteiro' : 'cortar',
        start: typeof body.start === 'string' ? body.start : undefined,
        end: typeof body.end === 'string' ? body.end : undefined });
      reply(200, { ok: true, id: loaded.id, durationMs: loaded.durationMs, title: loaded.title, notice: loaded.notice });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/estudio/preparar') {
      const body = await jsonBody(req) as Partial<StudioRequest>;
      if (typeof body.link !== 'string' || body.link.length > 2048) throw new StudioError('Cole um link válido.');
      if (body.mode !== 'som' && body.mode !== 'fig') throw new StudioError('Escolha o tipo de figurinha.');
      const request: StudioRequest = {
        link: body.link, mode: body.mode, fit: body.fit === 'inteiro' ? 'inteiro' : 'cortar',
        start: typeof body.start === 'string' ? body.start : undefined,
        end: typeof body.end === 'string' ? body.end : undefined,
        loadedId: typeof body.loadedId === 'string' ? body.loadedId : undefined,
      };
      const preview = await options.prepare(request);
      reply(200, { ok: true, id: preview.id, withSound: !!preview.audio, durationMs: preview.durationMs,
        title: preview.title, notice: preview.notice });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/estudio/enviar') {
      const body = await jsonBody(req) as Partial<StudioSendRequest>;
      if (!/^[a-f0-9]{32}$/.test(body.id ?? '') || !['own', 'group', 'phone'].includes(body.kind ?? ''))
        throw new StudioError('Escolha uma prévia e um destino.');
      const result = await options.send({ id: body.id!, kind: body.kind!, target: body.target });
      reply(200, { ok: true, ...result });
      return true;
    }
    throw new StudioError('Página não encontrada.', 404);
  } catch (error) {
    if (error instanceof StudioError) { reply(error.status, { ok: false, erro: error.message }); return true; }
    options.onError?.(error);
    reply(500, { ok: false, erro: error instanceof Error ? error.message : 'Não consegui completar o pedido.' });
    return true;
  }
}
