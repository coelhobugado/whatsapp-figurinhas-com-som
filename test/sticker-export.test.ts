import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferJSON, normalizeMessageContent, proto, type WAMessage } from '@whiskeysockets/baileys';
import { findSticker, MAX_STICKER_NAME, parseCommand, parseStealArgs } from '../src/commands.js';
import { addStickerMetadata, inspectWebp, readStickerMetadata } from '../src/webp.js';
import { createAnimatedSticker, createStaticSticker } from '../src/convert.js';
import { animatedWebpSupported, ConversionError, probe, withTempDir } from '../src/ffmpeg.js';
import { SoundMemory, stickerAudio, wrapSoundSticker } from '../src/sound-sticker.js';
import { parseBackground, stickerToImage, stickerToVideo } from '../src/sticker-export.js';
import { syntheticImage, syntheticVideo } from './helpers.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';

const sticker = { mimetype: 'image/webp', isAnimated: true, width: 512, height: 512, mediaKey: Buffer.alloc(32, 1), directPath: '/v/figurinha' };
const audio = { mimetype: 'audio/ogg; codecs=opus', seconds: 3, mediaKey: Buffer.alloc(32, 2), directPath: '/v/audio' };
const soundSticker = () => wrapSoundSticker({ stickerMessage: sticker }, audio);

test('figurinha com som recebida: a figurinha e o áudio são achados', () => {
  const decoded = normalizeMessageContent(proto.Message.decode(proto.Message.encode(soundSticker()).finish()));
  assert.equal(decoded?.stickerMessage?.mimetype, 'image/webp');
  assert.equal(decoded?.stickerMessage?.isAnimated, true);
  const sound = stickerAudio(decoded?.stickerMessage);
  assert.equal(sound?.mimetype, 'audio/ogg; codecs=opus');
  assert.deepEqual(Buffer.from(sound!.mediaKey!), Buffer.alloc(32, 2));
  assert.equal(stickerAudio(sticker), undefined, 'figurinha comum não tem som');
});

test('pedido salvo por uma versão antiga do bot ainda traz o som da figurinha', () => {
  const old = JSON.parse(JSON.stringify({ ...sticker, soundStickerAudio: audio }, BufferJSON.replacer), BufferJSON.reviver);
  assert.equal(stickerAudio(old)?.directPath, '/v/audio');
});

test('figurinha com som CITADA numa resposta também traz o áudio, e findSticker acha', () => {
  const reply = { extendedTextMessage: { text: '!video', contextInfo: { stanzaId: 'FIG1', participant: '9@lid', quotedMessage: soundSticker() } } };
  const decoded = proto.Message.decode(proto.Message.encode(reply as proto.IMessage).finish());
  const message: WAMessage = { key: { remoteJid: '123@g.us', id: 'PEDIDO' }, message: decoded };
  const found = findSticker(message);
  assert.ok(found, 'achou a figurinha citada');
  assert.equal(found.animated, true);
  assert.equal(found.lottie, false);
  assert.equal(found.audio?.directPath, '/v/audio');
  assert.equal(found.message.key.id, 'FIG1');
  assert.equal(findSticker({ key: { remoteJid: 'x', id: 'y' }, message: { conversation: '!video' } }), undefined);
});

test('memória do som: lembra pelo id, volta depois de reabrir e guarda só as mais recentes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'bot-teste-som-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Na resposta, o WhatsApp copia só a imagem: o som é achado pelo id da figurinha original.
  const memory = new SoundMemory(dir, 2);
  memory.remember('A', audio);
  memory.remember('B', { ...audio, directPath: '/v/b' });
  memory.remember('SEM-CHAVE', { mimetype: 'audio/ogg' }); // sem mediaKey: não dá para baixar, ignora
  memory.flush();
  const reopened = new SoundMemory(dir, 2);
  assert.equal(reopened.size, 2);
  assert.deepEqual(Buffer.from(reopened.get('A')!.mediaKey!), Buffer.alloc(32, 2));
  reopened.remember('C', { ...audio, directPath: '/v/c' });
  assert.equal(reopened.get('A'), undefined, 'a mais antiga sai quando passa do limite');
  assert.equal(reopened.get('C')?.directPath, '/v/c');
});

test('!roubar: lê nome do pacote e autor; sem nome, não vale', () => {
  assert.equal(parseCommand('!roubar Meu pacote | Ana'), 'roubar');
  assert.equal(parseCommand('!renomear x'), 'roubar');
  assert.deepEqual(parseStealArgs('!roubar Meu pacote | Ana'), { pack: 'Meu pacote', author: 'Ana' });
  assert.deepEqual(parseStealArgs('!roubar   Figurinhas do grupo  '), { pack: 'Figurinhas do grupo' });
  assert.deepEqual(parseStealArgs('!roubar A | B | C'), { pack: 'A', author: 'B | C' });
  assert.equal(parseStealArgs('!roubar'), undefined);
  assert.equal(parseStealArgs('!roubar | Ana'), undefined);
  assert.equal(parseStealArgs(`!roubar ${'x'.repeat(200)}`)!.pack.length, MAX_STICKER_NAME);
});

test('!roubar troca o nome mantendo a figurinha (e os emojis que ela tinha)', async () => {
  const { sticker: original } = await createStaticSticker(await syntheticImage(), 'cortar', { packName: 'Antigo', publisher: 'Fulano', emojis: ['😀'] });
  const renamed = addStickerMetadata(original, { packName: 'Novo', publisher: 'Ana', emojis: readStickerMetadata(original)!.emojis as string[] });
  const meta = readStickerMetadata(renamed)!;
  assert.equal(meta['sticker-pack-name'], 'Novo');
  assert.equal(meta['sticker-pack-publisher'], 'Ana');
  assert.deepEqual(meta.emojis, ['😀']);
  assert.deepEqual(inspectWebp(renamed), inspectWebp(original));
});

test('comandos !video e !foto e a cor de fundo', () => {
  assert.equal(parseCommand('!video'), 'video');
  assert.equal(parseCommand('!mp4'), 'video');
  assert.equal(parseCommand('!foto preto'), 'foto');
  assert.equal(parseCommand('!img'), 'foto');
  assert.equal(parseBackground('!video'), 'branco');
  assert.equal(parseBackground('!video preto'), 'preto');
});

test('figurinha de imagem → vídeo parado de 5 s e foto', async () => {
  const { sticker: webp } = await createStaticSticker(await syntheticImage());
  const video = await stickerToVideo(webp);
  assert.equal(video.animated, false);
  assert.equal(video.gif, false);
  assert.equal(video.hasAudio, false);
  assert.ok(Math.abs(video.seconds - 5) < 0.2);
  assert.ok(video.thumbnail.length > 100);
  const photo = await stickerToImage(webp, { background: 'preto' });
  assert.equal(photo.image.subarray(0, 2).toString('hex'), 'ffd8'); // JPEG
  assert.equal(photo.width, 512);
});

test('figurinha com som → vídeo com o áudio (a animação repete até o som acabar)', async t => {
  if (!(await animatedWebpSupported())) { t.skip('este FFmpeg não lê WebP animado'); return; }
  const result = await createAnimatedSticker(await syntheticVideo(2), { withAudio: true });
  assert.ok(result.audio);
  // Áudio mais longo que a animação (6 s contra 2 s): o vídeo acompanha o áudio.
  const longAudio = await withTempDir(async dir => {
    const out = join(dir, 'longo.ogg');
    const { ffmpeg } = await import('../src/ffmpeg.js');
    await ffmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=6', '-c:a', 'libopus', out]);
    return (await import('node:fs/promises')).readFile(out);
  });
  const video = await stickerToVideo(result.sticker, { audio: longAudio });
  assert.equal(video.hasAudio, true);
  assert.equal(video.gif, false);
  assert.ok(Math.abs(video.seconds - 6) < 0.3, `duração ${video.seconds}`);
  const info = await withTempDir(async dir => {
    const file = join(dir, 'v.mp4');
    await writeFile(file, video.video);
    return probe(file);
  });
  assert.equal(info.hasAudio, true);
  assert.ok(Math.abs((info.durationSec ?? 0) - 6) < 0.3, `mp4 com ${info.durationSec} s`);

  // Sem som: uma volta da animação, para mandar como GIF.
  const gif = await stickerToVideo(result.sticker);
  assert.equal(gif.gif, true);
  assert.ok(Math.abs(gif.seconds - 2) < 0.3);
});

test('figurinha corrompida vira erro amigável', async () => {
  await assert.rejects(stickerToVideo(Buffer.from('não é webp')), (error: unknown) =>
    error instanceof ConversionError && error.code === 'ARQUIVO-ILEGIVEL');
});
