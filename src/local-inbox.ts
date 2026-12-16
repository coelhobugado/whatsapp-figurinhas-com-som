/**
 * Entrada local: mandar figurinhas a partir DESTE computador. Desligada por padrão (LOCAL_INBOX=true liga).
 *
 * - Página http://localhost:<porta>: arraste fotos, GIFs, vídeos ou figurinhas e o bot manda no WhatsApp do dono.
 * - Programas e extensões do navegador (com a senha de dados/entrada-local.token) mandam figurinha pronta.
 *
 * Segurança: só escuta em 127.0.0.1; Host precisa ser localhost/127.0.0.1 na porta certa (contra DNS rebinding);
 * páginas da internet (Origin http/https de outro endereço) são recusadas. Sem senha, só a própria página
 * (mesma origem) é atendida; extensões e programas precisam da senha.
 *
 * GET  /            · a página
 * GET  /estado      → { ok, online }
 * POST /figurinha   · JSON { webp: base64, audio?: base64, pacote?, autor? }  (figurinha pronta)
 * POST /arquivo     · corpo = o arquivo (foto, GIF, vídeo, webp), cabeçalho x-nome; ?ajuste=inteiro|cortar
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { INBOX_PAGE } from './inbox-page.js';
import { INBOX_AUTH_SCRIPT } from './inbox-auth-page.js';
import { handleStudioRequest, studioPage, type StudioOptions } from './web-studio.js';
import { studioWaitingPage } from './studio-waiting-page.js';

export type InboxSticker = { webp: Buffer; audio?: Buffer; pack?: string; publisher?: string };
export type InboxFile = { data: Buffer; name: string; type: string; fit: 'cortar' | 'inteiro' };
export type InboxResult = { withSound: boolean; to: string; notice?: string };
export type InboxHandler = (sticker: InboxSticker) => Promise<InboxResult>;
export type InboxFileHandler = (file: InboxFile) => Promise<InboxResult>;

/** Erro com mensagem para mostrar a quem chamou (vira { ok: false, erro }). */
export class InboxError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** Maior JSON aceito em /figurinha: até 1 MB de figurinha + o som, em base64 (+33%). */
export const MAX_BODY_BYTES = 4 * 1024 * 1024;

/** Senha da entrada local: criada na primeira vez e guardada em dados/entrada-local.token. */
export function loadOrCreateToken(dir: string): string {
  const file = join(dir, 'entrada-local.token');
  try {
    const saved = readFileSync(file, 'utf8').trim();
    if (/^[A-Za-z0-9_-]{24,}$/.test(saved)) return saved;
  } catch { /* primeira vez */ }
  const token = randomBytes(18).toString('base64url');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, token, { mode: 0o600 });
  return token;
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
function decodeBase64(value: unknown, field: string): Buffer | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new InboxError(`"${field}" precisa ser texto em base64.`);
  const clean = value.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!BASE64.test(clean)) throw new InboxError(`"${field}" não é base64 válido.`);
  return Buffer.from(clean, 'base64');
}

const cleanName = (value: unknown) => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) || undefined : undefined;

export const isWebp = (data: Buffer) => data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP';

/** Lê e confere o JSON de POST /figurinha. */
export function parseInboxBody(json: unknown): InboxSticker {
  if (!json || typeof json !== 'object') throw new InboxError('Mande um JSON com "webp" (base64).');
  const body = json as Record<string, unknown>;
  const webp = decodeBase64(body.webp, 'webp');
  if (!webp?.length) throw new InboxError('Faltou a figurinha ("webp" em base64).');
  if (!isWebp(webp)) throw new InboxError('A figurinha precisa ser um arquivo WebP.');
  const audio = decodeBase64(body.audio, 'audio');
  return { webp, audio: audio?.length ? audio : undefined, pack: cleanName(body.pacote), publisher: cleanName(body.autor) };
}

export function inLan(ip: string, cidr: string): boolean {
  const [base, bitsText] = cidr.split('/');
  const bits = Number(bitsText);
  const address = ip.replace(/^::ffff:/, '');
  if (isIP(base ?? '') !== 4 || isIP(address) !== 4 || !Number.isInteger(bits) || bits < 1 || bits > 32) return false;
  const number = (value: string) => value.split('.').reduce((n, part) => ((n << 8) | Number(part)) >>> 0, 0);
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (number(address) & mask) === (number(base!) & mask);
}

export function validLanCidr(cidr: string): boolean {
  return inLan(cidr.split('/')[0] ?? '', cidr);
}

export const isLoopback = (ip: string | undefined): boolean =>
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip ?? '');

function selfOrigins(headers: IncomingMessage['headers'], port: number, lanCidr?: string): string[] {
  const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  const host = (headers.host ?? '').toLowerCase();
  const ip = host.endsWith(`:${port}`) ? host.slice(0, -String(port).length - 1) : '';
  if (lanCidr && inLan(ip, lanCidr)) origins.push(`http://${host}`);
  return origins;
}

/**
 * Quem pode chamar: só pelo nome localhost/127.0.0.1 na porta certa, e só a própria página, extensões
 * do navegador ou programas locais (sem Origin). Devolve o motivo da recusa, ou undefined.
 */
export function checkCaller(headers: IncomingMessage['headers'], port: number, lanCidr?: string, remoteAddress?: string): string | undefined {
  const host = (headers.host ?? '').toLowerCase();
  if (!selfOrigins(headers, port, lanCidr).includes(`http://${host}`)) return 'host';
  if (lanCidr && !isLoopback(remoteAddress) && !inLan(remoteAddress ?? '', lanCidr)) return 'rede';
  const origin = headers.origin;
  if (origin && !/^(chrome|moz)-extension:\/\//.test(origin) && !selfOrigins(headers, port, lanCidr).includes(origin)) return 'origem';
  return undefined;
}

/** A própria página (mesma origem) não precisa de senha; extensões e programas precisam. */
export function samePage(headers: IncomingMessage['headers'], port: number, lanCidr?: string): boolean {
  const origins = selfOrigins(headers, port, lanCidr);
  const origin = headers.origin;
  if (origin) return origins.includes(origin);
  // Sem Origin (GET da própria página em alguns navegadores): só se veio dela (Referer) ou é navegação.
  const referer = headers.referer ?? '';
  return origins.some(o => referer === o || referer.startsWith(`${o}/`)) || headers['sec-fetch-site'] === 'same-origin';
}

export function sameToken(given: string | undefined, token: string): boolean {
  const a = Buffer.from(given ?? ''), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function bearer(headers: IncomingMessage['headers']): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(headers.authorization ?? '')?.[1];
}

/** Cabeçalhos de mesma origem nunca substituem a senha quando o pedido vem de outro aparelho. */
export function inboxAuthorized(headers: IncomingMessage['headers'], port: number, token: string, remoteAddress?: string, lanCidr?: string): boolean {
  return (isLoopback(remoteAddress) && samePage(headers, port, lanCidr)) || sameToken(bearer(headers), token);
}

function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= max) chunks.push(chunk); // passou do limite: o resto é descartado e a resposta diz o motivo
    });
    req.on('end', () => {
      if (size > max) reject(new InboxError(`Arquivo grande demais (máximo ${Math.max(1, Math.round(max / 1024 / 1024))} MB).`, 413));
      else resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

export type LocalInboxOptions = {
  port: number;
  qrPort?: number;
  waitingForQr?: () => boolean;
  /** Faixa IPv4 que pode acessar a página pelo Wi-Fi, por exemplo 192.168.0.0/24. */
  lanCidr?: string;
  token: string;
  online: () => boolean;
  handle: InboxHandler;
  handleFile: InboxFileHandler;
  studio?: StudioOptions;
  /** Maior arquivo aceito em /arquivo. */
  maxFileBytes: number;
  onError?: (error: unknown) => void;
};

/** Liga a entrada local. Um pedido por vez (as figurinhas saem na ordem em que chegaram). */
export function startLocalInbox(options: LocalInboxOptions): Server {
  const lanCidr = options.lanCidr && validLanCidr(options.lanCidr) ? options.lanCidr : undefined;
  const studioSession = randomBytes(32).toString('base64url');
  let chain: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(work: () => Promise<T>): Promise<T> => {
    const job = chain.then(work);
    chain = job.catch(() => {});
    return job;
  };
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    const cors: Record<string, string> = origin && !selfOrigins(req.headers, options.port, lanCidr).includes(origin) ? {
      'access-control-allow-origin': origin,
      'access-control-allow-headers': 'authorization, content-type, x-nome',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-private-network': 'true',
      vary: 'origin',
    } : {};
    const reply = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors });
      res.end(JSON.stringify(body));
    };
    if (checkCaller(req.headers, options.port, lanCidr, req.socket.remoteAddress)) { reply(403, { ok: false, erro: 'Este aparelho não pode usar a entrada local.' }); return; }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    const path = (req.url ?? '').split('?')[0] ?? '';
    if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
        // A página não roda nada de fora e não pode ser posta dentro de outro site.
        'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        'x-frame-options': 'DENY',
      });
      res.end(INBOX_PAGE.replace('<!-- STUDIO_LINK -->', options.studio?.online() ? '<p><a href="/estudio">Criar figurinha a partir de um link</a></p>' : '')
        .replace('<script>', `${INBOX_AUTH_SCRIPT}<script>`));
      return;
    }
    if (req.method === 'GET' && path === '/estudio' && options.studio) {
      if (!options.studio.online()) {
        const qrUrl = new URL(`http://${req.headers.host ?? `localhost:${options.port}`}`);
        qrUrl.port = String(options.qrPort ?? 3999);
        qrUrl.pathname = '/';
        studioWaitingPage(res, options.waitingForQr?.() ? qrUrl.toString() : undefined);
        return;
      }
      studioPage(res, INBOX_AUTH_SCRIPT);
      return;
    }
    const studioApi = path.startsWith('/estudio/') && options.studio !== undefined;
    if (studioApi && !options.studio?.online()) { reply(503, { ok: false, erro: 'O WhatsApp ainda não conectou.' }); return; }
    if (studioApi && path === '/estudio/login' && req.method === 'POST') {
      if (!sameToken(bearer(req.headers), options.token)) { reply(401, { ok: false, erro: 'Senha incorreta.' }); return; }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
        'set-cookie': `figurinhas-studio=${studioSession}; HttpOnly; SameSite=Strict; Path=/estudio` });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    const sessionCookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('figurinhas-studio='))?.slice('figurinhas-studio='.length);
    if (!(studioApi ? sameToken(sessionCookie, studioSession) || sameToken(bearer(req.headers), options.token)
      : inboxAuthorized(req.headers, options.port, options.token, req.socket.remoteAddress, lanCidr))) {
      reply(401, { ok: false, erro: 'Senha da entrada local errada. Veja com "entrada" na janela do bot.' });
      return;
    }
    if (options.studio && path.startsWith('/estudio/')) {
      await handleStudioRequest(req, res, options.studio, new URL(req.url ?? '/', 'http://localhost'));
      return;
    }
    if (req.method === 'GET' && path === '/estado') { reply(200, { ok: true, online: options.online() }); return; }
    try {
      if (req.method !== 'POST' || (path !== '/figurinha' && path !== '/arquivo')) throw new InboxError('Use POST /figurinha ou POST /arquivo.', 404);
      if (!options.online()) throw new InboxError('O bot ainda não está conectado ao WhatsApp. Tente de novo em instantes.', 503);
      let result: InboxResult;
      if (path === '/figurinha') {
        const raw = await readBody(req, MAX_BODY_BYTES);
        let json: unknown;
        try { json = JSON.parse(raw.toString('utf8')); } catch { throw new InboxError('O corpo precisa ser JSON.'); }
        const sticker = parseInboxBody(json);
        result = await inOrder(() => options.handle(sticker));
      } else {
        const data = await readBody(req, options.maxFileBytes);
        if (!data.length) throw new InboxError('O arquivo veio vazio.');
        let name = 'arquivo';
        try { name = decodeURIComponent(String(req.headers['x-nome'] ?? 'arquivo')).replace(/[\u0000-\u001f]/g, '').slice(0, 120) || name; } catch { /* nome estranho */ }
        const fit = new URL(req.url ?? '/', 'http://x').searchParams.get('ajuste') === 'inteiro' ? 'inteiro' : 'cortar';
        const file: InboxFile = { data, name, type: String(req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase(), fit };
        result = await inOrder(() => options.handleFile(file));
      }
      reply(200, { ok: true, comSom: result.withSound, para: result.to, ...(result.notice ? { aviso: result.notice } : {}) });
    } catch (error) {
      if (error instanceof InboxError) { reply(error.status, { ok: false, erro: error.message }); return; }
      options.onError?.(error);
      reply(500, { ok: false, erro: error instanceof Error ? error.message : 'Falha ao mandar a figurinha.' });
    }
  });
  server.listen(options.port, lanCidr ? '0.0.0.0' : '127.0.0.1');
  return server;
}
