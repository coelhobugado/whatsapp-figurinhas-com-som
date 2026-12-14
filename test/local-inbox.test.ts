import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkCaller, inboxAuthorized, InboxError, loadOrCreateToken, parseInboxBody, samePage, sameToken, startLocalInbox, validLanCidr, type InboxFile, type InboxSticker,
} from '../src/local-inbox.js';
import { normalizeStickerAudio, stillToAnimated } from '../src/convert.js';
import { inspectWebp } from '../src/webp.js';
import { ffmpeg, withTempDir } from '../src/ffmpeg.js';

/** WebP mínimo (só o cabeçalho RIFF/WEBP; o bot confere o resto depois). */
const FAKE_WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(8)]);

function freePort(): Promise<number> {
  return new Promise(resolve => {
    const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); });
  });
}

test('entrada local: senha criada uma vez e guardada', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'entrada-'));
  try {
    const first = loadOrCreateToken(dir);
    assert.match(first, /^[A-Za-z0-9_-]{24,}$/);
    assert.equal(loadOrCreateToken(dir), first, 'a mesma senha ao abrir de novo');
    assert.equal((await readFile(join(dir, 'entrada-local.token'), 'utf8')).trim(), first);
    assert.ok(sameToken(first, first));
    assert.ok(!sameToken('errada', first));
    assert.ok(!sameToken(undefined, first));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('entrada local: só extensões e programas deste computador, pelo nome localhost', () => {
  assert.equal(checkCaller({ host: '127.0.0.1:3998' }, 3998), undefined, 'programa local, sem Origin');
  assert.equal(checkCaller({ host: 'localhost:3998', origin: 'chrome-extension://abcdef' }, 3998), undefined);
  assert.equal(checkCaller({ host: '127.0.0.1:3998', origin: 'moz-extension://abcdef' }, 3998), undefined);
  assert.equal(checkCaller({ host: '127.0.0.1:3998', origin: 'https://site-qualquer.com' }, 3998), 'origem', 'página da internet');
  assert.equal(checkCaller({ host: 'localhost:3998', origin: 'http://localhost:3998' }, 3998), undefined, 'a própria página');
  assert.equal(checkCaller({ host: 'localhost:3998', origin: 'http://localhost:4000' }, 3998), 'origem', 'outra porta local');
  assert.ok(samePage({ origin: 'http://127.0.0.1:3998' }, 3998));
  assert.ok(samePage({ 'sec-fetch-site': 'same-origin' }, 3998), 'GET da própria página (sem Origin)');
  assert.ok(!samePage({ origin: 'chrome-extension://abc' }, 3998), 'extensão precisa da senha');
  assert.ok(!samePage({ 'sec-fetch-site': 'cross-site', referer: 'https://site.com/' }, 3998));
  assert.ok(!samePage({}, 3998), 'programa sem cabeçalhos precisa da senha');
  assert.equal(checkCaller({ host: 'evil.com:3998' }, 3998), 'host', 'DNS rebinding');
  assert.equal(checkCaller({ host: '127.0.0.1:4000' }, 3998), 'host');
});

test('entrada local: modo Wi-Fi aceita só a faixa configurada e a própria página', () => {
  const lan = '192.168.0.0/24';
  const page = { host: '192.168.0.42:3998', origin: 'http://192.168.0.42:3998' };
  assert.equal(checkCaller(page, 3998, lan, '192.168.0.20'), undefined);
  assert.ok(samePage(page, 3998, lan));
  assert.equal(checkCaller(page, 3998, lan, '192.168.1.20'), 'rede');
  assert.equal(checkCaller({ ...page, origin: 'https://site-qualquer.com' }, 3998, lan, '192.168.0.20'), 'origem');
  assert.equal(checkCaller({ host: 'site-qualquer.com:3998' }, 3998, lan, '192.168.0.20'), 'host');
  assert.equal(checkCaller({ host: '192.168.1.83:3998' }, 3998, lan, '192.168.0.20'), 'host');
  assert.equal(checkCaller({ host: 'localhost:3998' }, 3998, lan, '127.0.0.1'), undefined);
  const forged = { ...page, 'sec-fetch-site': 'same-origin' };
  assert.equal(inboxAuthorized(forged, 3998, 'senha-certa', '192.168.0.20', lan), false,
    'Origin e sec-fetch-site inventados não dispensam a senha no Wi-Fi');
  assert.equal(inboxAuthorized({ ...forged, authorization: 'Bearer senha-certa' }, 3998, 'senha-certa', '192.168.0.20', lan), true);
  assert.equal(inboxAuthorized({ host: 'localhost:3998', origin: 'http://localhost:3998' }, 3998, 'senha-certa', '127.0.0.1', lan), true);
  assert.equal(validLanCidr('192.168.0.0/24'), true);
  assert.equal(validLanCidr('192.168.0.0/999'), false);
});

test('entrada local: faixa inválida mantém o servidor só no próprio aparelho', async () => {
  const port = await freePort();
  const server = startLocalInbox({ port, lanCidr: 'rede-invalida', token: 'senha', online: () => false,
    handle: async () => ({ withSound: false, to: '' }), handleFile: async () => ({ withSound: false, to: '' }), maxFileBytes: 1024 });
  try {
    await new Promise(resolve => server.once('listening', resolve));
    assert.equal((server.address() as { address: string }).address, '127.0.0.1');
  } finally { server.close(); }
});

test('entrada local: pedido de outro IP exige senha mesmo com cabeçalhos falsos', async () => {
  const port = await freePort();
  const token = 'senha-de-teste-123456789012';
  const server = startLocalInbox({ port, lanCidr: '127.0.0.0/8', token, online: () => true,
    handle: async () => ({ withSound: false, to: '' }), handleFile: async () => ({ withSound: false, to: '' }), maxFileBytes: 1024 });
  const status = (authorization?: string) => new Promise<number>((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path: '/estado', localAddress: '127.0.0.2',
      headers: { origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin', ...(authorization ? { authorization } : {}) } }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject); req.end();
  });
  try {
    await new Promise(resolve => server.once('listening', resolve));
    assert.equal(await status(), 401);
    assert.equal(await status(`Bearer ${token}`), 200);
  } finally { server.close(); }
});

test('entrada local: confere o JSON (WebP em base64, som opcional, nomes curtos)', () => {
  const body = parseInboxBody({ webp: FAKE_WEBP.toString('base64'), audio: Buffer.from('som').toString('base64'), pacote: ' Fofoca\u0007 ', autor: 'x'.repeat(100) });
  assert.deepEqual(body.webp, FAKE_WEBP);
  assert.equal(body.audio?.toString(), 'som');
  assert.equal(body.pack, 'Fofoca');
  assert.equal(body.publisher?.length, 60);
  assert.equal(parseInboxBody({ webp: `data:image/webp;base64,${FAKE_WEBP.toString('base64')}` }).audio, undefined, 'aceita data: URL');
  assert.throws(() => parseInboxBody({}), InboxError);
  assert.throws(() => parseInboxBody({ webp: Buffer.from('não é webp').toString('base64') }), /WebP/);
  assert.throws(() => parseInboxBody({ webp: '***' }), /base64/);
  assert.throws(() => parseInboxBody('texto'), InboxError);
});

test('entrada local: servidor recusa sem senha e entrega a figurinha com a senha certa', async () => {
  const port = await freePort();
  const got: InboxSticker[] = [];
  const files: InboxFile[] = [];
  let up = true;
  const server = startLocalInbox({
    port, token: 'senha-de-teste-123456789012', online: () => up, maxFileBytes: 1024,
    handle: async sticker => { got.push(sticker); return { withSound: !!sticker.audio, to: '•••••1234' }; },
    handleFile: async file => { files.push(file); return { withSound: false, to: '•••••1234', notice: 'teste' }; },
  });
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${port}`;
  const post = (token: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${url}/figurinha`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  try {
    const payload = { webp: FAKE_WEBP.toString('base64'), audio: Buffer.from('som').toString('base64') };
    assert.equal((await post('errada', payload)).status, 401);
    assert.equal((await post('senha-de-teste-123456789012', payload, { origin: 'https://site.com' })).status, 403);
    const ok = await post('senha-de-teste-123456789012', payload, { origin: 'chrome-extension://abc' });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'chrome-extension://abc');
    assert.deepEqual(await ok.json(), { ok: true, comSom: true, para: '•••••1234' });
    assert.equal(got.length, 1);
    const status = await fetch(`${url}/estado`, { headers: { authorization: 'Bearer senha-de-teste-123456789012' } });
    assert.deepEqual(await status.json(), { ok: true, online: true });
    // A página: abre sem senha, não pode ir dentro de outro site, e manda arquivos sem senha (mesma origem).
    const page = await fetch(`${url}/`);
    assert.equal(page.status, 200);
    const pageHtml = await page.text();
    assert.match(pageHtml, /Mandar figurinhas/);
    assert.match(pageHtml, /async function authFetch/);
    assert.match(page.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    const self = `http://127.0.0.1:${port}`;
    const file = await fetch(`${url}/arquivo?ajuste=inteiro`, {
      method: 'POST', headers: { origin: self, 'content-type': 'image/png', 'x-nome': encodeURIComponent('foto ção.png') }, body: Buffer.from('png'),
    });
    assert.deepEqual(await file.json(), { ok: true, comSom: false, para: '•••••1234', aviso: 'teste' });
    assert.deepEqual(files.map(f => [f.name, f.type, f.fit, f.data.toString()]), [['foto ção.png', 'image/png', 'inteiro', 'png']]);
    const fromSite = await fetch(`${url}/arquivo`, { method: 'POST', headers: { origin: 'https://site.com' }, body: 'x' });
    assert.equal(fromSite.status, 403, 'outro site não manda arquivo');
    const noToken = await fetch(`${url}/arquivo`, { method: 'POST', headers: { origin: 'chrome-extension://abc' }, body: 'x' });
    assert.equal(noToken.status, 401, 'extensão sem senha');
    const big = await fetch(`${url}/arquivo`, { method: 'POST', headers: { origin: self }, body: Buffer.alloc(2048) });
    assert.equal(big.status, 413, 'arquivo maior que o limite');
    assert.equal(files.length, 1);
    up = false;
    const offline = await post('senha-de-teste-123456789012', payload);
    assert.equal(offline.status, 503, 'bot desconectado');
    assert.equal(got.length, 1);
  } finally { server.close(); }
});

test('entrada local: figurinha parada com som vira animada com a duração do som', async () => {
  const still = await withTempDir(async dir => {
    const file = join(dir, 'parada.webp');
    await ffmpeg(['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=512x512:duration=1', '-frames:v', '1', '-c:v', 'libwebp', file]);
    return readFile(file);
  });
  assert.equal(inspectWebp(still).animated, false);
  const animated = inspectWebp(await stillToAnimated(still, 4200));
  assert.equal(animated.animated, true);
  assert.ok(animated.frames >= 2, `quadros: ${animated.frames}`);
  assert.equal(animated.width, 512);
  assert.ok(Math.abs(animated.durationMs - 4200) <= 600, `duração ${animated.durationMs}`);
});

test('entrada local: som de fora vira Ogg/Opus mono 48 kHz, cortado em 30 s', async () => {
  const input = await withTempDir(async dir => {
    const file = join(dir, 'som.mp3');
    await ffmpeg(['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-ac', '2', file]);
    return readFile(file);
  });
  const { audio, durationMs } = await normalizeStickerAudio(input);
  assert.equal(audio.subarray(0, 4).toString('latin1'), 'OggS');
  assert.ok(audio.includes(Buffer.from('OpusHead')));
  assert.ok(Math.abs(durationMs - 2000) < 100, `duração ${durationMs}`);
  const clip = await normalizeStickerAudio(input, { startSeconds: 0.5, maxSeconds: 1 });
  assert.ok(Math.abs(clip.durationMs - 1000) < 100, `duração do trecho ${clip.durationMs}`);
  assert.equal(clip.silent, false);
  await assert.rejects(normalizeStickerAudio(Buffer.from('não é áudio')));
});
