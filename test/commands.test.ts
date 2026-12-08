import test from 'node:test';
import assert from 'node:assert/strict';
import type { WAMessage } from '@whiskeysockets/baileys';
import { findMedia, findMessageLink, messageText, parseCommand, phoneVariants } from '../src/commands.js';

test('ALLOWED_NUMBERS aceita número sem 55 e com ou sem o 9 da frente', () => {
  assert.deepEqual(phoneVariants('85 99999-8888'), ['5585999998888', '85999998888', '558599998888']);
  assert.deepEqual(phoneVariants('5511999998888'), ['5511999998888', '551199998888']);
  assert.deepEqual(phoneVariants('558599998888'), ['558599998888', '5585999998888']);
  assert.deepEqual(phoneVariants('551133334444'), ['551133334444']);
  assert.deepEqual(phoneVariants('14155550100'), ['14155550100']);
  assert.deepEqual(phoneVariants(''), []);
});

test('reconhece comandos e apelidos, ignorando maiúsculas', () => {
  assert.equal(parseCommand('!SOM'), 'som');
  assert.equal(parseCommand('!som engraçado'), 'som');
  assert.equal(parseCommand('!fig'), 'figurinha');
  assert.equal(parseCommand('!IMG+SOM https://youtu.be/abcdef12345'), 'imgSom');
  assert.equal(parseCommand('!vid+som https://youtu.be/abcdef12345'), 'vidSom');
  assert.equal(parseCommand('!ajuda'), 'ajuda');
  assert.equal(parseCommand('som'), undefined);
  assert.equal(parseCommand(''), undefined);
});

test('acha o vídeo na própria mensagem, inclusive em mensagem temporária', () => {
  const message = { key: { id: 'A', remoteJid: 'x@s.whatsapp.net' },
    message: { ephemeralMessage: { message: { videoMessage: { caption: '!som', fileLength: 1000 } } } } } as WAMessage;
  assert.equal(findMedia(message)?.kind, 'video');
  assert.equal(findMedia(message)?.message, message);
});

test('acha o vídeo citado quando o comando é uma resposta', () => {
  const message = { key: { id: 'B', remoteJid: 'grupo@g.us' }, message: { extendedTextMessage: { text: '!som',
    contextInfo: { stanzaId: 'VIDEO', participant: 'y@s.whatsapp.net', quotedMessage: { videoMessage: { gifPlayback: true } } } } } } as WAMessage;
  const media = findMedia(message);
  assert.equal(messageText(message.message!), '!som');
  assert.equal(media?.kind, 'video');
  assert.equal(media?.gif, true);
  assert.equal(media?.message.key.id, 'VIDEO');
  assert.equal(media?.message.key.participant, 'y@s.whatsapp.net');
});

test('acha a foto citada e o link enviado junto de !img+som', () => {
  const message = { key: { id: 'B', remoteJid: 'grupo@g.us' }, message: { extendedTextMessage: {
    text: '!img+som https://www.youtube.com/watch?v=abcdef12345',
    contextInfo: { stanzaId: 'IMAGE', participant: 'y@s.whatsapp.net', quotedMessage: { imageMessage: { fileLength: 1000 } } },
  } } } as WAMessage;
  assert.equal(parseCommand(messageText(message.message!)), 'imgSom');
  assert.equal(findMedia(message)?.kind, 'image');
  assert.deepEqual(findMessageLink(message), { url: 'https://www.youtube.com/watch?v=abcdef12345', platform: 'youtube' });
});

test('texto sem mídia não acha nada', () => {
  assert.equal(findMedia({ key: { id: 'C' }, message: { conversation: '!som' } } as WAMessage), undefined);
});

test('vídeo mandado como documento (com legenda) também vale', () => {
  const message = { key: { id: 'D', remoteJid: 'x@s.whatsapp.net' }, message: { documentWithCaptionMessage: { message: {
    documentMessage: { mimetype: 'video/mp4', caption: '!som', fileLength: 2000 } } } } } as WAMessage;
  const content = findMedia(message);
  assert.equal(content?.kind, 'video');
  assert.equal(parseCommand(messageText(message.message!.documentWithCaptionMessage!.message!)), 'som');
  const pdf = { key: { id: 'E' }, message: { documentMessage: { mimetype: 'application/pdf' } } } as WAMessage;
  assert.equal(findMedia(pdf), undefined);
});

test('trecho: lê início e intervalo em vários formatos', async () => {
  const { parseClip, parseTime, formatTime } = await import('../src/commands.js');
  assert.equal(parseTime('42'), 42);
  assert.equal(parseTime('42s'), 42);
  assert.equal(parseTime('0:42'), 42);
  assert.equal(parseTime('1:02:03'), 3723);
  assert.equal(parseTime('0:42.5'), 42.5);
  assert.equal(parseTime('0:75'), undefined);
  assert.equal(parseTime('abc'), undefined);
  assert.deepEqual(parseClip('!som 0:42 https://youtu.be/x'), { start: 42 });
  assert.deepEqual(parseClip('!som https://youtu.be/x 1:00-1:06'), { start: 60, seconds: 6 });
  assert.deepEqual(parseClip('!som inteiro 0:10'), { start: 10 });
  assert.deepEqual(parseClip('!img+som 0:42-0:52 https://youtu.be/x', '!img+som'), { start: 42, seconds: 10 });
  assert.match((parseClip('!vid+som 0:50-0:40', '!vid+som') as { error: string }).error, /!vid\+som/);
  assert.equal(parseClip('!som https://youtu.be/x'), undefined);
  assert.equal(parseClip('!som inteiro'), undefined);
  assert.ok('error' in (parseClip('!som 0:50-0:40') as object));
  assert.ok('error' in (parseClip('!som 9:99') as object));
  assert.equal(formatTime(42), '0:42');
  assert.equal(formatTime(3723), '1:02:03');
});

test('avisa quando um número do ALLOWED_NUMBERS foi tratado como brasileiro sem o 55', async () => {
  const { allowedNumberWarnings, assumedBrazilian } = await import('../src/commands.js');
  assert.equal(assumedBrazilian('79991234567'), true, 'russo sem +: parece brasileiro (DDD 79)');
  assert.equal(assumedBrazilian('11 99999-8888'), true);
  assert.equal(assumedBrazilian('5511999998888'), false);
  assert.equal(assumedBrazilian('14155550100'), false);
  const avisos = allowedNumberWarnings(['5511999998888', '79991234567', '4155550100', '14155550100']);
  assert.equal(avisos.length, 2);
  assert.match(avisos[0]!, /79991234567.*\+55 79 991234567.*código do país/);
  assert.match(avisos[1]!, /4155550100.*\+55 41 55550100/);
});

test('duração do pedido: vídeo enviado sai inteiro (até 30 s), link sai com 10 s, !fig até 10 s', async () => {
  const { clipLength } = await import('../src/commands.js');
  assert.equal(clipLength('som', true), 30, 'vídeo enviado com !som');
  assert.equal(clipLength('som', false), 10, '!som <link>');
  assert.equal(clipLength('som', false, 23), 23, '!som 0:42-1:05 <link>');
  assert.equal(clipLength('som', true, 5), 5, 'trecho curto pedido num vídeo enviado');
  assert.equal(clipLength('som', true, 90), 30, 'pedido acima do máximo');
  assert.equal(clipLength('figurinha', true), 10);
  assert.equal(clipLength('figurinha', false, 25), 10);
});

test('duração de !vid+som e !img+som: padrão diferente, trecho explícito até 30 s', async () => {
  const { linkedAudioClipLength } = await import('../src/commands.js');
  assert.equal(linkedAudioClipLength('vidSom'), 10);
  assert.equal(linkedAudioClipLength('vidSom', 23), 23);
  assert.equal(linkedAudioClipLength('vidSom', 90), 30);
  assert.equal(linkedAudioClipLength('imgSom'), 30);
  assert.equal(linkedAudioClipLength('imgSom', 12), 12);
});

test('dica de trecho menor quando a figurinha longa sai travada', async () => {
  const { choppyNotice } = await import('../src/commands.js');
  // 30 s de vídeo de 30 fps que precisou descer para 5 quadros/s: avisa, sugerindo 10 s a partir do mesmo início.
  const aviso = choppyNotice({ fps: 5, sourceFps: 15, startSeconds: 0, clipSeconds: 30 });
  assert.match(aviso ?? '', /5 quadros por segundo/);
  assert.match(aviso ?? '', /!som 0:00-0:10/);
  assert.match(choppyNotice({ fps: 6, sourceFps: 15, startSeconds: 12, clipSeconds: 20 }, 30) ?? '', /!som 0:42-0:52/);
  // Fluida o bastante, trecho já curto, ou o vídeo já tinha poucos quadros: não avisa.
  assert.match(choppyNotice({ fps: 5, sourceFps: 15, startSeconds: 0, clipSeconds: 30 }, 42, '!vid+som', '<link>') ?? '',
    /\*!vid\+som 0:42-0:52 <link>\*/, '!vid+som sugere o trecho do áudio, com o link');
  assert.equal(choppyNotice({ fps: 10, sourceFps: 15, clipSeconds: 30 }), undefined);
  assert.equal(choppyNotice({ fps: 5, sourceFps: 15, clipSeconds: 10 }), undefined);
  assert.equal(choppyNotice({ fps: 5, sourceFps: 5, clipSeconds: 30 }), undefined);
  assert.equal(choppyNotice({ clipSeconds: 30 }), undefined);
});
