import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Erro com mensagem pronta para mostrar ao usuário no WhatsApp. `code` é o código curto que aparece
 * na resposta ("erro TAMANHO") para quem cuida do bot achar o problema no registro de erros.
 */
export class ConversionError extends Error {
  constructor(message: string, readonly code = 'CONVERSAO') { super(message); }
}

/** Falha interna de uma ferramenta (FFmpeg/ffprobe). A mensagem é técnica, só para o log. */
export class ToolError extends Error {}

/** O FFmpeg/ffprobe não está instalado (ou não está no PATH): não adianta tentar outro arquivo. */
export class ToolMissingError extends ToolError {}

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

export type RunResult = { stdout: string; stderr: string };

/**
 * Sinal de cancelamento do pedido em andamento (posto por `withTimeout` em src/queue.ts). Quando o pedido passa
 * do tempo, os FFmpeg/ffprobe/yt-dlp dele são encerrados e nada mais é enviado: sem isso, o trabalho seguia
 * rodando escondido, ocupando o computador além do MAX_PARALLEL.
 */
export const jobSignal = new AsyncLocalStorage<AbortSignal>();

/** Erro de um pedido que já passou do tempo (ninguém mais espera o resultado). */
export class CanceledError extends Error {}

/** Para o trabalho de um pedido que já passou do tempo, antes de enviar alguma coisa. */
export function stopIfCanceled(): void {
  if (jobSignal.getStore()?.aborted) throw new CanceledError('O pedido passou do tempo e foi cancelado.');
}

/** Roda um executável sem shell, com tempo limite. */
export function runFull(file: string, args: string[], timeoutMs = 60_000): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024, windowsHide: true, signal: jobSignal.getStore() },
      (error, stdout, stderr) => {
        if (!error) { resolve({ stdout, stderr }); return; }
        if (error.name === 'AbortError') { reject(new CanceledError(`${file} encerrado: o pedido passou do tempo.`)); return; }
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') reject(new ToolMissingError(`"${file}" não foi encontrado. Instale o FFmpeg e coloque-o no PATH.`));
        else if ((error as { killed?: boolean }).killed) reject(new ToolError(`${file} passou do tempo limite (${timeoutMs / 1000} s).`));
        else reject(new ToolError(`${file} falhou: ${String(stderr || error.message).trim().slice(-500)}`));
      });
  });
}

export const ffmpeg = (args: string[], timeoutMs?: number) =>
  runFull(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...args], timeoutMs);

/** Cria uma pasta temporária, entrega para `work` e apaga tudo no final. */
export async function withTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'figurinha-som-'));
  try { return await work(dir); }
  // Falha ao apagar (antivírus, arquivo ainda aberto no Windows) não pode esconder o erro real nem estragar um pedido que deu certo.
  finally { await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }
}

export type MediaInfo = { hasVideo: boolean; hasAudio: boolean; durationSec?: number; width?: number; height?: number; fps?: number };

export async function probe(path: string): Promise<MediaInfo> {
  let out: string;
  try {
    out = (await runFull(FFPROBE, ['-v', 'error', '-show_entries',
      'format=duration:stream=codec_type,width,height,avg_frame_rate', '-of', 'json', path], 20_000)).stdout;
  } catch (error) {
    if (error instanceof ToolMissingError || error instanceof CanceledError) throw error;
    throw new ConversionError('Não consegui ler esse arquivo. Ele pode estar corrompido ou num formato não suportado.', 'ARQUIVO-ILEGIVEL');
  }
  const data = JSON.parse(out) as {
    streams?: { codec_type?: string; width?: number; height?: number; avg_frame_rate?: string }[];
    format?: { duration?: string };
  };
  const video = data.streams?.find(s => s.codec_type === 'video');
  const duration = Number(data.format?.duration);
  const [num, den] = (video?.avg_frame_rate ?? '').split('/').map(Number);
  const fps = num && den ? num / den : undefined;
  return {
    hasVideo: !!video,
    hasAudio: !!data.streams?.some(s => s.codec_type === 'audio'),
    durationSec: Number.isFinite(duration) && duration > 0 ? duration : undefined,
    width: video?.width,
    height: video?.height,
    fps: fps && Number.isFinite(fps) && fps > 0 && fps < 1000 ? fps : undefined,
  };
}

let animatedWebp: Promise<boolean> | undefined;
/**
 * O FFmpeg consegue LER WebP animado (figurinha animada)? Só as versões novas têm o leitor "webp_anim";
 * nas antigas, figurinha animada não vira vídeo. Conferido uma vez e guardado.
 */
export function animatedWebpSupported(): Promise<boolean> {
  animatedWebp ??= runFull(FFMPEG, ['-hide_banner', '-demuxers'], 10_000)
    .then(({ stdout }) => /\swebp_anim\s/.test(stdout), () => false);
  return animatedWebp;
}

/** Versão do FFmpeg instalado ("9.0.2"), para mostrar na abertura. */
export async function ffmpegVersion(): Promise<string | undefined> {
  try {
    const { stdout } = await runFull(FFMPEG, ['-hide_banner', '-version'], 10_000);
    return /version\s+n?([\w.]+)/.exec(stdout)?.[1];
  } catch { return undefined; }
}

/**
 * Confere na inicialização se o FFmpeg instalado tem o que o bot precisa.
 * Devolve a lista de problemas (vazia = tudo certo).
 */
export async function checkTools(): Promise<string[]> {
  const problems: string[] = [];
  try {
    const { stdout } = await runFull(FFMPEG, ['-hide_banner', '-encoders'], 20_000);
    for (const encoder of ['libwebp_anim', 'libwebp', 'libopus', 'libx264'])
      if (!new RegExp(`\\s${encoder}\\s`).test(stdout)) problems.push(`O FFmpeg instalado não tem o encoder "${encoder}".`);
  } catch (error) { problems.push(error instanceof Error ? error.message : String(error)); }
  try { await runFull(FFPROBE, ['-version'], 20_000); }
  catch (error) { problems.push(error instanceof Error ? error.message : String(error)); }
  return problems;
}
