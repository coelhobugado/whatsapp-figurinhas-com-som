import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { calledName, cleanStickerName, StickerCollection } from '../src/collection.js';

const GROUP = '120363000000000000@g.us', OTHER = '120363000000000001@g.us', ANA = ['5511900000000@s.whatsapp.net', '77700000000000@lid'];
const webp = Buffer.from('imagem'), audio = Buffer.from('som');

function inTemp(work: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'colecao-'));
  try { work(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('nome da figurinha: sem acento e maiúscula na busca, espaços viram hífen', () => {
  assert.equal(cleanStickerName('Risada'), 'risada');
  assert.equal(cleanStickerName('!Boa Noite!'), 'boa-noite');
  assert.equal(cleanStickerName('avião'), 'avião');
  for (const bad of ['', '!', '123', 'a', '../../..', 'x'.repeat(21), '😂']) assert.equal(cleanStickerName(bad), undefined, bad);
  assert.equal(calledName('!Risada'), 'risada');
  for (const bad of ['risada', '!risada agora', '! risada', '!!risada', 'veja !risada']) assert.equal(calledName(bad), undefined, bad);
});

test('salvar, achar depois de reabrir, separar conversas e apagar', () => inTemp(dir => {
  const first = new StickerCollection(dir);
  assert.equal(first.save(GROUP, 'avião', { webp, audio }, ANA), 'salva');
  assert.equal(first.save(GROUP, 'aviao', { webp }, ANA), 'ja-existe');
  const reopened = new StickerCollection(dir);
  assert.deepEqual(reopened.read(GROUP, 'AVIAO'), { webp, audio });
  assert.equal(reopened.get(OTHER, 'avião'), undefined);
  assert.ok(reopened.savedBy(GROUP, 'avião', [ANA[1]!]), 'pelo outro id da mesma pessoa');
  assert.ok(!reopened.savedBy(GROUP, 'avião', ['outra pessoa']));
  assert.ok(reopened.remove(GROUP, 'aviao'));
  assert.equal(new StickerCollection(dir).read(GROUP, 'avião'), undefined);
  const folder = join(dir, 'colecao', readdirSync(join(dir, 'colecao'))[0]!);
  assert.deepEqual(readdirSync(folder), ['indice.json']);
}));

test('nem o telefone nem o id do grupo vão para o disco', () => inTemp(dir => {
  new StickerCollection(dir).save(GROUP, 'risada', { webp }, ANA);
  const [folder] = readdirSync(join(dir, 'colecao'));
  const all = folder! + readFileSync(join(dir, 'colecao', folder!, 'indice.json'), 'utf8');
  assert.ok(!/5511900000000|120363/.test(all));
}));

test('limites por conversa e de espaço; apagar libera', () => inTemp(dir => {
  const small = new StickerCollection(dir, 2, 1000);
  assert.equal(small.save(GROUP, 'um', { webp }, ANA), 'salva');
  assert.equal(small.save(OTHER, 'grande', { webp: Buffer.alloc(1000) }, ANA), 'sem-espaco');
  assert.equal(small.save(GROUP, 'dois', { webp }, ANA), 'salva');
  assert.equal(small.save(GROUP, 'tres', { webp }, ANA), 'cheia');
  assert.equal(new StickerCollection(dir).save(OTHER, 'falsa', { webp: Buffer.alloc(3_000_000) }, ANA), 'grande');
  small.remove(GROUP, 'um');
  assert.equal(small.save(GROUP, 'tres', { webp }, ANA), 'salva');
}));

test('índice cortado é posto de lado, e índice adulterado não lê fora da pasta', () => inTemp(dir => {
  new StickerCollection(dir).save(GROUP, 'risada', { webp }, ANA);
  const folder = join(dir, 'colecao', readdirSync(join(dir, 'colecao'))[0]!);
  writeFileSync(join(folder, 'indice.json'), JSON.stringify([{ name: 'x1', file: '../../segredo', sound: false, bytes: 1, by: [] }]));
  assert.equal(new StickerCollection(dir).read(GROUP, 'x1'), undefined);
  writeFileSync(join(folder, 'indice.json'), '[{"na');
  assert.deepEqual(new StickerCollection(dir).list(GROUP), []);
  assert.ok(readdirSync(folder).includes('indice.json.corrompido'));
}));
