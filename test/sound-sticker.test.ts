import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { encryptedStream, proto, type WASocket } from '@whiskeysockets/baileys';
import { createAnimatedSticker } from '../src/convert.js';
import { createStreamingSidecar, sendSoundSticker, wrapSoundSticker } from '../src/sound-sticker.js';
import { protoFields, syntheticVideo } from './helpers.js';

const one = (fields: Map<number, Uint8Array[]>, n: number) => {
  const value = fields.get(n)?.[0];
  assert.ok(value, `campo ${n} ausente`);
  return value;
};

test('figurinha com som sai byte a byte igual ao formato que já funcionava (134 › 1 › 26 › 26)', () => {
  // Gerado pela versão 0.7.1, que montava os bytes por conta própria e foi testada em celulares de verdade.
  const expected = 'b208b5010ab201d201ae01222001010101010101010101010101010101010101010101010101010101010101012a0a696d6167652f77656270308004388004420c2f762f6669677572696e686168018a01110a084f524947494e414c120531406c6964d201531216617564696f2f6f67673b20636f646563733d6f70757328033a2002020202020202020202020202020202020202020202020202020202020202024a082f762f617564696f92010a07070707070707070707';
  const sticker = {
    mimetype: 'image/webp', isAnimated: true, width: 512, height: 512, mediaKey: Buffer.alloc(32, 1), directPath: '/v/figurinha',
    contextInfo: { stanzaId: 'ORIGINAL', participant: '1@lid' },
  };
  const audio = {
    mimetype: 'audio/ogg; codecs=opus', seconds: 3, mediaKey: Buffer.alloc(32, 2), directPath: '/v/audio', streamingSidecar: Buffer.alloc(10, 7),
  };
  const message = wrapSoundSticker({ stickerMessage: sticker }, audio);
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
  assert.equal(hex(proto.Message.encode(message).finish()), expected);
  // Cópia para os outros aparelhos da conta: a mesma mensagem dentro de deviceSentMessage.
  const device = protoFields(proto.Message.encode({ deviceSentMessage: { destinationJid: 'x@s.whatsapp.net', message } }).finish());
  assert.equal(hex(one(protoFields(one(device, 31)), 2)), expected);
  assert.equal('audioMessage' in sticker, false, 'não muda a figurinha recebida');
});

test('sidecar: 10 bytes por bloco de 64 KiB e recusa hash errado', async () => {
  for (const size of [5_000, 70_000]) {
    const audio = randomBytes(size);
    const { mediaKey, fileEncSha256 } = await encryptedStream(audio, 'audio');
    const sidecar = await createStreamingSidecar(audio, mediaKey, fileEncSha256);
    assert.equal(sidecar.length, 10 * Math.ceil((size + 16 - (size % 16)) / 65_536));
    await assert.rejects(createStreamingSidecar(audio, mediaKey, Buffer.alloc(32)));
  }
});

test('envio completo com socket falso: dois uploads e uma mensagem sonora citando o vídeo', async () => {
  const video = await syntheticVideo(2);
  const { sticker, durationMs, audio } = await createAnimatedSticker(video, { withAudio: true });
  assert.ok(audio);
  const uploads: string[] = [];
  let relayed: Uint8Array | undefined;
  const socket = {
    user: { id: '5511900000000@s.whatsapp.net' },
    waUploadToServer: async (_path: string, opts: { mediaType: string }) => {
      uploads.push(opts.mediaType);
      return { mediaUrl: 'https://example.invalid/m', directPath: '/m' };
    },
    relayMessage: async (_jid: string, msg: proto.IMessage) => { relayed = proto.Message.encode(msg).finish(); return 'id'; },
  } as unknown as WASocket;
  const quoted = { key: { id: 'ORIGINAL', remoteJid: '5511800000000@s.whatsapp.net' }, message: { videoMessage: {} } };

  await sendSoundSticker(socket, '5511800000000@s.whatsapp.net', { sticker, audio, durationMs, quoted });

  assert.deepEqual([...uploads].sort(), ['audio', 'sticker']); // sobem ao mesmo tempo, em qualquer ordem
  assert.ok(relayed);
  const wrapped = protoFields(one(protoFields(one(protoFields(relayed), 134)), 1));
  const stickerFields = protoFields(one(wrapped, 26));
  const context = protoFields(one(stickerFields, 17));
  assert.equal(Buffer.from(one(context, 1)).toString(), 'ORIGINAL'); // ContextInfo.stanzaId
  const audioFields = protoFields(one(stickerFields, 26));
  assert.ok(audioFields.has(7) && audioFields.has(8) && audioFields.has(18)); // mediaKey, fileEncSha256, sidecar
});
