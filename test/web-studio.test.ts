import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { handleStudioRequest, type StudioOptions } from '../src/web-studio.js';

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

test('estúdio recusa pedidos de outro site', async () => {
  const response = await fetch(`${base}/estudio/destinos`, { headers: { origin: 'https://outro.site' } });
  assert.equal(response.status, 403);
});
