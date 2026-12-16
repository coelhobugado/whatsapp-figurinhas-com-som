import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { clipLength, parseTime } from './commands.js';
import { createAnimatedSticker, MAX_INPUT_BYTES, MAX_SECONDS } from './convert.js';
import { animatedWebpSupported, ConversionError, ffmpeg, probe, withTempDir } from './ffmpeg.js';
import { downloadFromLink, findLink, LinkError, youtubeStart } from './link-download.js';
import { type FairQueue, withTimeout } from './queue.js';
import { stickerToVideo } from './sticker-export.js';
import { STUDIO_PAGE } from './studio-page.js';
import { log } from './terminal.js';
import { type StickerMetadata } from './webp.js';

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
  /** Prévia em MP4. Falta quando o FFmpeg não lê WebP animado (antes do 9.0): aí a página mostra a figurinha e o som direto. */
  video?: Buffer;
  durationMs: number;
  title?: string;
  notice?: string;
};
export type StudioTarget = { id: string; name: string };
export type StudioSendRequest = { id: string; kind: 'own' | 'group' | 'number'; target?: string };
/** A lista exibida no navegador não autoriza o envio; a escolha é conferida novamente no servidor. */
export function studioTargetAllowed(request: StudioSendRequest, numbers: string[], activeGroups: string[]): boolean {
  if (request.kind === 'own') return true;
  if (request.kind === 'number') return !!request.target && numbers.includes(request.target);
  return !!request.target && activeGroups.includes(request.target);
}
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
const NO_CACHE = { 'cache-control': 'no-store' };
const PREVIEW_MS = 5 * 60_000;

export type StudioItem = { preview: StudioPreview; source: Buffer; start: number; seconds: number; fit: 'cortar' | 'inteiro'; created: number };
export type StudioController = Pick<StudioOptions, 'load' | 'getLoaded' | 'prepare' | 'getPreview'> & {
  getItem(id: string): StudioItem | undefined;
  discard(id: string): void;
  busy(): boolean;
};

/** Conversão e prévias do estúdio. O bot só fornece a fila, os metadados e as funções de envio. */
export function createStudioController(queue: FairQueue, meta: StickerMetadata, timeoutMs: number): StudioController {
  let loaded: (StudioLoaded & { key: string; source: Buffer; start: number; seconds: number; fit: 'cortar' | 'inteiro'; created: number }) | undefined;
  let item: StudioItem | undefined;
  let processing = false;
  // Um pedido que estourou o tempo continua rodando; a geração impede que ele apague um pedido mais novo.
  let generation = 0;
  const key = (r: StudioRequest) => JSON.stringify([r.link.trim(), r.start?.trim() ?? '', r.end?.trim() ?? '', r.mode, r.fit]);
  const getLoaded = (id: string) => {
    if (loaded && Date.now() - loaded.created > PREVIEW_MS) loaded = undefined;
    return loaded?.id === id ? loaded : undefined;
  };
  const getItem = (id: string) => {
    if (item && Date.now() - item.created > PREVIEW_MS) item = undefined;
    return item?.preview.id === id ? item : undefined;
  };
  const queued = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
    if (processing) throw new StudioError('O estúdio está ocupado. Aguarde um instante.', 429);
    processing = true;
    try {
      return await new Promise<T>((resolve, reject) => {
        const id = `estudio-${name}-${randomBytes(8).toString('hex')}`;
        const added = queue.add({ id, chat: 'estudio-web', person: 'estudio-web' }, async () => {
          try { resolve(await withTimeout(work, timeoutMs - 5000)); } catch (error) { reject(error); }
        });
        if (added.status === 'refused') reject(new StudioError('A fila está cheia. Tente de novo em instantes.', 429));
      });
    } finally { processing = false; }
  };
  const load = (request: StudioRequest) => queued('carregar', async () => {
    const mine = ++generation;
    loaded = undefined;
    item = undefined;
    try {
      const link = findLink(request.link.trim());
      if (!link) throw new StudioError('Cole um link do YouTube, TikTok, Instagram ou X.');
      const start = request.start ? parseTime(request.start) : (link.platform === 'youtube' ? youtubeStart(link.url) : undefined) ?? 0;
      if (start === undefined) throw new StudioError('Não entendi o início do trecho. Exemplo: 0:42.');
      const end = request.end ? parseTime(request.end) : undefined;
      if (request.end && end === undefined) throw new StudioError('Não entendi o fim do trecho. Exemplo: 1:05.');
      if (end !== undefined && end <= start) throw new StudioError('O fim precisa vir depois do início.');
      const requested = end === undefined ? undefined : end - start;
      const seconds = clipLength(request.mode === 'som' ? 'som' : 'figurinha', false, requested);
      if (seconds < 0.2) throw new StudioError('O trecho é curto demais. Use pelo menos 0,2 segundo.');
      log.info('estúdio: carregando trecho', `${link.platform} · ${start.toFixed(1)}–${(start + seconds).toFixed(1)} s`);
      const downloaded = await downloadFromLink(link, { maxBytes: MAX_INPUT_BYTES, clip: { start, seconds },
        log: message => log.warn('link do estúdio', message) });
      const localStart = downloaded.startApplied ? 0 : start;
      const video = await withTempDir(async dir => {
        const input = join(dir, 'entrada.media'), output = join(dir, 'trecho.mp4');
        await writeFile(input, downloaded.buffer);
        const sourceInfo = await probe(input);
        const expected = Math.min(seconds, Math.max(0, (sourceInfo.durationSec ?? (localStart + seconds)) - localStart));
        await ffmpeg(['-loglevel', 'error', '-ss', localStart.toFixed(3), '-i', input, '-t', seconds.toFixed(3),
          '-map', '0:v:0', '-map', '0:a:0?',
          '-vf', 'fps=24,scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p',
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '27', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', output], 120_000);
        const info = await probe(output);
        const durationMs = Math.round((info.durationSec ?? 0) * 1000);
        const data = await readFile(output);
        if (!info.hasVideo || durationMs < 200 || data.length < 10_000 || Math.abs(durationMs / 1000 - expected) > 2)
          throw new StudioError('Não consegui preparar o trecho para o navegador. Tente outro link ou trecho.');
        return { data, durationMs };
      });
      const result = { id: randomBytes(16).toString('hex'), video: video.data, durationMs: video.durationMs,
        title: downloaded.title, notice: requested !== undefined && requested > seconds ? `Usei ${seconds} s: esse é o limite para esta figurinha.` : undefined,
        key: key(request), source: downloaded.buffer, start: localStart, seconds, fit: request.fit, created: Date.now() };
      if (mine === generation) loaded = result;
      return result;
    } catch (error) {
      log.fail('estúdio: falha ao carregar vídeo', error instanceof Error ? error.message : String(error));
      if (error instanceof ConversionError || error instanceof LinkError) throw new StudioError(error.message);
      throw error;
    }
  });
  const prepare = (request: StudioRequest) => queued('preparar', async () => {
    const mine = ++generation;
    item = undefined;
    const source = request.loadedId && getLoaded(request.loadedId);
    if (!source || source.key !== key(request)) throw new StudioError('Carregue o vídeo e confira o trecho antes de preparar a figurinha.');
    try {
      // A figurinha usa o arquivo baixado diretamente; o MP4 da página não reduz sua qualidade.
      let result = await createAnimatedSticker(source.source, { fit: source.fit, meta, withAudio: request.mode === 'som',
        startSeconds: source.start, maxSeconds: source.seconds });
      const audio = request.mode === 'som' && result.audio && !result.audioSilent ? result.audio : undefined;
      if (!audio && result.soundOnly) result = await createAnimatedSticker(source.source, { fit: source.fit, meta,
        startSeconds: source.start, maxSeconds: Math.min(source.seconds, MAX_SECONDS) });
      const video = await animatedWebpSupported() ? (await stickerToVideo(result.sticker, { audio })).video : undefined;
      const preview: StudioPreview = { id: randomBytes(16).toString('hex'), sticker: result.sticker, audio,
        video, durationMs: result.durationMs,
        title: source.title, notice: request.mode === 'som' && !audio ? 'Esse trecho saiu sem áudio utilizável.' : source.notice };
      if (mine === generation) item = { preview, source: source.source, start: source.start, seconds: source.seconds, fit: source.fit, created: Date.now() };
      return preview;
    } catch (error) {
      if (error instanceof ConversionError || error instanceof LinkError) throw new StudioError(error.message);
      throw error;
    }
  });
  return { load, getLoaded, prepare, getPreview: id => getItem(id)?.preview, getItem,
    discard: id => { if (item?.preview.id === id) item = undefined; }, busy: () => processing };
}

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

export function studioPage(res: ServerResponse, authScript = ''): void {
  res.writeHead(200, { ...NO_CACHE, 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
  res.end(STUDIO_PAGE.replace('</head>', `${authScript}</head>`));
}

/** Rotas do estúdio; a entrada local confere Host, Origin e autorização antes de chamar. */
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
      reply(403, { ok: false, erro: 'Abra o estúdio em http://localhost:3998/estudio.' });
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
      reply(200, { ok: true, destinos: await options.targets() });
      return true;
    }
    const asset = /^\/estudio\/(carregado|previa)\/([a-f0-9]{32})\/(video|figurinha|som)$/.exec(url.pathname);
    if (req.method === 'GET' && asset) {
      const preview = asset[1] === 'previa' ? options.getPreview(asset[2]!) : undefined;
      const content = asset[3] === 'figurinha' ? preview?.sticker : asset[3] === 'som' ? preview?.audio
        : asset[1] === 'carregado' ? options.getLoaded(asset[2]!)?.video : preview?.video;
      if (!content) throw new StudioError('O vídeo venceu. Carregue o trecho de novo.', 404);
      const type = { video: 'video/mp4', figurinha: 'image/webp', som: 'audio/ogg' }[asset[3]!]!;
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      if (range) {
        const start = Number(range[1]);
        const end = range[2] ? Number(range[2]) : content.length - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || end >= content.length) {
          res.writeHead(416, { ...NO_CACHE, 'content-range': `bytes */${content.length}` });
          res.end();
          return true;
        }
        res.writeHead(206, { ...NO_CACHE, 'content-type': type, 'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${content.length}`, 'content-length': end - start + 1 });
        res.end(content.subarray(start, end + 1));
      } else {
        res.writeHead(200, { ...NO_CACHE, 'content-type': type, 'accept-ranges': 'bytes',
          'content-length': content.length });
        res.end(content);
      }
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/estudio/carregar') {
      const body = await jsonBody(req) as Partial<StudioRequest> | null;
      if (!body || typeof body !== 'object') throw new StudioError('Pedido inválido.');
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
      const body = await jsonBody(req) as Partial<StudioRequest> | null;
      if (!body || typeof body !== 'object') throw new StudioError('Pedido inválido.');
      if (typeof body.link !== 'string' || body.link.length > 2048) throw new StudioError('Cole um link válido.');
      if (body.mode !== 'som' && body.mode !== 'fig') throw new StudioError('Escolha o tipo de figurinha.');
      const request: StudioRequest = {
        link: body.link, mode: body.mode, fit: body.fit === 'inteiro' ? 'inteiro' : 'cortar',
        start: typeof body.start === 'string' ? body.start : undefined,
        end: typeof body.end === 'string' ? body.end : undefined,
        loadedId: typeof body.loadedId === 'string' ? body.loadedId : undefined,
      };
      const preview = await options.prepare(request);
      reply(200, { ok: true, id: preview.id, withVideo: !!preview.video, withSound: !!preview.audio, durationMs: preview.durationMs,
        title: preview.title, notice: preview.notice });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/estudio/enviar') {
      const body = await jsonBody(req) as Partial<StudioSendRequest> | null;
      if (!body || typeof body !== 'object' || !/^[a-f0-9]{32}$/.test(body.id ?? '') || !['own', 'group', 'number'].includes(body.kind ?? ''))
        throw new StudioError('Escolha uma prévia e um destino.');
      const result = await options.send({ id: body.id!, kind: body.kind!, target: body.target });
      reply(200, { ok: true, ...result });
      return true;
    }
    throw new StudioError('Página não encontrada.', 404);
  } catch (error) {
    if (error instanceof StudioError) { reply(error.status, { ok: false, erro: error.message }); return true; }
    options.onError?.(error);
    reply(500, { ok: false, erro: 'Não consegui completar o pedido. O erro aparece na janela do bot e no !erros.' });
    return true;
  }
}
