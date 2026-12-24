import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import pino from 'pino';
import { TimeoutError, withTimeout } from '../src/queue.js';
import { openSession } from '../src/session.js';

const logger = pino({ level: 'silent' });
async function folder(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'bot-teste-sessao-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('sessão: o segredo de cada mensagem fica na memória e não cria arquivo; as outras chaves vão para o disco', async t => {
  const dir = await folder(t);
  const { auth } = await openSession(dir, logger);
  const secret = { secret: Buffer.alloc(32, 1) };
  await auth.keys.set({ 'message-secret': { a: secret }, session: { '1.0': Buffer.from('chave') } } as never);
  await auth.keys.set({ 'message-secret': { b: secret } } as never);
  assert.deepEqual(await readdir(dir), ['session-1.0.json']);
  const reopened = await openSession(dir, logger);
  assert.deepEqual(Buffer.from((await reopened.auth.keys.get('session', ['1.0']))['1.0']!), Buffer.from('chave'));
  assert.deepEqual(await reopened.auth.keys.get('message-secret' as never, ['a']), {});
});

test('sessão: arquivo de chave cortado (com a cópia também cortada) conta como inexistente e pode ser gravado de novo', async t => {
  const dir = await folder(t);
  await writeFile(join(dir, 'session-1.0.json'), '');
  await writeFile(join(dir, 'session-1.0.json.bak'), '{"type":"Buf');
  await writeFile(join(dir, 'session-2.0.json'), '');
  const repaired: string[] = [];
  const { auth } = await openSession(dir, logger, file => repaired.push(file));
  assert.deepEqual(await auth.keys.get('session', ['1.0', '2.0']), {});
  assert.deepEqual(repaired.sort(), ['session-1.0.json', 'session-1.0.json.bak', 'session-2.0.json']);
  await auth.keys.set({ session: { '1.0': Buffer.from('nova') } });
  const reopened = await openSession(dir, logger);
  assert.deepEqual(Buffer.from((await reopened.auth.keys.get('session', ['1.0']))['1.0']!), Buffer.from('nova'));
});

test('sessão: login cortado abre como sessão nova (QR), guardando o arquivo antigo; login bom não é tocado', async t => {
  const dir = await folder(t);
  await writeFile(join(dir, 'creds.json'), '{"noiseKey":');
  const repaired: string[] = [];
  const { auth, saveCreds } = await openSession(dir, logger, file => repaired.push(file));
  assert.equal(auth.creds.registered, false);
  assert.deepEqual(repaired, ['creds.json']);
  assert.equal(await readFile(join(dir, 'creds.json.corrompido'), 'utf8'), '{"noiseKey":');
  await saveCreds();
  const again = await openSession(dir, logger, file => repaired.push(file));
  assert.equal(again.auth.creds.registrationId, auth.creds.registrationId);
  assert.equal(repaired.length, 1);
});

test('mídia que o WhatsApp já apagou: pedir de novo a quem mandou tem tempo máximo', async t => {
  let asked = 0;
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 410 }));
  const audioMessage = { url: 'https://mmg.whatsapp.net/v/audio', mimetype: 'audio/ogg; codecs=opus', mediaKey: Buffer.alloc(32, 2), directPath: '/v/audio' };
  await assert.rejects(downloadMediaMessage({ key: { id: 'A', remoteJid: '1@g.us' }, message: { audioMessage } }, 'buffer', {}, {
    logger, reuploadRequest: () => withTimeout(() => { asked++; return new Promise(() => {}); }, 50),
  }), TimeoutError);
  assert.equal(asked, 1);
});
