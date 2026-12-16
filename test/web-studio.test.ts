import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { startLocalInbox } from '../src/local-inbox.js';
import { handleStudioRequest, studioTargetAllowed, type StudioOptions } from '../src/web-studio.js';

const id = 'a'.repeat(32);
const mp4 = Buffer.from('000000186674797069736f6d00000000', 'hex');
let lastRequest: unknown;
let lastSend: unknown;
const options: StudioOptions = {
  online: () => true,
  load: async request => { lastRequest = request; return { id, video: mp4, durationMs: 10000 }; },
  getLoaded: key => key === id ? { id, video: mp4, durationMs: 10000 } : undefined,
  prepare: async request => { lastRequest = request; return { id, video: mp4, sticker: Buffer.from('sticker'), durationMs: 10000 }; },
  getPreview: key => key === id ? { id, video: mp4, sticker: Buffer.from('sticker'), durationMs: 10000 } : undefined,
  targets: async () => [{ id: 'grupo@g.us', name: 'Amigos' }],
  send: async request => { lastSend = request; return { withSound: true, to: 'grupo' }; },
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!await handleStudioRequest(req, res, options, url)) { res.writeHead(404); res.end(); }
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
after(() => server.close());
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Servidor de teste não iniciou.');
const base = `http://127.0.0.1:${address.port}`;

test('estúdio carrega, serve MP4 com faixa de bytes, prepara e envia', async () => {
  const request = { link: 'https://youtu.be/abcdefghijk', start: '2:00', end: '2:10', mode: 'som', fit: 'cortar' };
  const post = (path: string, body: object) => fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const loaded = await post('/estudio/carregar', request);
  assert.equal(loaded.status, 200);
  assert.deepEqual(lastRequest, request);
  assert.equal((await loaded.json() as { id: string }).id, id);

  const video = await fetch(`${base}/estudio/carregado/${id}/video`, { headers: { range: 'bytes=0-3' } });
  assert.equal(video.status, 206);
  assert.equal(video.headers.get('content-type'), 'video/mp4');
  assert.equal(video.headers.get('content-range'), `bytes 0-3/${mp4.length}`);
  assert.deepEqual(Buffer.from(await video.arrayBuffer()), mp4.subarray(0, 4));

  const prepared = await post('/estudio/preparar', { ...request, loadedId: id });
  assert.equal(prepared.status, 200);
  assert.deepEqual(lastRequest, { ...request, loadedId: id });
  assert.equal((await fetch(`${base}/estudio/previa/${id}/video`)).headers.get('content-type'), 'video/mp4');

  const sent = await post('/estudio/enviar', { id, kind: 'group', target: 'grupo@g.us' });
  assert.equal(sent.status, 200);
  assert.deepEqual(lastSend, { id, kind: 'group', target: 'grupo@g.us' });
});

test('sem a prévia em MP4 (FFmpeg antigo), o estúdio serve a própria figurinha e o som', async () => {
  const preview = { id, sticker: Buffer.from('figurinha'), audio: Buffer.from('som da figurinha'), durationMs: 3000 };
  const old = createServer(async (req, res) => {
    await handleStudioRequest(req, res, { ...options, prepare: async () => preview, getPreview: key => key === id ? preview : undefined },
      new URL(req.url ?? '/', 'http://localhost'));
  });
  await new Promise<void>(resolve => old.listen(0, '127.0.0.1', resolve));
  try {
    const oldBase = `http://127.0.0.1:${(old.address() as { port: number }).port}/estudio`;
    const prepared = await fetch(`${oldBase}/preparar`, { method: 'POST', body: JSON.stringify({ link: 'https://youtu.be/abcdefghijk', mode: 'som', loadedId: id }) });
    const data = await prepared.json() as { withVideo: boolean; withSound: boolean };
    assert.deepEqual([data.withVideo, data.withSound], [false, true]);
    assert.equal((await fetch(`${oldBase}/previa/${id}/video`)).status, 404);
    for (const [path, type, bytes] of [['figurinha', 'image/webp', preview.sticker], ['som', 'audio/ogg', preview.audio]] as const) {
      const response = await fetch(`${oldBase}/previa/${id}/${path}`);
      assert.equal(response.headers.get('content-type'), type);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    }
    assert.equal((await fetch(`${oldBase}/carregado/${id}/figurinha`)).status, 404, 'só a prévia tem figurinha');
  } finally { await new Promise<void>(resolve => old.close(() => resolve())); }
});

test('estúdio recusa pedidos de outro site', async () => {
  const response = await fetch(`${base}/estudio/destinos`, { headers: { origin: 'https://outro.site' } });
  assert.equal(response.status, 403);
});

test('envio só aceita próprio número, contatos configurados e grupos ativos', () => {
  const allowedNumbers = ['5511999998888'];
  const activeGroups = ['ativo@g.us'];
  assert.ok(studioTargetAllowed({ id, kind: 'own' }, allowedNumbers, activeGroups));
  assert.ok(studioTargetAllowed({ id, kind: 'number', target: allowedNumbers[0] }, allowedNumbers, activeGroups));
  assert.ok(studioTargetAllowed({ id, kind: 'group', target: activeGroups[0] }, allowedNumbers, activeGroups));
  assert.equal(studioTargetAllowed({ id, kind: 'number', target: '5511888887777' }, allowedNumbers, activeGroups), false);
  assert.equal(studioTargetAllowed({ id, kind: 'group', target: 'silenciado@g.us' }, allowedNumbers, activeGroups), false);
  assert.equal(studioTargetAllowed({ id, kind: 'number' }, allowedNumbers, activeGroups), false);
});

test('entrada local só mostra o estúdio quando ligado e protege suas rotas', async () => {
  const freePort = async () => {
    const reservation = createServer();
    await new Promise<void>(resolve => reservation.listen(0, '127.0.0.1', resolve));
    const reserved = reservation.address();
    if (!reserved || typeof reserved === 'string') throw new Error('Porta de teste indisponível.');
    await new Promise<void>(resolve => reservation.close(() => resolve()));
    return reserved.port;
  };
  const port = await freePort();
  const local = `http://127.0.0.1:${port}`;
  const settings = { port, token: 'senha-de-teste', online: () => true, maxFileBytes: 1000,
    handle: async () => ({ withSound: false, to: 'teste' }),
    handleFile: async () => ({ withSound: false, to: 'teste' }) };
  const off = startLocalInbox(settings);
  await new Promise<void>(resolve => off.once('listening', resolve));
  try {
    const response = await fetch(local + '/estudio', { headers: { referer: local + '/' } });
    assert.equal(response.status, 404);
    assert.ok(!(await (await fetch(local)).text()).includes('href="/estudio"'));
  } finally { await new Promise<void>(resolve => off.close(() => resolve())); }

  const onPort = await freePort();
  const onBase = `http://127.0.0.1:${onPort}`;
  let connected = false;
  let qrPending = false;
  const on = startLocalInbox({ ...settings, port: onPort, qrPort: 4999, waitingForQr: () => qrPending,
    studio: { ...options, online: () => connected } });
  await new Promise<void>(resolve => on.once('listening', resolve));
  try {
    assert.equal((on.address() as { address: string }).address, '127.0.0.1');
    const waiting = await fetch(onBase + '/estudio');
    assert.equal(waiting.status, 503, 'sem WhatsApp, não serve o estúdio nem pede senha');
    assert.match(waiting.headers.get('content-type') ?? '', /text\/html/);
    const waitingHtml = await waiting.text();
    assert.match(waitingHtml, /Conectando ao WhatsApp/);
    assert.doesNotMatch(waitingHtml, /Abrir página do QR|href="http:\/\/127\.0\.0\.1:4999\/"/);
    assert.match(waitingHtml, /http-equiv="refresh" content="5"/);
    assert.doesNotMatch(waitingHtml, /senha-de-teste/);
    qrPending = true;
    const qrHtml = await (await fetch(onBase + '/estudio')).text();
    assert.match(qrHtml, /Conecte o WhatsApp para continuar/);
    assert.match(qrHtml, /href="http:\/\/127\.0\.0\.1:4999\/"/);
    assert.equal((await fetch(onBase + '/estudio/estado')).status, 503);
    assert.ok(!(await (await fetch(onBase)).text()).includes('href="/estudio"'));
    connected = true;
    qrPending = false;
    const page = await fetch(onBase + '/estudio');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy') ?? '', /media-src 'self' blob:/);
    const studioHtml = await page.text();
    assert.match(studioHtml, /async function authFetch/);
    assert.match(studioHtml, /<dialog|createElement\('dialog'\)/);
    assert.doesNotMatch(studioHtml, /window\.prompt\(/);
    assert.match(studioHtml, /fetch\('\/estudio\/login'/);
    assert.doesNotMatch(studioHtml, /localStorage\.setItem\(/);
    assert.ok(studioHtml.indexOf('const studioReady') < studioHtml.indexOf('</head>'), 'pede senha antes de mostrar o estúdio');
    assert.ok((await (await fetch(onBase)).text()).includes('href="/estudio"'));
    assert.equal((await fetch(onBase + '/estudio/destinos')).status, 401);
    assert.equal((await fetch(onBase + '/estudio/destinos', { headers: { referer: onBase + '/estudio' } })).status, 401,
      'o estúdio exige senha até no próprio aparelho');
    assert.equal((await fetch(onBase + '/estudio/login', { method: 'POST', headers: { authorization: 'Bearer errada' } })).status, 401);
    const login = await fetch(onBase + '/estudio/login', { method: 'POST', headers: { authorization: 'Bearer senha-de-teste' } });
    assert.equal(login.status, 200);
    const sessionCookie = login.headers.get('set-cookie')?.split(';')[0];
    assert.ok(sessionCookie?.startsWith('figurinhas-studio='));
    if (!sessionCookie) throw new Error('Cookie de sessão ausente.');
    assert.match(login.headers.get('set-cookie') ?? '', /HttpOnly; SameSite=Strict/);
    assert.equal((await fetch(onBase + '/estudio/destinos', { headers: { cookie: sessionCookie } })).status, 200,
      'a sessão do navegador autoriza novas abas sem digitar a senha');
    const allowed = await fetch(onBase + '/estudio/destinos', { headers: { authorization: 'Bearer senha-de-teste' } });
    assert.equal(allowed.status, 200);
    assert.equal((await allowed.json() as { destinos: unknown[] }).destinos.length, 1);
    const foreign = await fetch(onBase + '/estudio/enviar', { method: 'POST', headers: {
      origin: 'https://site-qualquer.example', 'content-type': 'application/json',
    }, body: JSON.stringify({ id, kind: 'group', target: 'grupo@g.us' }) });
    assert.equal(foreign.status, 403);
    connected = false;
    assert.equal((await fetch(onBase + '/estudio')).status, 503, 'fecha o estúdio após desconectar');
    assert.doesNotMatch(await (await fetch(onBase + '/estudio')).text(), /Abrir página do QR/);
    assert.equal((await fetch(onBase + '/estudio/destinos', { headers: { authorization: 'Bearer senha-de-teste' } })).status, 503);
  } finally { await new Promise<void>(resolve => on.close(() => resolve())); }
});
