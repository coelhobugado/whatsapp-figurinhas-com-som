/**
 * Figurinha → vídeo ou imagem (comandos !video e !foto).
 *
 * - Figurinha COM SOM → MP4 com o áudio. Se o som for mais longo que a animação, a animação repete até ele acabar.
 * - Figurinha animada sem som → MP4 curto, enviado como "GIF" do WhatsApp (repete sozinho).
 * - Figurinha de imagem → vídeo parado de alguns segundos (!video) ou foto (!foto).
 *
 * Vídeo e JPEG não têm transparência: o fundo transparente da figurinha vira branco (padrão) ou preto.
 * Tudo é convertido aqui, com o FFmpeg; nada sai do computador.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { animatedWebpSupported, ConversionError, ffmpeg, probe, ToolError, ToolMissingError, withTempDir } from './ffmpeg.js';
import { inspectWebp, type WebpInfo } from './webp.js';

export type Background = 'branco' | 'preto';
/** Duração do vídeo feito de uma figurinha parada. */
export const STILL_VIDEO_SECONDS = 5;
/** Vídeo no máximo deste tamanho (folga sobre os até 30 s de áudio da figurinha com som). */
export const MAX_EXPORT_SECONDS = 120;
/** Quadros por segundo do vídeo: os da própria animação (as do bot têm 15), no máximo 30; parada, 10. */
function frameRate(info: WebpInfo): number {
  if (!info.animated || !info.durationMs) return 10;
  return Math.min(30, Math.max(5, Math.round(info.frames / (info.durationMs / 1000))));
}

export type ExportedVideo = {
  video: Buffer;
  /** Miniatura JPEG pequena, para a prévia no WhatsApp. */
  thumbnail: Buffer;
  seconds: number;
  width: number;
  height: number;
  /** Animada sem som: enviar como GIF do WhatsApp (repete sozinho). */
  gif: boolean;
  hasAudio: boolean;
  animated: boolean;
};

export type ExportedImage = { image: Buffer; thumbnail: Buffer; width: number; height: number };

/** "branco"/"preto" no texto do comando ("!video preto"). Padrão: branco. */
export function parseBackground(text: string): Background {
  return /\b(preto|escuro|black)\b/i.test(text) ? 'preto' : 'branco';
}

function readSticker(webp: Buffer): WebpInfo {
  try { return inspectWebp(webp); }
  catch { throw new ConversionError('Essa figurinha veio num formato que não consigo abrir.', 'ARQUIVO-ILEGIVEL'); }
}

/** Dimensões pares (exigência do H.264), no máximo 512. */
function evenSize(info: WebpInfo): { width: number; height: number } {
  const even = (n: number) => Math.max(2, Math.floor(Math.min(n || 512, 512) / 2) * 2);
  return { width: even(info.width), height: even(info.height) };
}

/** Filtro: a figurinha por cima de um fundo de cor única (vídeo/JPEG não têm transparência). */
function overBackground(background: Background, width: number, height: number, rate?: number): string {
  const color = background === 'preto' ? 'black' : 'white';
  return `color=c=${color}:s=${width}x${height}${rate ? `:r=${rate}` : ''}[bg];` +
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,format=rgba[fg];` +
    `[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[v]`;
}

async function assertAnimatedSupport(info: WebpInfo): Promise<void> {
  if (info.animated && !(await animatedWebpSupported()))
    throw new ConversionError('Essa figurinha é animada e o FFmpeg deste computador é antigo demais para abri-la. Avise quem cuida do bot.', 'FFMPEG-ANTIGO');
}

const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'];

async function thumbnailOf(file: string, dir: string): Promise<Buffer> {
  const out = join(dir, 'miniatura.jpg');
  await ffmpeg(['-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=96:-2', '-q:v', '5', out], 30_000);
  return readFile(out);
}

/** Figurinha (e o áudio dela, se for com som) → MP4. */
export async function stickerToVideo(webp: Buffer, options: { audio?: Buffer; background?: Background } = {}): Promise<ExportedVideo> {
  const info = readSticker(webp);
  await assertAnimatedSupport(info);
  const background = options.background ?? 'branco';
  const { width, height } = evenSize(info);
  return withTempDir(async dir => {
    const source = join(dir, 'figurinha.webp'), base = join(dir, 'base.mkv'), output = join(dir, 'video.mp4');
    await writeFile(source, webp);
    let audioFile: string | undefined, audioSeconds = 0;
    if (options.audio?.length) {
      audioFile = join(dir, 'audio.ogg');
      await writeFile(audioFile, options.audio);
      audioSeconds = Math.min(MAX_EXPORT_SECONDS, (await probe(audioFile).catch(() => undefined))?.durationSec ?? 0);
      if (!audioSeconds) audioFile = undefined;
    }

    try {
      // 1. A figurinha vira um vídeo intermediário com fundo (uma volta da animação, ou a imagem parada).
      const still = !info.animated;
      const oneLoop = still ? (audioFile ? audioSeconds : STILL_VIDEO_SECONDS) : Math.max(0.1, info.durationMs / 1000);
      await ffmpeg(['-loglevel', 'error', ...(still ? ['-loop', '1'] : []), '-i', source,
        '-filter_complex', overBackground(background, width, height, frameRate(info)), '-map', '[v]',
        ...(still ? ['-t', oneLoop.toFixed(3)] : []), ...X264, '-crf', '16', base], 120_000);

      // 2. Com som: repete a animação até o fim do áudio. Sem som: uma volta só.
      const seconds = audioFile ? audioSeconds : oneLoop;
      const loops = audioFile && !still ? Math.max(0, Math.ceil(audioSeconds / oneLoop) - 1) : 0;
      await ffmpeg(['-loglevel', 'error', ...(loops ? ['-stream_loop', String(loops)] : []), '-i', base,
        ...(audioFile ? ['-i', audioFile, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '128k'] : ['-map', '0:v', '-an']),
        '-t', seconds.toFixed(3), '-c:v', 'copy', '-movflags', '+faststart', output], 120_000);

      return {
        video: await readFile(output), thumbnail: await thumbnailOf(output, dir), seconds, width, height,
        gif: info.animated && !audioFile, hasAudio: !!audioFile, animated: info.animated,
      };
    } catch (error) {
      if (error instanceof ToolError && !(error instanceof ToolMissingError))
        throw new ConversionError('Não consegui transformar essa figurinha em vídeo.', 'FIGURINHA-VIDEO');
      throw error;
    }
  });
}

/** Figurinha → foto JPEG (da animada, o primeiro quadro). */
export async function stickerToImage(webp: Buffer, options: { background?: Background } = {}): Promise<ExportedImage> {
  const info = readSticker(webp);
  await assertAnimatedSupport(info);
  const { width, height } = evenSize(info);
  return withTempDir(async dir => {
    const source = join(dir, 'figurinha.webp'), output = join(dir, 'foto.jpg');
    await writeFile(source, webp);
    try {
      await ffmpeg(['-loglevel', 'error', '-i', source, '-filter_complex', overBackground(options.background ?? 'branco', width, height),
        '-map', '[v]', '-frames:v', '1', '-q:v', '2', output], 60_000);
      return { image: await readFile(output), thumbnail: await thumbnailOf(output, dir), width, height };
    } catch (error) {
      if (error instanceof ToolError && !(error instanceof ToolMissingError))
        throw new ConversionError('Não consegui transformar essa figurinha em foto.', 'FIGURINHA-FOTO');
      throw error;
    }
  });
}
