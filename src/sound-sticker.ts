/**
 * Envio e leitura de figurinha com som.
 *
 * O WhatsApp representa a figurinha sonora como uma StickerMessage que carrega uma AudioMessage,
 * embrulhada em `audioStickerMessage` (um FutureProofMessage, que versões antigas do WhatsApp ignoram):
 *
 *   Message
 *    └─ 134 audioStickerMessage (FutureProofMessage)
 *         └─ 1 Message
 *              └─ 26 stickerMessage (WebP animado)
 *                   └─ 26 audioMessage (Ogg/Opus + streamingSidecar)
 *
 * O Baileys conhece esses campos desde a 7.2.2. Antes disso o bot montava os bytes por conta própria; um teste
 * confere que o formato enviado continua o mesmo. O bot não usa o `sound` do sendMessage porque ele não calcula
 * o streamingSidecar e não deixa subir o áudio enquanto a imagem ainda está sendo convertida.
 */
import { createCipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  BufferJSON, generateWAMessageFromContent, getMediaKeys, prepareWAMessageMedia, type proto,
  type WAMessage, type WASocket,
} from '@whiskeysockets/baileys';

const SIDECAR_CHUNK = 64 * 1024;

/** Põe o áudio na figurinha e embrulha como o WhatsApp espera. */
export function wrapSoundSticker(content: proto.IMessage, audio: proto.Message.IAudioMessage): proto.IMessage {
  const { stickerMessage, ...rest } = content;
  return { ...rest, audioStickerMessage: { message: { stickerMessage: { ...stickerMessage, audioMessage: audio } } } };
}

/** Onde versões do bot até a 0.7.1 guardavam o áudio; ainda pode aparecer num pedido salvo em `dados/pedidos.json`. */
type OldSticker = proto.Message.IStickerMessage & { soundStickerAudio?: proto.Message.IAudioMessage };

/** O áudio de uma figurinha com som recebida (ou undefined, se for figurinha comum). */
export function stickerAudio(sticker: proto.Message.IStickerMessage | null | undefined): proto.Message.IAudioMessage | undefined {
  return sticker?.audioMessage ?? (sticker as OldSticker | null | undefined)?.soundStickerAudio;
}

/**
 * streamingSidecar do áudio, a mesma conta do WhatsApp Web (WAWebCryptoCalculateStreamingSidecar): sobre
 * IV + arquivo cifrado + MAC (os 10 bytes do fim), um HMAC-SHA256 truncado em 10 bytes para cada bloco de
 * 64 KiB mais os 16 bytes seguintes. Até a 0.9.0 o MAC ficava de fora e o último bloco saía errado.
 * Refaz a cifragem com a mesma mediaKey do upload e confere o hash antes de confiar no resultado.
 */
export async function createStreamingSidecar(audio: Buffer, mediaKey: Uint8Array, fileEncSha256: Uint8Array): Promise<Buffer> {
  const { iv, cipherKey, macKey } = await getMediaKeys(Buffer.from(mediaKey), 'audio');
  if (!iv || !cipherKey || !macKey) throw new Error('Não consegui derivar as chaves do áudio.');
  const cipher = createCipheriv('aes-256-cbc', cipherKey, iv);
  const encrypted = Buffer.concat([cipher.update(audio), cipher.final()]);
  const mac = createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10);
  const hash = createHash('sha256').update(encrypted).update(mac).digest();
  if (hash.length !== fileEncSha256.length || !timingSafeEqual(hash, Buffer.from(fileEncSha256)))
    throw new Error('O áudio cifrado não confere com o que foi enviado ao servidor.');
  const file = Buffer.concat([iv, encrypted, mac]);
  const parts: Buffer[] = [];
  for (let start = 0; start < file.length - iv.length; start += SIDECAR_CHUNK) {
    const block = file.subarray(start, start + SIDECAR_CHUNK + iv.length);
    parts.push(createHmac('sha256', macKey).update(block).digest().subarray(0, 10));
  }
  return Buffer.concat(parts);
}

export type SoundStickerInput = {
  sticker: Buffer;      // WebP animado 512×512
  audio: Buffer;        // Ogg/Opus
  durationMs: number;
  quoted?: WAMessage;
  /** Áudio que já começou a subir antes (enquanto o vídeo era convertido). Se falhar, sobe de novo. */
  uploadedAudio?: Promise<proto.Message.IAudioMessage>;
};

const uploadOptions = (socket: WASocket) => ({ upload: socket.waUploadToServer, mediaUploadTimeoutMs: 60_000 });

/**
 * Sobe o áudio da figurinha (com o streamingSidecar). Pode começar antes de a imagem ficar pronta:
 * o áudio sai da conversão em ~0,3 s, e a imagem leva alguns segundos.
 */
export async function uploadStickerAudio(socket: WASocket, audio: Buffer): Promise<proto.Message.IAudioMessage> {
  const sound = await prepareWAMessageMedia({ audio, mimetype: 'audio/ogg; codecs=opus', seconds: 1 }, uploadOptions(socket));
  const audioMessage = sound.audioMessage;
  if (!audioMessage?.mediaKey || !audioMessage.fileEncSha256) throw new Error('Falha ao preparar o áudio da figurinha.');
  audioMessage.streamingSidecar = await createStreamingSidecar(audio, audioMessage.mediaKey, audioMessage.fileEncSha256);
  return audioMessage;
}

/**
 * Faz upload das duas mídias (ao mesmo tempo), monta a mensagem sonora e envia.
 * Devolve o id da mensagem e o áudio enviado (para o bot lembrar o som dessa figurinha; veja SoundMemory).
 */
export async function sendSoundSticker(socket: WASocket, jid: string, input: SoundStickerInput): Promise<{ id: string; audio: proto.Message.IAudioMessage }> {
  if (!socket.user?.id) throw new Error('Socket ainda não autenticado.');
  const [visual, audioMessage] = await Promise.all([
    prepareWAMessageMedia({ sticker: input.sticker, isAnimated: true, width: 512, height: 512 }, uploadOptions(socket)),
    (input.uploadedAudio ?? Promise.reject(new Error('sem upload prévio'))).catch(() => uploadStickerAudio(socket, input.audio)),
  ]);
  if (!visual.stickerMessage) throw new Error('Falha ao preparar as mídias da figurinha.');
  audioMessage.seconds = Math.max(1, Math.ceil(input.durationMs / 1000));

  const message = generateWAMessageFromContent(jid, visual, { userJid: socket.user.id, quoted: input.quoted });
  if (!message.message?.stickerMessage || !message.key.id) throw new Error('Falha ao montar a mensagem.');
  message.message.stickerMessage.isAnimated = true;

  await socket.relayMessage(jid, wrapSoundSticker(message.message, audioMessage), { messageId: message.key.id });
  return { id: message.key.id, audio: audioMessage };
}

/**
 * Memória do som das figurinhas com som vistas pelo bot (as que ele fez e as que chegaram nas conversas),
 * em `dados/figurinhas-com-som.json`. Precisa existir porque, quando alguém RESPONDE a uma figurinha com som,
 * o WhatsApp copia na resposta só a imagem: o som só é achado pelo id da mensagem original.
 * Guarda as 1000 mais recentes (só as chaves para baixar o áudio, nada de conteúdo de conversa).
 */
export class SoundMemory {
  private readonly items = new Map<string, proto.Message.IAudioMessage>();
  private readonly file: string;
  private saveTimer: NodeJS.Timeout | undefined;

  constructor(dir: string, private readonly limit = 1000) {
    this.file = join(dir, 'figurinhas-com-som.json');
    try {
      const saved = JSON.parse(readFileSync(this.file, 'utf8'), BufferJSON.reviver) as [string, proto.Message.IAudioMessage][];
      for (const [id, audio] of saved) if (id && audio) this.items.set(id, audio);
    } catch { /* ainda não há memória */ }
  }

  get size(): number { return this.items.size; }

  get(id: string | null | undefined): proto.Message.IAudioMessage | undefined {
    return id ? this.items.get(id) : undefined;
  }

  remember(id: string | null | undefined, audio: proto.Message.IAudioMessage | undefined): void {
    if (!id || !audio?.mediaKey || !audio.directPath) return;
    this.items.delete(id);
    this.items.set(id, audio);
    while (this.items.size > this.limit) this.items.delete(this.items.keys().next().value!);
    // Grava pouco depois (várias figurinhas seguidas = uma gravação só).
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 2000);
    this.saveTimer.unref?.();
  }

  flush(): void {
    clearTimeout(this.saveTimer);
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const temp = `${this.file}.tmp`;
      writeFileSync(temp, JSON.stringify([...this.items], BufferJSON.replacer));
      renameSync(temp, this.file);
    } catch { /* sem disco: fica só na memória */ }
  }
}
