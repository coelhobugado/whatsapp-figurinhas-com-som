import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WAMessage } from '@whiskeysockets/baileys';
import { findQuotedAudio, mergeSoundOptions, parseClip, parseFit, parseStickerText } from '../src/commands.js';
import { createAnimatedSticker, createStaticSticker, MAX_ANIMATED_BYTES, MAX_STATIC_BYTES } from '../src/convert.js';
import { ffmpeg, withTempDir } from '../src/ffmpeg.js';
import { losesCharacters, renderStickerText, splitStickerText, stickerTextProblem } from '../src/sticker-text.js';
import { inspectWebp } from '../src/webp.js';
import { syntheticImage, syntheticVideo } from './helpers.js';

const SIZE = 512;
/** Primeira e última linha da camada que têm alguma coisa desenhada. */
function drawnRows(layer: Buffer): [number, number] {
  const rows = Array.from({ length: SIZE }, (_, y) => y).filter(y => layer.subarray(y * SIZE * 4, (y + 1) * SIZE * 4).some(v => v));
  return [rows[0]!, rows.at(-1)!];
}

test('texto do comando: !texto usa tudo; os outros, só o que está entre aspas', () => {
  assert.deepEqual(parseStickerText('texto', '!texto Bom dia'), { bottom: 'Bom dia' });
  assert.deepEqual(parseStickerText('texto', '!texto 10 anos | parabéns https://youtu.be/abc'), { top: '10 anos', bottom: 'parabéns' });
  assert.deepEqual(parseStickerText('texto', '!texto "Oi"'), { bottom: 'Oi' });
  assert.deepEqual(parseStickerText('som', '!som 0:42 “só em cima |”'), { top: 'só em cima' });
  assert.equal(parseStickerText('som', '!som por favor'), undefined);
  assert.equal(parseStickerText('texto', '!texto'), undefined);
  assert.equal(splitStickerText(' | '), undefined);
  // O que está entre aspas não vira opção.
  assert.equal(parseClip('!som "chego 0:42"'), undefined);
  assert.deepEqual(parseClip('!som 0:10-0:12 "às 0:42"'), { start: 10, seconds: 2 });
  assert.equal(parseFit('!fig "o bolo inteiro"'), 'cortar');
});

test('texto comprido, só com emoji ou com palavra enorme é recusado antes da fila', () => {
  assert.equal(stickerTextProblem({ bottom: 'Não acredito, né?' }), undefined);
  assert.match(stickerTextProblem({ bottom: '😂😂' })!, /emoji/);
  assert.match(stickerTextProblem({ bottom: 'palavra '.repeat(30) })!, /comprido/);
  assert.match(stickerTextProblem({ top: 'k'.repeat(80) })!, /comprido/);
  assert.ok(losesCharacters({ bottom: 'oi 😂' }));
  assert.ok(!losesCharacters({ bottom: 'Ação já' }));
});

test('camada: texto em cima e embaixo, dentro da figurinha, com branco e preto', () => {
  const [topFrom, topTo] = drawnRows(renderStickerText({ top: 'ÇÃO Ê' }));
  assert.ok(topFrom >= 4 && topTo < SIZE / 2, `${topFrom}-${topTo}`);
  const bottom = renderStickerText({ bottom: 'ação, já' });
  const [from, to] = drawnRows(bottom);
  assert.ok(from > SIZE / 2 && to <= SIZE - 4, `${from}-${to}`);
  const pixels = Array.from({ length: SIZE * SIZE }, (_, i) => bottom.readUInt32BE(i * 4));
  assert.ok(pixels.includes(0xffffffff) && pixels.includes(0x000000ff));
});

test('figurinha parada e animada saem com o texto, dentro dos limites', async () => {
  const image = await syntheticImage();
  const [plain, written] = await Promise.all([createStaticSticker(image), createStaticSticker(image, 'cortar', undefined, { bottom: 'bom dia' })]);
  assert.ok(written.sticker.length <= MAX_STATIC_BYTES);
  const pixels = (webp: Buffer) => withTempDir(async dir => {
    await writeFile(join(dir, 'a.webp'), webp);
    await ffmpeg(['-v', 'error', '-i', join(dir, 'a.webp'), '-f', 'rawvideo', '-pix_fmt', 'gray', join(dir, 'a.raw')]);
    return readFile(join(dir, 'a.raw'));
  });
  const [a, b] = await Promise.all([pixels(plain.sticker), pixels(written.sticker)]);
  const changed = (from: number, to: number) => { let n = 0; for (let i = from * SIZE; i < to * SIZE; i++) if (Math.abs(a[i]! - b[i]!) > 60) n++; return n; };
  assert.ok(changed(400, SIZE) > 3000, 'texto embaixo');
  assert.ok(changed(0, 256) < 200, 'resto da imagem igual');

  const moving = await createAnimatedSticker(await syntheticVideo(4), { text: { top: 'olha' }, fit: 'inteiro' });
  assert.ok(moving.sticker.length <= MAX_ANIMATED_BYTES);
  assert.ok(inspectWebp(moving.sticker).frames > 10);
});

test('texto gigante é recusado na hora', () => {
  const started = performance.now();
  assert.match(stickerTextProblem({ bottom: 'a '.repeat(500_000) })!, /comprido/);
  assert.ok(performance.now() - started < 100);
});

test('áudio em dois passos: a segunda mensagem manda, a primeira completa', () => {
  const merged = mergeSoundOptions('!som 0:05-0:12', '!som 0:42 inteiro "oi 10 vezes"');
  assert.deepEqual(parseClip(merged), { start: 5, seconds: 7 });
  assert.equal(parseFit(merged), 'inteiro');
  assert.deepEqual(parseStickerText('som', merged), { bottom: 'oi 10 vezes' });
  assert.deepEqual(parseClip(mergeSoundOptions('!som', '!som 0:42')), { start: 42 });
  assert.deepEqual(parseStickerText('som', mergeSoundOptions('!som "novo"', '!som "velho"')), { bottom: 'novo' });
});

test('áudio citado: acha voz e arquivo de som, na legenda da foto; ignora o de ouvir uma vez', () => {
  const quoting = (quotedMessage: object): WAMessage => ({
    key: { remoteJid: 'x@g.us', id: 'B' },
    message: { imageMessage: { caption: '!som', contextInfo: { stanzaId: 'A', participant: 'p@lid', quotedMessage } } },
  });
  const found = findQuotedAudio(quoting({ audioMessage: { ptt: true, fileLength: 10 } }));
  assert.equal(found?.message.key.id, 'A');
  assert.equal(found?.fileLength, 10);
  assert.ok(findQuotedAudio(quoting({ documentMessage: { mimetype: 'audio/mpeg' } })));
  assert.equal(findQuotedAudio(quoting({ audioMessage: { viewOnce: true } })), undefined);
  assert.equal(findQuotedAudio(quoting({ videoMessage: {} })), undefined);
});
