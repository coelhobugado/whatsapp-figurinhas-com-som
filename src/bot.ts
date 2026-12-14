import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import makeWASocket, {
  DisconnectReason, downloadMediaMessage, jidDecode, jidNormalizedUser, normalizeMessageContent, useMultiFileAuthState,
  type GroupMetadata, type WAMessage, type WASocket,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import {
  ADMIN_HELP_TEXT, allowedNumberWarnings, autoStickerMedia, choppyNotice, clipLength, commandArgument, findMedia, findMessageLink, findSticker, formatTime,
  linkedAudioClipLength,
  GROUP_ADMIN_COMMANDS, GROUP_OWNER_COMMANDS, helpText, messageText, parseClip, parseCommand, parseFit, parseOnOff,
  parseStealArgs, parseTime, parseUpdateAction, phoneVariants, STEAL_HELP, suggestCommand,
  type Command, type GroupAdminCommand, type GroupOwnerCommand, type MediaCommand, type StickerSource, type UpdateAction,
} from './commands.js';
import {
  createAnimatedSticker, createStaticSticker, MAX_ANIMATED_BYTES, MAX_INPUT_BYTES, MAX_SECONDS, MAX_SOUND_BYTES, MAX_SOUND_SECONDS,
  MAX_STATIC_BYTES, normalizeStickerAudio, stillToAnimated, type StickerResult,
} from './convert.js';
import {
  classifyError, DownloadError, errorFooter, ErrorLog, formatErrorDetail, formatErrorList, SendError, technicalText,
  type ErrorContext,
} from './errors.js';
import { checkTools, ConversionError, ffmpeg, ffmpegVersion, probe, ToolError, withTempDir } from './ffmpeg.js';
import { downloadFromLink, findLink, LinkError, PLATFORM_NAME, youtubeStart, type FoundLink, type LinkClip } from './link-download.js';
import { FloodGuard, Pacer, RateLimiter } from './limits.js';
import { PendingStore, slimMessage, type PendingJob } from './pending.js';
import { FairQueue, TimeoutError, withTimeout, type AddResult, type RefusalReason } from './queue.js';
import { markConnected, qrPageUrl, setQr, setQrStudio, startQrPage } from './qr-page.js';
import { StudioError, type StudioLoaded, type StudioPreview, type StudioRequest, type StudioSendRequest } from './web-studio.js';
import { InboxError, isWebp, loadOrCreateToken, startLocalInbox, type InboxFile, type InboxResult, type InboxSticker } from './local-inbox.js';
import { forgetWhatsAppVersion, whatsAppVersion } from './wa-version.js';
import { newPollSecret, PollMenus, pollValues, type PollMenu, type PollOption } from './poll-menu.js';
import { commandScope, GroupSettings, isGroupJid, parseGroupState, parseInviteCode, parseOwnerInSilenced, parseTarget, type GroupConfig } from './group-settings.js';
import { installSoundStickerDecoder, sendSoundSticker, SoundMemory, stickerAudio, uploadStickerAudio } from './sound-sticker.js';
import { parseBackground, stickerToImage, stickerToVideo } from './sticker-export.js';
import { addStickerMetadata, inspectWebp, readStickerMetadata } from './webp.js';
import { attachPrompt, detachPrompt, header, lines, log, paint, quietSignalLogs, status } from './terminal.js';
import {
  checkForUpdate, EXIT_CRASH, EXIT_RESTART, EXIT_RESTART_INSTALL, installedVersion, ROOT, saveEnvSetting, UPDATE_INTERVAL_MS,
  type UpdateCheck,
} from './updater.js';

// ---------------------------------------------------------------- configuração (.env)
const AUTH_DIR = process.env.AUTH_DIR || './sessao';
/** Pedidos pendentes e registro de erros. */
const DATA_DIR = process.env.DATA_DIR || './dados';
const QR_PORT = Number(process.env.QR_PORT || 3999);
/** Entrada local (extensão do navegador ou script neste computador manda figurinha pronta para o dono). Desligada por padrão. */
const LOCAL_INBOX = process.env.LOCAL_INBOX === 'true';
const LOCAL_INBOX_PORT = Number(process.env.LOCAL_INBOX_PORT || 3998);
const numberList = (value: string | undefined) => (value ?? '').split(/[,;\s]+/).filter(n => /\d/.test(n));
/** Números (DDI+DDD+número, só dígitos) que podem usar o bot. Vazio = qualquer pessoa. */
const ALLOWED_LIST = numberList(process.env.ALLOWED_NUMBERS);
const ALLOWED = new Set(ALLOWED_LIST.flatMap(phoneVariants));
/** Quem pode usar os comandos de dono (!atualizar, !erros), além do próprio número do bot. */
const ADMIN_LIST = numberList(process.env.ADMIN_NUMBERS);
const ADMIN = new Set(ADMIN_LIST.flatMap(phoneVariants));
/** Para quem a entrada local manda as figurinhas: LOCAL_INBOX_TO, ou o 1º do ADMIN_NUMBERS, ou o próprio número do bot. */
const LOCAL_INBOX_TO = numberList(process.env.LOCAL_INBOX_TO)[0] ?? ADMIN_LIST[0];
/** Atualização automática: ligada, a não ser que AUTO_UPDATE=false (ou "!atualizar off"). */
let autoUpdate = process.env.AUTO_UPDATE !== 'false';
/** Pausa de quem faz flood (pessoa ou grupo inteiro), em minutos. 0 = sem pausa (só o limite por minuto). */
const FLOOD_PAUSE_MINUTES = Math.max(0, Number(process.env.FLOOD_PAUSE_MINUTES ?? 10) || 0);
/** Nome mostrado ao tocar na figurinha (metadados EXIF). */
const STICKER_META = { packName: process.env.STICKER_PACK_NAME ?? 'Criada por Dexter', publisher: process.env.STICKER_PUBLISHER ?? '' };
/** DEBUG=true registra a chegada de cada mensagem e o tempo das etapas (sem conteúdo; de números, só os 4 últimos dígitos de quem foi recusado). */
const DEBUG = process.env.DEBUG === 'true';
// A criptografia do WhatsApp escreve dados de sessão (com chaves) direto no console: calado, a não ser em DEBUG (e mesmo assim sem os dados).
quietSignalLogs(DEBUG);
const CORES = availableParallelism();
/** Rodando no Termux (Android): celular esquenta e tem menos memória, então uma figurinha por vez por padrão. */
const TERMUX = process.platform === 'android' || !!process.env.TERMUX_VERSION;
/** Figurinhas feitas ao mesmo tempo. Padrão pelo computador: 1 (até 3 núcleos ou celular), 2 (4 a 7), 3 (8 ou mais). */
const MAX_PARALLEL = Math.max(1, Number(process.env.MAX_PARALLEL) || (TERMUX ? 1 : CORES >= 8 ? 3 : CORES >= 4 ? 2 : 1));
/**
 * Número do bot (DDI + DDD + número) para conectar por CÓDIGO em vez de QR: é o jeito de conectar quando o bot
 * roda no mesmo celular do WhatsApp (Termux), onde não dá para escanear a própria tela.
 */
const PAIRING_NUMBER = phoneVariants(process.env.PAIRING_NUMBER ?? '')[0] ?? '';
/** Pedidos na fila no total (fazendo + esperando). */
const MAX_PENDING = Math.max(1, Number(process.env.MAX_PENDING) || 20);
/** Ao voltar de uma queda, responde pedidos mandados até tantos minutos atrás. */
const MAX_AGE_MINUTES = Math.max(1, Number(process.env.MAX_MESSAGE_AGE_MINUTES) || 180);
/** Ritmo máximo de mensagens enviadas pelo bot (respostas, reações, figurinhas). */
const MAX_MESSAGES_PER_MINUTE = Math.max(10, Number(process.env.MAX_MESSAGES_PER_MINUTE) || 60);
// Anti-flood (quem cuida do bot não entra nesses limites).
const PER_PERSON_PENDING = 2;       // pedidos de uma pessoa na fila ao mesmo tempo
const PER_CHAT_PENDING = 6;         // pedidos de uma conversa (grupo) na fila ao mesmo tempo
const PERSON_PER_MINUTE = 6;        // comandos por pessoa por minuto
const GROUP_PER_MINUTE = 20;        // comandos por grupo por minuto
const JOB_TIMEOUT_MS = 3 * 60_000;  // tempo máximo de um pedido
/** Respondido com mais atraso que isso (o bot estava fora do ar) ganha um "desculpe a demora". */
const LATE_MS = 2 * 60_000;
const LATE_TEXT = 'Desculpe a demora: eu estava fora do ar quando você mandou.';

const logger = pino({ level: process.env.LOG_LEVEL || 'silent' });
let socket: WASocket;
let reconnectAttempt = 0;
/** Recusas seguidas por versão velha (405). */
let tooOldInARow = 0;
/** Código com que o WhatsApp recusa uma versão velha do WhatsApp Web ("client too old"). */
const CLIENT_TOO_OLD = 405;
let reconnectTimer: NodeJS.Timeout | undefined;
let updateTimer: NodeJS.Timeout | undefined;
let stopping = false;
/** Baixando uma versão nova: pedidos novos esperam o bot reabrir. */
let updating = false;

/**
 * Falha na janela: uma linha curta (com o motivo apagado ao lado). A pilha só aparece com DEBUG=true;
 * os detalhes completos ficam em dados/erros.jsonl e no "erros <ref>".
 */
function logError(text: string, error?: unknown, reason?: string): void {
  log.fail(text, reason);
  if (DEBUG && error instanceof Error && error.stack) log.detail(error.stack.split('\n').slice(1, 7).map(l => l.trim()).join('\n'));
}
const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
/** Nome do comando como a pessoa digita ("figurinha" → "!fig"). */
const commandName = (command: string) => command === 'figurinha' ? '!fig'
  : command === 'imgSom' ? '!img+som' : command === 'vidSom' ? '!vid+som' : `!${command}`;
/** Contagem desde que o bot abriu, para o "status". */
const stats = { stickers: 0, failures: 0, since: Date.now() };

const errorLog = new ErrorLog(DATA_DIR);
const pending = new PendingStore(DATA_DIR);
/** Som das figurinhas com som que o bot viu (para o !video achar o som quando alguém responde a uma delas). */
const soundMemory = new SoundMemory(DATA_DIR);
const pacer = new Pacer(MAX_MESSAGES_PER_MINUTE, 20);
const personLimiter = new RateLimiter(PERSON_PER_MINUTE, 60_000);
const groupLimiter = new RateLimiter(GROUP_PER_MINUTE, 60_000);
/** Avisos de limite: no máximo um a cada 2 minutos por pessoa/conversa, para o próprio aviso não virar flood. */
const noticeLimiter = new RateLimiter(1, 2 * 60_000);
/** Quem estoura o limite duas vezes em 10 minutos fica pausado (pessoa: "p:<id>"; grupo: "g:<jid>"). */
const floodGuard = new FloodGuard(FLOOD_PAUSE_MINUTES * 60_000);
/** Grupos e privado: onde o bot responde e as escolhas de cada grupo (dados/grupos.json). */
const groups = new GroupSettings(DATA_DIR, {
  newGroups: process.env.NEW_GROUPS, privateChats: process.env.PRIVATE_CHATS, ownerInSilenced: process.env.OWNER_IN_SILENCED_GROUPS,
});

const queue = new FairQueue({
  parallel: MAX_PARALLEL, perPerson: PER_PERSON_PENDING, perChat: PER_CHAT_PENDING, maxTotal: MAX_PENDING,
  timeoutMs: JOB_TIMEOUT_MS + 60_000,
  onError: (error, job) => {
    const entry = errorLog.record(error, 'fila', { pedido: job.id.slice(-8) });
    logError(`pedido interrompido  ${entry.code} · ref ${entry.ref}`, error, technicalText(error));
  },
});

// ---------------------------------------------------------------- utilidades

const handled = new Set<string>();
const messageId = (message: WAMessage) => `${message.key.remoteJid}|${message.key.id}`;
function firstTime(message: WAMessage): boolean {
  const id = messageId(message);
  if (handled.has(id)) return false;
  handled.add(id);
  if (handled.size > 5000) handled.delete(handled.values().next().value!);
  return true;
}

const isGroup = (jid: string | null | undefined) => !!jid?.endsWith('@g.us');
/** Quem mandou, para os limites por pessoa (a mesma pessoa em grupos diferentes conta junto). */
const personOf = (message: WAMessage) => message.key.fromMe ? 'eu' : (message.key.participant || message.key.remoteJid || '?');

/** Telefone de quem mandou a mensagem, resolvendo o formato @lid quando preciso. */
async function senderPhone(message: WAMessage): Promise<string | undefined> {
  const key = message.key;
  const candidates = isGroup(key.remoteJid) ? [key.participantAlt, key.participant] : [key.remoteJidAlt, key.remoteJid];
  for (const jid of candidates) if (jid?.endsWith('@s.whatsapp.net')) return jidDecode(jid)?.user;
  const lid = candidates.find(jid => jid?.endsWith('@lid'));
  if (lid) {
    const pn = await socket.signalRepository.lidMapping.getPNForLID(lid).catch(() => null);
    if (pn) return jidDecode(pn)?.user;
  }
  return undefined;
}

/** Quem cuida do bot: o próprio número do bot (mensagem "de mim") ou um número do ADMIN_NUMBERS. */
async function isAdmin(message: WAMessage): Promise<boolean> {
  if (message.key.fromMe) return true;
  if (!ADMIN.size) return false;
  const phone = await senderPhone(message);
  return !!phone && ADMIN.has(phone);
}

/** Tira emoji e símbolos que o cmd do Windows não mostra (viram quadradinhos). */
const plainName = (name: string | null | undefined) =>
  (name ?? '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{E0020}-\u{E007F}]/gu, '').replace(/\s+/g, ' ').trim();

/** "5511987654321" → "+55 11 98765-4321". Outros países: "+<dígitos>". */
function formatPhone(digits: string): string {
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    const local = digits.slice(4);
    return `+55 ${digits.slice(2, 4)} ${local.slice(0, -4)}-${local.slice(-4)}`;
  }
  return `+${digits}`;
}

/** Dados dos grupos (nome, participantes, adms), guardados por 5 min e renovados quando o grupo muda. */
const groupCache = new Map<string, { meta: GroupMetadata; at: number }>();
const GROUP_CACHE_MS = 5 * 60_000;

async function groupMetadata(jid: string): Promise<GroupMetadata | undefined> {
  const cached = groupCache.get(jid);
  if (cached && Date.now() - cached.at < GROUP_CACHE_MS) return cached.meta;
  const meta = await socket.groupMetadata(jid).catch(() => undefined);
  if (meta) groupCache.set(jid, { meta, at: Date.now() });
  return meta ?? cached?.meta;
}

/** Nome do grupo para a janela do bot (sem emoji, que o cmd antigo não mostra). */
async function groupName(jid: string): Promise<string> {
  return plainName((await groupMetadata(jid))?.subject) || 'grupo';
}

/** Quem mandou a mensagem é administrador do grupo? (O bot não precisa ser adm para saber.) */
async function isGroupAdmin(message: WAMessage): Promise<boolean> {
  const jid = message.key.remoteJid;
  return isGroupJid(jid) && isGroupAdminIn(jid, [message.key.participant, message.key.participantAlt]);
}

/** Algum destes ids (número ou @lid da mesma pessoa) é administrador do grupo `jid`? */
async function isGroupAdminIn(jid: string, ids: (string | null | undefined)[]): Promise<boolean> {
  const mine = ids.filter((id): id is string => !!id).map(id => jidNormalizedUser(id));
  if (!mine.length) return false;
  const meta = await groupMetadata(jid);
  return !!meta?.participants.some(p => !!p.admin && mine.some(id => id === p.id || id === p.lid || id === p.phoneNumber));
}

/**
 * Quem mandou, para a janela: "+55 11 98765-4321 (Maria)" ou, em grupo, "Amigos · +55 11 91234-5678 (Ana)".
 * Só aparece na janela do bot; o registro de erros (dados/erros.jsonl) não guarda números.
 */
async function who(message: WAMessage): Promise<string> {
  const jid = message.key.remoteJid;
  const name = plainName(message.pushName);
  let person: string;
  if (message.key.fromMe) person = 'número do bot';
  else {
    const phone = await senderPhone(message).catch(() => undefined);
    person = phone ? `${formatPhone(phone)}${name ? ` (${name})` : ''}` : name || 'contato';
  }
  return isGroup(jid) ? `${paint.cyan(await groupName(jid!))} · ${person}` : person;
}

async function allowed(message: WAMessage): Promise<boolean> {
  if (message.key.fromMe || !ALLOWED.size) return true;
  const phone = await senderPhone(message);
  const ok = !!phone && (ALLOWED.has(phone) || ADMIN.has(phone));
  if (!ok && DEBUG) log.debug(`recusado: remetente ${phone ? `…${phone.slice(-4)} (${phone.length} dígitos) não está em ALLOWED_NUMBERS` : 'sem número conhecido (só @lid, sem mapa para telefone)'}`);
  return ok;
}

/** Todo envio passa pelo Pacer: em rajadas, as mensagens saem no ritmo seguro, na ordem. */
async function send(...args: Parameters<WASocket['sendMessage']>) {
  await pacer.wait();
  return socket.sendMessage(...args);
}

async function reply(message: WAMessage, text: string): Promise<void> {
  await send(message.key.remoteJid!, { text }, { quoted: message }).catch(error => log.warn('não consegui responder', technicalText(error)));
}

async function react(message: WAMessage, emoji: string): Promise<void> {
  await send(message.key.remoteJid!, { react: { text: emoji, key: message.key } }).catch(() => {});
}

/** Aviso dispensável (limites): só sai se não foi dado há pouco para `key` e se o ritmo de envio permitir agora. */
async function notice(message: WAMessage, key: string, text: string): Promise<boolean> {
  if (!noticeLimiter.hit(key) || !pacer.tryTake()) return false;
  await socket.sendMessage(message.key.remoteJid!, { text }, { quoted: message }).catch(() => {});
  return true;
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Tenta de novo uma vez (rede instável, upload que caiu). Erros de conversão e de link não são repetidos. */
async function retryOnce<T>(work: () => Promise<T>, label: string): Promise<T> {
  try { return await work(); }
  catch (error) {
    if (error instanceof ConversionError || error instanceof LinkError) throw error;
    if (DEBUG) log.debug(`${label} falhou, tentando de novo: ${technicalText(error)}`);
    await wait(1500);
    return work();
  }
}

async function download(source: WAMessage): Promise<Buffer> {
  try {
    const buffer = await retryOnce(() => downloadMediaMessage(source, 'buffer',
      { options: { signal: AbortSignal.timeout(60_000) } }, { logger, reuploadRequest: socket.updateMediaMessage }), 'Download');
    if (buffer.length > MAX_INPUT_BYTES) throw new ConversionError('O arquivo passa de 16 MB.', 'TAMANHO');
    return buffer;
  } catch (error) {
    if (error instanceof ConversionError) throw error;
    throw new DownloadError(error instanceof Error ? error.message : String(error), { cause: error });
  }
}

type ReportOptions = {
  context?: ErrorContext;
  /** Código no lugar do reconhecido automaticamente (ex.: SOM-RECUSADO). */
  code?: string;
  /** Quem usou (para a linha da janela: "+55 ... usou !som"). */
  actor?: string;
  /** Só registra, sem linha na janela (quando o resultado já aparece em outra linha). */
  silent?: boolean;
};

/** Registra o erro (janela + dados/erros.jsonl) e devolve o texto curto para o usuário. */
function reportError(error: unknown, where: string, options: ReportOptions = {}) {
  const classified = classifyError(error);
  const code = options.code ?? classified.code;
  const entry = errorLog.record(error, where, options.context, { code });
  if (!options.silent) {
    // Erro "do usuário" (arquivo grande, link privado...) sem pilha; o resto com a pilha (só com DEBUG).
    const userError = error instanceof ConversionError || error instanceof LinkError;
    logError(options.actor ? `${options.actor} usou ${where}` : where, userError ? undefined : error,
      `${code} · ref ${entry.ref} · ${userError ? error.message : technicalText(error)}`);
  }
  return { code, ref: entry.ref, user: classified.user, footer: errorFooter(code, entry.ref) };
}

// ---------------------------------------------------------------- pedidos

async function sendPlainSticker(message: WAMessage, result: StickerResult): Promise<void> {
  try {
    await retryOnce(() => send(message.key.remoteJid!,
      { sticker: result.sticker, isAnimated: result.animated, width: 512, height: 512 }, { quoted: message }), 'Envio da figurinha');
  } catch (error) {
    throw new SendError(technicalText(error), { cause: error });
  }
}

type UploadedAudio = ReturnType<typeof uploadStickerAudio>;

/** Tenta a figurinha com som; devolve um aviso se precisou cair para a versão sem som. */
async function trySoundSticker(message: WAMessage, media: { gif: boolean }, result: StickerResult,
  uploadedAudio: UploadedAudio | undefined, context: ErrorContext, audioSource = 'vídeo', command = '!som'):
  Promise<{ sent: boolean; notice?: string; issue?: string }> {
  if (!result.hasAudio) return { sent: false, notice: media.gif ? 'GIF não tem som, então mandei sem som.' : `Esse ${audioSource} não tem áudio, então mandei sem som.` };
  if (result.audioSilent) return { sent: false, notice: `O áudio desse ${audioSource} está mudo, então mandei sem som.` };
  if (!result.audio) {
    const { footer, code, ref } = reportError(result.audioError ?? new Error('áudio vazio'), `${command} (extrair áudio)`, { context, code: 'AUDIO', silent: true });
    return { sent: false, notice: `Não consegui extrair o áudio desse ${audioSource}, então mandei sem som. ${footer}`, issue: `${code} · ref ${ref}` };
  }
  let attempt = 0;
  try {
    const sent = await retryOnce(async () => {
      await pacer.wait();
      // Na 1ª tentativa usa o áudio que já subiu durante a conversão; na 2ª sobe de novo.
      return sendSoundSticker(socket, message.key.remoteJid!, {
        sticker: result.sticker, audio: result.audio!, durationMs: result.durationMs, quoted: message,
        uploadedAudio: attempt++ === 0 ? uploadedAudio : undefined,
      });
    }, 'Envio com som');
    soundMemory.remember(sent.id, sent.audio);
    return { sent: true };
  } catch (error) {
    const { footer, code, ref } = reportError(new SendError(technicalText(error), { cause: error }), `${command} (envio com som)`,
      { context, code: 'SOM-RECUSADO', silent: true });
    return { sent: false, notice: `O WhatsApp recusou a versão com som, então mandei sem som. ${footer}`, issue: `${code} · ref ${ref}` };
  }
}

async function linkDownload(link: FoundLink, maxBytes: number, clip: LinkClip) {
  return downloadFromLink(link, { maxBytes, clip, log: DEBUG ? m => log.debug(`link: ${m}`) : undefined });
}

/** Aviso sobre o trecho usado ("Usei de 0:42 a 0:52."), quando não foi o vídeo inteiro desde o começo. */
function clipNotice(result: StickerResult, startOffset: number, explicit: boolean): string | undefined {
  const start = startOffset + (result.startSeconds ?? 0);
  const end = start + (result.clipSeconds ?? result.durationMs / 1000);
  if (explicit || start > 0) return `Usei o trecho de ${formatTime(start)} a ${formatTime(end)}.`;
  if (result.trimmed) return `Usei só os primeiros ${Math.round(end - start)} segundos. Para outro trecho, mande por exemplo *!som 0:42*` +
    (end - start < MAX_SOUND_SECONDS - 0.5 ? `; para mais tempo (até ${MAX_SOUND_SECONDS} s com som), *!som 0:42-1:05*.` : '.');
  return undefined;
}

/** Envia vídeo/foto citando o pedido (tenta de novo uma vez; falha vira SendError). */
async function sendMedia(message: WAMessage, content: Parameters<WASocket['sendMessage']>[1]): Promise<void> {
  try {
    await retryOnce(() => send(message.key.remoteJid!, content, { quoted: message }), 'Envio');
  } catch (error) {
    throw new SendError(technicalText(error), { cause: error });
  }
}

/**
 * Som da figurinha citada, se for figurinha com som. Na resposta o WhatsApp copia só a imagem, então o som
 * vem da memória (figurinhas que o bot viu ou fez). Se o download falhar, devolve undefined e explica em `notices`.
 */
async function stickerSound(source: StickerSource, name: string, context: ErrorContext, notices: string[], whatHappens: string): Promise<Buffer | undefined> {
  const audioMessage = source.audio ?? soundMemory.get(source.message.key.id);
  if (!audioMessage) return undefined;
  return downloadMediaMessage({ key: source.message.key, message: { audioMessage } }, 'buffer',
    { options: { signal: AbortSignal.timeout(60_000) } }, { logger, reuploadRequest: socket.updateMediaMessage })
    .catch((error: unknown) => {
      const { footer } = reportError(new DownloadError(technicalText(error), { cause: error }), `${name} (som)`,
        { context, code: 'WA-DOWNLOAD', silent: true });
      notices.push(`Não consegui baixar o som dessa figurinha, então ${whatHappens}. ${footer}`);
      return undefined;
    });
}

/** !roubar: devolve a mesma figurinha (com o som, se tiver) com outro nome de pacote e autor. */
async function handleSteal(job: PendingJob): Promise<void> {
  const { text, message } = job;
  const source = findSticker(message)!;
  const names = parseStealArgs(text)!;
  const actor = await who(message);
  const name = commandName('roubar');
  const started = performance.now();
  const late = Date.now() - job.sentAt > LATE_MS;
  const context: ErrorContext = {
    comando: name,
    origem: source.audio ? 'figurinha com som' : source.animated ? 'figurinha animada' : 'figurinha',
    conversa: isGroup(message.key.remoteJid) ? 'grupo' : 'privado',
  };
  void react(message, '⏳');

  const work = async () => {
    const webp = await download(source.message);
    let info: ReturnType<typeof inspectWebp>;
    try { info = inspectWebp(webp); }
    catch { throw new ConversionError('Essa figurinha veio num formato que não consigo abrir.', 'ARQUIVO-ILEGIVEL'); }
    // Mantém os emojis que a figurinha já tinha (o WhatsApp usa nas sugestões).
    let emojis: string[] | undefined;
    try { const old = readStickerMetadata(webp)?.emojis; if (Array.isArray(old)) emojis = old.filter((e): e is string => typeof e === 'string'); }
    catch { /* sem metadados antigos */ }
    const sticker = addStickerMetadata(webp, { packName: names.pack, publisher: names.author ?? '', emojis });
    const notices: string[] = late ? [LATE_TEXT] : [];
    const audio = await stickerSound(source, name, context, notices, 'ela saiu sem som');
    const result: StickerResult = { sticker, animated: info.animated, durationMs: info.durationMs, trimmed: false, hasAudio: !!audio, audio };
    let withSound = false;
    if (audio) {
      const sound = await trySoundSticker(message, { gif: false }, result, undefined, context);
      withSound = sound.sent;
      if (sound.notice) notices.push(sound.notice);
    }
    if (!withSound) await sendPlainSticker(message, result);
    void react(message, withSound ? '🔊' : '✅');
    if (notices.length) await reply(message, notices.join('\n'));
    stats.stickers++;
    log.ok(`${actor} usou ${name}`, [`"${names.pack}"${names.author ? ` · ${names.author}` : ''}`, withSound ? 'com som' : '',
      seconds(performance.now() - started), late ? 'respondido com atraso' : ''].filter(Boolean).join(' · '));
  };

  try {
    await withTimeout(work(), JOB_TIMEOUT_MS);
  } catch (error) {
    stats.failures++;
    const { user, footer } = reportError(error, name, { actor, context });
    void react(message, '❌');
    const reason = error instanceof ConversionError ? error.message : user;
    await reply(message, `${late ? `${LATE_TEXT}\n` : ''}${reason}\n${footer}`);
  }
}

/** !video e !foto: a figurinha citada vira vídeo (com o som, se for figurinha com som) ou foto. */
async function handleExport(job: PendingJob, command: 'video' | 'foto'): Promise<void> {
  const { text, message } = job;
  const source = findSticker(message)!;
  const actor = await who(message);
  const name = commandName(command);
  const jid = message.key.remoteJid!;
  const started = performance.now();
  const late = Date.now() - job.sentAt > LATE_MS;
  const background = parseBackground(text);
  const context: ErrorContext = {
    comando: name,
    origem: source.audio ? 'figurinha com som' : source.animated ? 'figurinha animada' : 'figurinha',
    conversa: isGroup(jid) ? 'grupo' : 'privado',
    tentativa: job.attempts > 1 ? job.attempts : undefined,
  };
  void react(message, '⏳');

  const work = async () => {
    const webp = await download(source.message);
    const notices: string[] = late ? [LATE_TEXT] : [];
    if (command === 'foto') {
      const photo = await stickerToImage(webp, { background });
      await sendMedia(message, { image: photo.image, jpegThumbnail: photo.thumbnail.toString('base64'), width: photo.width, height: photo.height });
      void react(message, '✅');
      if (notices.length) await reply(message, notices.join('\n'));
      stats.stickers++;
      log.ok(`${actor} usou ${name}`, [`foto · ${seconds(performance.now() - started)}`, late ? 'respondido com atraso' : ''].filter(Boolean).join(' · '));
      return;
    }
    // Figurinha com som: baixa também o áudio. Se falhar, o vídeo sai sem som (e a pessoa fica sabendo).
    const audio = await stickerSound(source, name, context, notices, 'o vídeo saiu sem som');
    const video = await stickerToVideo(webp, { audio, background });
    await sendMedia(message, {
      video: video.video, gifPlayback: video.gif, jpegThumbnail: video.thumbnail.toString('base64'),
      seconds: Math.max(1, Math.round(video.seconds)), width: video.width, height: video.height,
    } as Parameters<WASocket['sendMessage']>[1]);
    void react(message, video.hasAudio ? '🔊' : '✅');
    if (notices.length) await reply(message, notices.join('\n'));
    stats.stickers++;
    log.ok(`${actor} usou ${name}`, [
      video.hasAudio ? 'vídeo com som' : video.gif ? 'GIF' : 'vídeo', `${Math.round(video.seconds)} s de duração`,
      seconds(performance.now() - started), late ? 'respondido com atraso' : '',
    ].filter(Boolean).join(' · '));
  };

  try {
    await withTimeout(work(), JOB_TIMEOUT_MS);
  } catch (error) {
    stats.failures++;
    const { user, footer } = reportError(error, name,
      { actor, context: { ...context, segundos: Math.round((performance.now() - started) / 1000) } });
    void react(message, '❌');
    // Aqui não é "criar figurinha": a mensagem de conversão vai direto.
    const text = error instanceof ConversionError ? error.message : user;
    await reply(message, `${late ? `${LATE_TEXT}\n` : ''}${text}\n${footer}`);
  }
}

/** O pedido tem o que precisa? Devolve o texto de orientação se não tiver (sem mídia, grande demais, tempo errado). */
function requestProblem(command: MediaCommand, text: string, message: WAMessage): string | undefined {
  if (command === 'imgSom' || command === 'vidSom') {
    const media = findMedia(message);
    const expected = command === 'imgSom' ? 'image' : 'video';
    const commandText = commandName(command);
    if (!media) return command === 'imgSom'
      ? `Responda a uma foto com *${commandText} <link>* para usar a foto com o áudio do link.`
      : `Responda a um vídeo com *${commandText} <link>* para usar o vídeo com o áudio do link.`;
    if (media.kind !== expected) return command === 'imgSom'
      ? 'Esse comando é para responder a uma foto. Para um vídeo, use *!vid+som <link>*.'
      : 'Esse comando é para responder a um vídeo. Para uma foto, use *!img+som <link>*.';
    if (media.fileLength > MAX_INPUT_BYTES) return 'Esse arquivo passa de 16 MB. Corte o vídeo ou mande um menor.';
    if (!findLink(text)) return `Inclua o link do YouTube, TikTok, Instagram ou X na mesma mensagem: *${commandText} <link>*.`;
    const clip = parseClip(text, commandText);
    if (clip && 'error' in clip) return clip.error;
    return undefined;
  }
  if (command === 'roubar') {
    // Usou errado (sem responder a uma figurinha ou sem o nome): explica como se faz.
    const source = findSticker(message);
    if (!source || !parseStealArgs(text)) return STEAL_HELP;
    if (source.lottie) return 'Essa é uma figurinha animada oficial do WhatsApp, num formato que não dá para renomear.';
    return undefined;
  }
  if (command === 'video' || command === 'foto') {
    const source = findSticker(message);
    if (!source) return `Responda a uma figurinha com *!${command}* para ela virar ${command === 'video' ? 'vídeo' : 'foto'}.`;
    if (source.lottie) return 'Essa é uma figurinha animada oficial do WhatsApp, num formato que não dá para converter.';
    return undefined;
  }
  const media = findMedia(message);
  if (!media && !findMessageLink(message)) {
    return command === 'som'
      ? 'Mande um vídeo com a legenda *!som*, responda a um vídeo com *!som*, ou mande *!som <link>* do TikTok, Instagram, YouTube ou X.'
      : 'Mande uma foto, vídeo ou GIF com a legenda *!fig*, responda a um deles com *!fig*, ou mande *!fig <link>*.';
  }
  if (media && media.fileLength > MAX_INPUT_BYTES) return 'Esse arquivo passa de 16 MB. Corte o vídeo ou mande um menor.';
  const clip = parseClip(text, commandName(command));
  if (clip && 'error' in clip) return clip.error;
  return undefined;
}

type LinkedAudioOptions = {
  job: PendingJob;
  media: NonNullable<ReturnType<typeof findMedia>>;
  link: FoundLink;
  clip: { start: number; seconds?: number } | undefined;
  clipSeconds: number;
  actor: string;
  name: string;
  context: ErrorContext;
  started: number;
  late: boolean;
  isExpired: () => boolean;
};

/** Cria uma figurinha usando a mídia respondida como visual e um link como áudio. */
async function handleLinkedAudio({
  job, media, link, clip, clipSeconds, actor, name, context, started, late, isExpired,
}: LinkedAudioOptions): Promise<void> {
  const { message } = job;
  const meta = stickerMetaFor(message.key.remoteJid);
  const fit = parseFit(job.text);
  const steps: string[] = [];
  const notices: string[] = late ? [LATE_TEXT] : [];
  const sourceInput = await download(media.message);
  steps.push(`baixar mídia ${Math.round(performance.now() - started)}ms`);
  const linkStarted = performance.now();
  let linkedVideo: Awaited<ReturnType<typeof linkDownload>> | undefined;
  let audioError: unknown;
  try {
    linkedVideo = await linkDownload(link, MAX_INPUT_BYTES, { start: clip?.start ?? 0, seconds: clipSeconds });
  } catch (error) {
    if (!(error instanceof LinkError)
      && (!(error instanceof ConversionError) || error.code !== 'TAMANHO')) throw error;
    audioError = error;
  }
  steps.push(`link ${PLATFORM_NAME[link.platform]} ${Math.round(performance.now() - linkStarted)}ms`);
  if (isExpired()) return;

  let linkedSound: Awaited<ReturnType<typeof normalizeStickerAudio>> | undefined;
  if (linkedVideo) {
    try {
      linkedSound = await normalizeStickerAudio(linkedVideo.buffer, {
        startSeconds: linkedVideo.startApplied ? 0 : clip?.start ?? 0,
        maxSeconds: clipSeconds,
      });
    } catch (error) {
      if (!(error instanceof ToolError)
        && (!(error instanceof ConversionError) || error.code === 'TRECHO' || error.code === 'TAMANHO')) throw error;
      audioError = error;
    }
  }
  if (isExpired()) return;
  if (audioError) {
    const { footer, code, ref } = reportError(audioError, `${name} (áudio do link)`, { context, silent: true });
    const reason = audioError instanceof LinkError
      ? 'Não consegui baixar o áudio do link'
      : audioError instanceof ConversionError && audioError.code === 'AUDIO'
        ? 'O link não forneceu um áudio utilizável'
        : 'Não consegui preparar o áudio do link';
    notices.push(`${reason}; mandei a mídia como figurinha sem som. ${footer}`);
    log.info(`${actor} usou ${name}`, `${code} · ref ${ref}`);
  } else if (linkedSound?.silent) {
    notices.push('O áudio do link está mudo; mandei a mídia como figurinha sem som.');
  } else if (linkedSound) {
    const usedSeconds = linkedSound.durationMs / 1000;
    if (usedSeconds >= MAX_SOUND_SECONDS - 0.05) {
      const start = clip?.start ?? 0;
      notices.push(`Usei ${usedSeconds.toFixed(1).replace('.', ',')} s do áudio do link${start ? ` a partir de ${formatTime(start)}` : ' desde o começo'} (limite de ${MAX_SOUND_SECONDS} s).`);
    }
  }

  let plainResult: StickerResult | undefined;
  let result: StickerResult;
  if (media.kind === 'image') {
    plainResult = await createStaticSticker(sourceInput, fit, meta);
    result = plainResult;
    if (linkedSound && !linkedSound.silent) {
      const animated = addStickerMetadata(await stillToAnimated(plainResult.sticker, linkedSound.durationMs), meta);
      const durationMs = inspectWebp(animated).durationMs;
      result = {
        ...plainResult, sticker: animated, animated: true, durationMs, hasAudio: true,
        audio: linkedSound.audio, audioSilent: false,
        soundOnly: animated.length > MAX_ANIMATED_BYTES || durationMs > MAX_SECONDS * 1000,
      };
    }
  } else {
    result = await createAnimatedSticker(sourceInput, {
      fit, meta, soundLength: !!linkedSound && !linkedSound.silent,
      loopVideo: !!linkedSound && !linkedSound.silent,
      maxSeconds: linkedSound && !linkedSound.silent ? linkedSound.durationMs / 1000 : MAX_SECONDS,
      onStep: DEBUG ? (step, ms) => steps.push(`${step} ${Math.round(ms)}ms`) : undefined,
    });
    if ((!linkedSound || linkedSound.silent) && result.trimmed)
      notices.push(`Sem som, a figurinha de vídeo fica limitada a ${MAX_SECONDS} segundos.`);
    if (linkedSound && !linkedSound.silent) {
      result = { ...result, hasAudio: true, audio: linkedSound.audio, audioSilent: false };
    }
  }
  if (isExpired()) return;

  const t1 = performance.now();
  let withSound = false;
  let soundIssue: string | undefined;
  if (linkedSound && !linkedSound.silent) {
    const uploadedAudio = uploadStickerAudio(socket, linkedSound.audio);
    uploadedAudio.catch(() => {});
    const sound = await trySoundSticker(message, { gif: false }, result, uploadedAudio, context, 'link', name);
    withSound = sound.sent;
    soundIssue = sound.issue;
    if (sound.notice) notices.push(sound.notice);
  }
  if (!withSound) {
    if (media.kind === 'video' && result.soundOnly) {
      result = await createAnimatedSticker(sourceInput, {
        fit, meta, maxSeconds: MAX_SECONDS,
        onStep: DEBUG ? (step, ms) => steps.push(`${step} ${Math.round(ms)}ms`) : undefined,
      });
      if (linkedSound && !linkedSound.silent)
        notices.push(`Sem som, o vídeo fica limitado a ${MAX_SECONDS} segundos.`);
    } else if (plainResult) {
      result = plainResult;
    }
    await sendPlainSticker(message, result);
  }
  if (isExpired()) return;
  // No !vid+som o trecho é do áudio do link (o vídeo repete), então a dica sugere o trecho do áudio, com o link.
  const choppy = choppyNotice(result, clip?.start ?? 0, name, '<link>');
  if (choppy) notices.push(choppy);
  steps.push(`enviar ${Math.round(performance.now() - t1)}ms`);
  void react(message, withSound ? '🔊' : '✅');
  if (notices.length) await reply(message, notices.join('\n'));
  stats.stickers++;
  log.ok(`${actor} usou ${name}`, [
    withSound ? 'com som do link' : `sem som${soundIssue ? ` (${soundIssue})` : ''}`,
    seconds(performance.now() - started),
    `link ${PLATFORM_NAME[link.platform]}`,
    late ? 'respondido com atraso' : '',
  ].filter(Boolean).join(' · '));
  if (DEBUG && steps.length) log.detail(steps.join(' › '));
}

/** Faz uma figurinha (!som ou !fig). Erros viram uma resposta curta com código e referência. */
async function handle(job: PendingJob): Promise<void> {
  const { command, text, message } = job;
  if (command !== 'som' && command !== 'figurinha' && command !== 'video' && command !== 'foto'
    && command !== 'imgSom' && command !== 'vidSom' && command !== 'roubar') return;
  const problem = requestProblem(command, text, message);
  if (problem) { if (!job.auto) await reply(message, problem); return; }
  if (command === 'video' || command === 'foto') { await handleExport(job, command); return; }
  if (command === 'roubar') { await handleSteal(job); return; }
  const linkedAudio = command === 'imgSom' || command === 'vidSom';
  const media = findMedia(message);
  const link = linkedAudio ? findLink(text) : media ? undefined : findMessageLink(message);
  const actor = await who(message);
  const name = job.auto ? 'auto-figurinha' : commandName(command);
  const meta = stickerMetaFor(message.key.remoteJid);

  // Trecho: "!som 0:42" / "!som 0:42-0:47"; sem isso, o tempo do link do YouTube (?t=42), se houver.
  const parsedClip = parseClip(text, commandName(command)) as Exclude<ReturnType<typeof parseClip>, { error: string }>;
  const linkStart = link?.platform === 'youtube' ? youtubeStart(link.url) : undefined;
  const clip = parsedClip ?? (linkStart ? { start: linkStart } : undefined);
  // Vídeo enviado com !som: inteiro, até 30 s. Link sem fim de trecho: 10 s. !fig: até 10 s. (Veja clipLength.)
  const clipSeconds = linkedAudio
    ? linkedAudioClipLength(command === 'vidSom' ? 'vidSom' : 'imgSom', clip?.seconds)
    : clipLength(command === 'som' ? 'som' : 'figurinha', !!media, clip?.seconds);

  const started = performance.now();
  const delayMs = Date.now() - job.sentAt;
  const late = delayMs > LATE_MS;
  const steps: string[] = [];
  const context: ErrorContext = {
    comando: commandName(command),
    origem: linkedAudio ? `mídia + link ${link!.platform}`
      : media ? (media.gif ? 'gif' : media.kind === 'image' ? 'foto' : 'vídeo') : `link ${link!.platform}`,
    tamanhoKB: media ? Math.round(media.fileLength / 1024) || undefined : undefined,
    conversa: isGroup(message.key.remoteJid) ? 'grupo' : 'privado',
    trecho: clip ? `${clip.start}s${clip.seconds ? `+${clip.seconds}s` : ''}` : undefined,
    tentativa: job.attempts > 1 ? job.attempts : undefined,
    atrasoMin: late ? Math.round(delayMs / 60_000) : undefined,
  };
  // Depois do tempo máximo o pedido já foi respondido com erro: nada mais é enviado para ele.
  let expired = false;
  void react(message, '⏳');

  const work = async () => {
    const fit = parseFit(text);
    const notices: string[] = late ? [LATE_TEXT] : [];
    if (linkedAudio) {
      await handleLinkedAudio({
        job, media: media!, link: link!, clip, clipSeconds, actor, name, context, started, late,
        isExpired: () => expired,
      });
      return;
    }

    let input: Buffer;
    // Quanto do início já foi pulado na origem (o link baixou só o trecho).
    let startOffset = 0;
    const t0 = performance.now();
    if (media) input = await download(media.message);
    else {
      const video = await linkDownload(link!, MAX_INPUT_BYTES, { start: clip?.start ?? 0, seconds: clipSeconds });
      input = video.buffer;
      if (video.startApplied) startOffset = clip?.start ?? 0;
    }
    steps.push(`${media ? 'baixar' : `link ${PLATFORM_NAME[link!.platform]}`} ${Math.round(performance.now() - t0)}ms`);

    if (media?.kind === 'image') {
      const result = await createStaticSticker(input, fit, meta);
      if (expired) return;
      await sendPlainSticker(message, result);
      if (command === 'som') notices.push('Foto não tem som 🙂 Mandei uma figurinha comum.');
      void react(message, '✅');
      if (notices.length) await reply(message, notices.join('\n'));
      stats.stickers++;
      log.ok(`${actor} usou ${name}`, [`foto · ${seconds(performance.now() - started)}`, late ? 'respondido com atraso' : ''].filter(Boolean).join(' · '));
      return;
    }

    // O áudio fica pronto bem antes da imagem: já começa a subir enquanto o vídeo é convertido.
    let uploadedAudio: UploadedAudio | undefined;
    let result = await createAnimatedSticker(input, {
      fit, meta, withAudio: command === 'som',
      startSeconds: (clip?.start ?? 0) - startOffset, maxSeconds: clipSeconds,
      onStep: DEBUG ? (step, ms) => steps.push(`${step} ${Math.round(ms)}ms`) : undefined,
      onAudio: command === 'som' ? audio => { uploadedAudio = uploadStickerAudio(socket, audio); uploadedAudio.catch(() => {}); } : undefined,
    });
    if (expired) return;
    const clipText = clipNotice(result, startOffset, !!parsedClip);
    if (clipText) notices.push(clipText);

    const t1 = performance.now();
    let withSound = false;
    let soundIssue: string | undefined;
    if (command === 'som') {
      const sound = await trySoundSticker(message, { gif: media?.gif ?? false }, result, uploadedAudio, context);
      withSound = sound.sent;
      soundIssue = sound.issue;
      if (sound.notice) notices.push(sound.notice);
    }
    if (!withSound && result.soundOnly) {
      // Foi feita nos limites da figurinha com som (até 30 s, 1 MB) e o som não pôde ir: a figurinha comum só
      // aceita 10 s e 500 KB, então converte de novo nesses limites.
      result = await createAnimatedSticker(input, {
        fit, meta, startSeconds: (clip?.start ?? 0) - startOffset, maxSeconds: Math.min(clipSeconds, MAX_SECONDS),
      });
      if (expired) return;
      if (clipSeconds > MAX_SECONDS) notices.push(`Sem som a figurinha vai só até ${MAX_SECONDS} segundos.`);
    }
    if (!withSound) await sendPlainSticker(message, result);
    const choppy = choppyNotice(result, startOffset);
    if (choppy) notices.push(choppy);
    steps.push(`enviar ${Math.round(performance.now() - t1)}ms`);
    void react(message, withSound ? '🔊' : '✅');
    if (notices.length) await reply(message, notices.join('\n'));
    stats.stickers++;
    log.ok(`${actor} usou ${name}`, [
      withSound ? 'com som' : `sem som${soundIssue ? ` (${soundIssue})` : ''}`,
      seconds(performance.now() - started),
      link ? `link ${PLATFORM_NAME[link.platform]}` : '',
      late ? 'respondido com atraso' : '',
    ].filter(Boolean).join(' · '));
    if (DEBUG && steps.length) log.detail(steps.join(' › '));
  };

  try {
    await withTimeout(work(), JOB_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof TimeoutError) expired = true;
    stats.failures++;
    const { user, footer } = reportError(error, name,
      { actor, context: { ...context, segundos: Math.round((performance.now() - started) / 1000) } });
    void react(message, '❌');
    // Auto-figurinha: ninguém pediu, então não manda texto de erro no grupo (fica no registro, !erros).
    if (!job.auto) await reply(message, `${late ? `${LATE_TEXT}\n` : ''}${user}\n${footer}`);
  }
}

/** Põe um pedido na fila (e no disco, para sobreviver a quedas). */
function enqueue(job: PendingJob, actor?: string): AddResult {
  const message = job.message;
  const result = queue.add({ id: job.id, chat: message.key.remoteJid!, person: personOf(message) }, async () => {
    job.attempts++;
    pending.save(job);
    try { await handle(job); } finally { pending.remove(job.id); }
  });
  if (result.status === 'refused') {
    if (!job.auto) void refusalNotice(message, result.reason);
    if (actor && result.reason !== 'repetido') log.warn(`${actor} usou ${commandName(job.command)}`, {
      pessoa: 'já tinha pedidos na fila', conversa: 'muitos pedidos desta conversa na fila', cheia: 'fila cheia',
    }[result.reason]);
    return result;
  }
  pending.save(job);
  if (result.status === 'waiting') void react(message, '🕒');
  return result;
}

async function refusalNotice(message: WAMessage, reason: RefusalReason): Promise<void> {
  const person = personOf(message), chat = message.key.remoteJid!;
  if (reason === 'pessoa') await notice(message, `fila-pessoa|${person}`, 'Você já tem pedidos na fila. Espere eles saírem e mande de novo.');
  else if (reason === 'conversa') await notice(message, `fila-conversa|${chat}`, 'Já tem muitos pedidos desta conversa na fila. Esperem sair alguns e mandem de novo.');
  else if (reason === 'cheia') await notice(message, `fila-cheia|${person}`, 'Estou com muitos pedidos agora. Tente de novo em um minuto.');
}

/** Pedidos que ficaram de antes de uma queda ou atualização (lidos ao abrir, retomados ao conectar). */
let savedJobs: PendingJob[] = [];

function resumePending(): void {
  const jobs = savedJobs;
  savedJobs = [];
  let resumed = 0;
  for (const job of jobs) {
    if (Date.now() - job.sentAt > MAX_AGE_MINUTES * 60_000) { pending.remove(job.id); continue; }
    if (job.attempts >= 2) {
      // Começou duas vezes e o bot caiu nas duas: desiste, para não ficar num ciclo de quedas.
      pending.remove(job.id);
      const { footer } = reportError(new Error('O pedido começou duas vezes e o bot caiu nas duas.'), commandName(job.command),
        { context: { comando: commandName(job.command) }, code: 'TRAVOU' });
      void reply(job.message, `Não consegui fazer esse pedido: ele travou o bot, então desisti dele. Tente com outro arquivo. ${footer}`);
      continue;
    }
    if (enqueue(job).status === 'refused') pending.remove(job.id);
    else resumed++;
  }
  if (resumed) log.info(`retomando ${resumed} pedido(s) que ficaram pela metade`);
}

// ---------------------------------------------------------------- atualização automática

type UpdateOutcome = Exclude<UpdateCheck, { status: 'available' }>
  | { status: 'updated'; from: string; to: string; dependencies: boolean };

/** Confere o GitHub e, se houver versão nova, espera os pedidos em andamento e instala. */
async function runUpdate(): Promise<UpdateOutcome> {
  let check: UpdateCheck;
  try { check = await checkForUpdate(); }
  catch (error) { return { status: 'skipped', reason: `não consegui conferir agora (${error instanceof Error ? error.message : String(error)})` }; }
  if (check.status !== 'available') return check;
  const { plan } = check;
  updating = true;
  log.update(`versão nova ${plan.current} → ${plan.latest}`, 'terminando os pedidos em andamento...');
  await Promise.race([queue.idle(), wait(4 * 60_000)]);
  try {
    const { dependencies } = await plan.apply();
    log.update(`atualizado para ${plan.latest}`, plan.changes ? `${plan.changes} mudança(s)` : undefined);
    return { status: 'updated', from: plan.current, to: plan.latest, dependencies };
  } catch (error) {
    updating = false;
    logError('a atualização falhou', error, technicalText(error));
    return { status: 'skipped', reason: 'a atualização falhou no meio (o motivo está no terminal do bot)' };
  }
}

/** Fecha a conexão e reabre o bot com a versão nova. */
async function restartAfterUpdate(dependencies: boolean): Promise<void> {
  stopping = true;
  clearTimeout(reconnectTimer);
  clearTimeout(updateTimer);
  // Solta o teclado para a versão nova (no caminho sem inicializador, ela roda como filha deste processo).
  detachPrompt();
  process.stdin.pause();
  await wait(1500); // deixa as últimas respostas saírem
  socket?.end(undefined);
  soundMemory.flush();
  log.update('reabrindo na versão nova...');
  if (process.env.BOT_LAUNCHER === '1') process.exit(dependencies ? EXIT_RESTART_INSTALL : EXIT_RESTART);
  // Aberto por um "npm start" de antes do inicializador: abre o inicializador aqui mesmo, no mesmo terminal.
  const child = spawn(process.execPath, [join(ROOT, 'scripts', 'iniciar-bot.mjs'), ...(dependencies ? ['--instalar'] : [])],
    { cwd: ROOT, stdio: 'inherit' });
  child.on('exit', code => process.exit(code ?? 0));
}

/** Dá para digitar comandos na janela do bot (só quando ela é um terminal de verdade). */
const TERMINAL = !!process.stdin.isTTY && !!process.stdout.isTTY;
let terminalInput: Interface | undefined;
/** Última versão nova já avisada no terminal (com a automática desligada), para não repetir o aviso. */
let announcedVersion = '';

/** A automática já conferiu ao abrir (antes de conectar): a próxima conferência fica para daqui a 6 horas. */
let checkedAtStartup = false;

/**
 * Com a automática ligada, confere ao abrir, antes de conectar ao WhatsApp: se houver versão nova, instala e reabre,
 * e o bot já começa nela. Se o GitHub não responder logo, segue com a versão atual.
 */
async function updateAtStartup(): Promise<void> {
  if (!autoUpdate) return;
  checkedAtStartup = true;
  const update = runUpdate();
  const outcome = await Promise.race([update, wait(30_000).then(() => undefined)]);
  if (!outcome) {
    // Segue conectando; se a resposta chegar depois e houver versão nova, instala e reabre do mesmo jeito.
    log.warn('o GitHub não respondeu a tempo', 'sigo na versão atual e confiro de novo depois');
    void update.then(late => late.status === 'updated' ? restartAfterUpdate(late.dependencies) : undefined);
    return;
  }
  if (outcome.status === 'updated') { await restartAfterUpdate(outcome.dependencies); return new Promise(() => {}); }
  if (outcome.status === 'skipped') log.warn('atualização automática pulada', outcome.reason);
}

/**
 * Conferência a cada 6 horas (a primeira 1 minuto depois de conectar, se não conferiu ao abrir). Com a automática
 * ligada, instala; desligada, só avisa no terminal que saiu versão nova.
 */
function scheduleUpdates(): void {
  if (updateTimer) return;
  const tick = async () => {
    if (updating || stopping) return;
    if (!autoUpdate) {
      const check = await checkForUpdate().catch(() => undefined);
      if (check?.status === 'available' && check.plan.latest !== announcedVersion) {
        announcedVersion = check.plan.latest;
        log.update(`saiu a versão ${check.plan.latest}`, `para instalar: ${TERMINAL ? 'digite atualizar' : 'mande !atualizar ao bot'}`);
      }
      return;
    }
    const outcome = await runUpdate();
    if (outcome.status === 'updated') await restartAfterUpdate(outcome.dependencies);
    else if (outcome.status === 'skipped') log.warn('atualização automática pulada', outcome.reason);
  };
  updateTimer = setTimeout(() => {
    void tick();
    updateTimer = setInterval(() => { void tick(); }, UPDATE_INTERVAL_MS);
  }, checkedAtStartup ? UPDATE_INTERVAL_MS : 60_000);
}

/**
 * Executa "atualizar", "atualizar on" ou "atualizar off", vindo do WhatsApp ou do terminal.
 * `say` recebe o texto com *negrito* do WhatsApp; `mark` põe a reação na mensagem, quando há uma.
 */
async function updateAction(action: UpdateAction, say: (text: string) => Promise<void>, mark: (emoji: string) => Promise<void> = async () => {}): Promise<void> {
  if (action !== 'agora') {
    autoUpdate = action === 'ligar';
    const saved = await saveEnvSetting('AUTO_UPDATE', String(autoUpdate)).then(() => true,
      error => { log.warn('não consegui gravar no .env', technicalText(error)); return false; });
    await say((autoUpdate
      ? 'Atualização automática *ligada*. Confiro se há versão nova a cada 6 horas.'
      : 'Atualização automática *desligada*. Para atualizar uma vez, use *!atualizar*. Para ligar de novo, *!atualizar on*.') +
      (saved ? '' : '\n(Não consegui gravar no arquivo .env, então isso vale só até o bot reiniciar.)'));
    return;
  }
  if (updating) { await say('Já estou me atualizando. Volto em instantes.'); return; }
  await mark('⏳');
  const outcome = await runUpdate();
  if (outcome.status === 'updated') {
    await mark('✅');
    await say(`Atualizei o bot (${outcome.from} → ${outcome.to}). Reiniciando, volto em alguns segundos.`);
    await restartAfterUpdate(outcome.dependencies);
    return;
  }
  await mark(outcome.status === 'current' ? '✅' : '❌');
  await say(outcome.status === 'current'
    ? `O bot já está na versão mais nova (${outcome.version}). Atualização automática: *${autoUpdate ? 'ligada' : 'desligada'}*.`
    : `Não atualizei: ${outcome.reason}.`);
}

async function handleUpdateCommand(text: string, message: WAMessage, actor: string): Promise<void> {
  if (!(await isAdmin(message))) {
    log.warn(`${actor} tentou !atualizar`, 'só quem cuida do bot pode');
    await reply(message, 'Só quem cuida do bot pode usar o *!atualizar*.');
    return;
  }
  const action = parseUpdateAction(text);
  log.info(`${actor} usou ${text.trim().split(/\s+/).slice(0, 2).join(' ')}`);
  if (!action) { await reply(message, 'Use *!atualizar* para atualizar agora, ou *!atualizar off* / *!atualizar on* para a atualização automática.'); return; }
  await updateAction(action, text => reply(message, text), emoji => react(message, emoji));
}

const WINDOW_HELP = [
  '*status*             como o bot está: conexão, fila, versão, contagem',
  '*atualizar*          procura e instala a versão nova agora',
  '*atualizar off / on* desliga ou liga a atualização automática',
  '*erros*              últimos erros   ·   *erros <ref>* detalhes de um',
  '*grupos*             todos os grupos do bot · *grupos novos ativos / silenciados*',
  '                     *grupos dono calado / responde* (você nos grupos silenciados)',
  '*privado on / off*   liga ou desliga as conversas privadas',
  '*entrada*            senha e endereço da entrada local (extensão do navegador)',
  '*limpar*             limpa a tela',
  '*sair*               desliga o bot (o mesmo que Ctrl + C)',
].join('\n');

const row = (name: string, value: string) => `*${name}*${' '.repeat(Math.max(1, 13 - name.length))}${value}`;

/** Resumo do "status": tudo que não precisa ficar o tempo todo na tela. */
function statusText(): string {
  return [
    row('Conexão', `${online ? 'online' : 'reconectando'} · aberto há ${formatAge(Math.round((Date.now() - stats.since) / 1000))}`),
    row('Feitas', `${stats.stickers} figurinha(s) · ${stats.failures} erro(s) desde que abriu`),
    row('Fila', `${queue.runningCount} fazendo · ${queue.waitingCount} esperando · até ${MAX_PARALLEL} ao mesmo tempo, ${MAX_PENDING} no total`),
    row('Quem usa', `${ALLOWED.size ? `${ALLOWED_LIST.length} número(s) do ALLOWED_NUMBERS` : 'qualquer pessoa'}` +
      `${ADMIN.size ? ` · ${ADMIN_LIST.length} dono(s) no ADMIN_NUMBERS` : ''}`),
    row('Onde', groups.summary()),
    row('Entrada local', LOCAL_INBOX ? `ligada em http://127.0.0.1:${LOCAL_INBOX_PORT} (digite entrada)` : 'desligada (LOCAL_INBOX=true liga)'),
    row('Atualização', autoUpdate ? 'automática (ao abrir e a cada 6 h)' : 'desligada (digite atualizar para instalar)'),
    row('Versão', `${VERSION} · Node ${process.versions.node} · FFmpeg ${FFMPEG_VERSION ?? 'não encontrado'}`),
    row('Pendentes', `${pending.size} pedido(s) salvos em ${DATA_DIR}${DEBUG ? ' · log detalhado ligado' : ''}`),
  ].join('\n');
}

function showOnline(text = 'bot iniciado · ouvindo comandos'): void {
  log.online(paint.bold(text));
  log.info('estúdio web protegido', qrPageUrl(QR_PORT));
  log.detail(`WhatsApp: !som · !fig · !ajuda      nesta janela: ${TERMINAL ? 'digite ajuda' : 'Ctrl + C para sair'}`);
}

/** Comandos digitados na janela do bot, no prompt "›" (com ou sem "!"). */
function listenTerminal(): void {
  if (!TERMINAL || terminalInput) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true, historySize: 50 });
  terminalInput = rl;
  // Com o prompt ativo, o Ctrl + C chega por aqui.
  rl.on('SIGINT', () => { void shutdown('SIGINT'); });
  rl.on('line', line => {
    const [name = '', arg] = line.trim().replace(/^!/, '').toLowerCase().split(/\s+/);
    if (!name) rl.prompt();
    else if (name === 'status') log.block(statusText());
    else if (['ajuda', 'help', 'comandos', '?'].includes(name)) log.block(WINDOW_HELP);
    else if (['limpar', 'cls', 'clear'].includes(name)) { header(VERSION); showOnline('online · ouvindo comandos'); }
    else if (['sair', 'exit', 'quit'].includes(name)) void shutdown('sair');
    else if (['erros', 'erro', 'logs'].includes(name)) log.block(errorsText(arg).replace(/!erros/g, 'erros'));
    else if (['atualizar', 'update'].includes(name)) {
      const action = parseUpdateAction(`!atualizar ${arg ?? ''}`);
      if (!action) log.info('use: atualizar · atualizar off · atualizar on');
      else updateAction(action, async message => log.update(message.replace(/\*/g, ''))).catch(error => logError('falha ao atualizar', error, technicalText(error)));
    } else if (name === 'entrada') {
      log.block(localInboxText());
    } else if (name === 'grupos' || name === 'privado') {
      terminalGroupCommand(name, arg, line).catch(error => logError('falha nos grupos', error, technicalText(error)));
    } else log.info(`não conheço "${name}"`, 'digite ajuda para ver os comandos');
  });
  attachPrompt(rl);
}

const formatAge = (s: number) => s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1).replace('.', ',')} h`;

/** DEBUG: uma linha curta por mensagem recebida (sem conteúdo nem números). Respostas do próprio bot ficam de fora. */
function logArrival(type: string, message: WAMessage): void {
  const content = normalizeMessageContent(message.message);
  const command = parseCommand(messageText(content));
  if (!content || (message.key.fromMe && !command)) return;
  const kinds = Object.keys(content).filter(k => k !== 'messageContextInfo').map(k => k.replace(/Message$/, '')).join(', ');
  const age = message.messageTimestamp ? Math.round(Date.now() / 1000 - Number(message.messageTimestamp)) : undefined;
  log.debug(`chegou ${command ? commandName(command) : 'mensagem'} · ${kinds} · ${isGroup(message.key.remoteJid) ? 'grupo' : 'privado'}` +
    `${message.key.fromMe ? ' · do número do bot' : ''}${age !== undefined ? ` · há ${formatAge(Math.max(0, age))}` : ''}${type === 'append' ? ' · append' : ''}`);
}

async function onMessage(message: WAMessage): Promise<void> {
  if (!message.message || message.key.remoteJid === 'status@broadcast') return;
  const sentAt = Number(message.messageTimestamp ?? 0) * 1000;
  // Ao voltar de uma queda, responde o que chegou nas últimas horas (MAX_MESSAGE_AGE_MINUTES); o resto é velho demais.
  if (sentAt && Date.now() - sentAt > MAX_AGE_MINUTES * 60_000) return;
  const text = messageText(normalizeMessageContent(message.message));
  const command = parseCommand(text);
  const jid = message.key.remoteJid!;
  if (!command) {
    if (isGroupJid(jid)) await maybeAutoSticker(message, sentAt);
    await maybeSuggest(message, text);
    return;
  }
  if (!firstTime(message) || !(await allowed(message))) return;
  if (isGroupJid(jid) && groups.ensure(jid)) log.info(`grupo novo: ${await groupName(jid)}`, groups.get(jid).state);
  const owner = await isAdmin(message);
  const person = personOf(message);
  // Onde o bot fica calado: grupo silenciado, privado desligado, pausa de flood, só adms. Quem cuida do bot passa por
  // cima de tudo, menos de um grupo silenciado (lá só religa: !ativar, !painel), a não ser com "!grupos dono responde".
  const silence = owner ? (groups.silencesOwner(jid, command) ? 'grupo silenciado (também para o dono)' : undefined)
    : await silenceReason(message, command, person);
  if (silence) {
    if (DEBUG) log.debug(`ignorado: ${silence}`);
    return;
  }
  const actor = await who(message);
  const name = commandName(command);
  if (command === 'atualizar') { await handleUpdateCommand(text, message, actor); return; }
  if (command === 'erros') { await handleErrorsCommand(text, message, actor); return; }
  if ((GROUP_OWNER_COMMANDS as readonly Command[]).includes(command)) {
    await handleOwnerGroupCommand(command as GroupOwnerCommand, text, message, actor);
    return;
  }
  if (updating) {
    if (await notice(message, `atualizando|${person}`, 'Estou instalando uma versão nova do bot. Mande de novo daqui a um minuto.'))
      log.info(`${actor} usou ${name}`, 'pedi para mandar de novo depois da atualização');
    return;
  }

  // Anti-flood: limite de comandos por pessoa e por grupo (quem cuida do bot não entra no limite).
  // Quem estoura de novo pouco depois fica pausado (FLOOD_PAUSE_MINUTES): o bot só ignora, não bloqueia ninguém.
  if (!owner) {
    if (!personLimiter.hit(person)) {
      const until = floodGuard.strike(`p:${person}`);
      if (until) {
        await notice(message, `pausa-pessoa|${person}`, `⏸️ Você mandou pedidos demais. Vou ignorar seus pedidos até ${hhmm(until)}.`);
        log.warn(`${actor} mandou pedidos demais de novo`, `pausado até ${hhmm(until)}`);
      } else if (await notice(message, `flood-pessoa|${person}`, 'Calma 🙂 Você mandou muitos pedidos seguidos. Espere um minuto e tente de novo.'))
        log.warn(`${actor} mandou pedidos demais`, 'pedi para esperar um minuto (o resto do minuto é ignorado)');
      return;
    }
    if (isGroupJid(jid) && !groupLimiter.hit(jid)) {
      const until = floodGuard.strike(`g:${jid}`);
      if (until) {
        await notice(message, `pausa-grupo|${jid}`, `⏸️ Muitos pedidos neste grupo. Vou dar uma pausa aqui até ${hhmm(until)}.`);
        log.warn(`${await groupName(jid)} mandou pedidos demais de novo`, `grupo pausado até ${hhmm(until)}`);
      } else if (await notice(message, `flood-grupo|${jid}`, 'Muitos pedidos neste grupo agora. Esperem um minuto e mandem de novo.'))
        log.warn(`${await groupName(jid)} mandou pedidos demais`, 'pedi para esperarem um minuto');
      return;
    }
  }
  if ((GROUP_ADMIN_COMMANDS as readonly Command[]).includes(command)) {
    await handleGroupAdminCommand(command as GroupAdminCommand, text, message, actor);
    return;
  }
  if (command === 'ajuda') {
    log.info(`${actor} usou !ajuda`);
    const groupAdmin = owner || await isGroupAdmin(message);
    await reply(message, helpText(text, { owner, groupAdmin }));
    return;
  }
  if (!isMediaCommand(command)) return;
  // Orientação (sem mídia, tempo errado...) sai na hora, sem passar pela fila.
  const problem = requestProblem(command, text, message);
  if (problem) {
    log.info(`${actor} usou ${name}`, command === 'roubar' ? 'usou errado · mandei como renomear'
      : /16 MB/.test(problem) ? 'arquivo grande demais' : /tempo|trecho/i.test(problem) ? 'tempo inválido' : 'sem mídia · mandei como usar');
    await reply(message, problem);
    return;
  }
  enqueue({ id: messageId(message), command, text, message: slimMessage(message), sentAt: sentAt || Date.now(), attempts: 0 }, actor);
}

const isMediaCommand = (command: Command): command is MediaCommand =>
command === 'som' || command === 'figurinha' || command === 'video' || command === 'foto'
|| command === 'imgSom' || command === 'vidSom' || command === 'roubar';

/**
 * Por que o bot fica calado com esta mensagem (para quem não cuida do bot), ou undefined se responde.
 * Num grupo silenciado ou pausado, os adms do grupo ainda podem usar !ativar e !painel (para religar).
 */
async function silenceReason(message: WAMessage, command: Command, person: string): Promise<string | undefined> {
  const jid = message.key.remoteJid!;
  const adminRescue = command === 'ativar' || command === 'painel';
  if (!isGroupJid(jid)) {
    if (!groups.privateChats) return 'conversas privadas desligadas';
    return floodGuard.pausedUntil(`p:${person}`) ? 'pessoa pausada (flood)' : undefined;
  }
  const config = groups.get(jid);
  if (config.state === 'silenciado') return adminRescue && await isGroupAdmin(message) ? undefined : 'grupo silenciado';
  if (floodGuard.pausedUntil(`g:${jid}`)) return adminRescue && await isGroupAdmin(message) ? undefined : 'grupo pausado (flood)';
  if (floodGuard.pausedUntil(`p:${person}`)) return 'pessoa pausada (flood)';
  if (config.adminsOnly && !(await isGroupAdmin(message))) {
    await notice(message, `soadm|${jid}|${person}`, 'Neste grupo só os administradores usam o bot.');
    return 'só adms neste grupo';
  }
  return undefined;
}

/** "!fgi" → "Quis dizer !fig?" (só onde o bot responde, e no máximo uma vez a cada 2 min por pessoa). */
async function maybeSuggest(message: WAMessage, text: string): Promise<void> {
  const suggestion = text.startsWith('!') ? suggestCommand(text) : undefined;
  if (!suggestion || !firstTime(message) || !(await allowed(message))) return;
  const person = personOf(message);
  if (await isAdmin(message) ? groups.silencesOwner(message.key.remoteJid, 'ajuda') : await silenceReason(message, 'ajuda', person)) return;
  const typed = text.trim().split(/\s+/, 1)[0];
  await notice(message, `sugestao|${person}`, `Não conheço *${typed}*. Quis dizer *${suggestion}*? (*!menu* mostra tudo)`);
}

/** Auto-figurinha (!auto on): foto, GIF ou vídeo curto mandado no grupo vira figurinha, sem ninguém pedir. Sem avisos. */
async function maybeAutoSticker(message: WAMessage, sentAt: number): Promise<void> {
  const jid = message.key.remoteJid!;
  if (message.key.fromMe) return;
  const config = groups.get(jid);
  if (!config.auto || config.state !== 'ativo' || updating) return;
  const media = autoStickerMedia(message);
  if (!media || !firstTime(message) || !(await allowed(message))) return;
  const person = personOf(message);
  if (floodGuard.pausedUntil(`g:${jid}`) || floodGuard.pausedUntil(`p:${person}`)) return;
  if (config.adminsOnly && !(await isGroupAdmin(message)) && !(await isAdmin(message))) return;
  // Álbum de fotos não é flood: só deixa de converter o que passar do limite, sem aviso nem pausa.
  if (!personLimiter.hit(person) || !groupLimiter.hit(jid)) return;
  enqueue({ id: messageId(message), command: 'figurinha', auto: true, text: '', message: slimMessage(message), sentAt: sentAt || Date.now(), attempts: 0 });
}

/** Texto do !erros: lista dos últimos, ou os detalhes de um pela referência. */
function errorsText(ref: string | undefined): string {
  if (!ref) return formatErrorList(errorLog.list(10));
  const entry = errorLog.find(ref);
  return entry ? formatErrorDetail(entry) : `Não achei o erro "${ref}". Mande *!erros* para ver os últimos.`;
}

async function handleErrorsCommand(text: string, message: WAMessage, actor: string): Promise<void> {
  if (!(await isAdmin(message))) {
    log.warn(`${actor} tentou !erros`, 'só quem cuida do bot pode');
    await reply(message, 'Só quem cuida do bot pode usar o *!erros*.');
    return;
  }
  log.info(`${actor} usou !erros`);
  await reply(message, errorsText(commandArgument(text)));
}

// ---------------------------------------------------------------- grupos e privado (painel do dono e dos adms)
const SAVE_FAILED = '\n(Não consegui gravar no arquivo .env, então isso vale só até o bot reiniciar.)';
const GREETING = 'Oi! 👋 Eu transformo vídeos em figurinhas, até com som. Mande *!ajuda* para ver como.';
const people = (n: number) => n === 1 ? '1 pessoa' : `${n} pessoas`;
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Última lista do !grupos (o "3" de "!silenciar 3" é o 3º grupo que o dono viu). */
let groupListing: string[] = [];

/** Todos os grupos em que o bot está, em ordem de nome (e atualiza o cache de nomes e adms). */
async function allGroups(): Promise<GroupMetadata[]> {
  const all = Object.values(await socket.groupFetchAllParticipating());
  const now = Date.now();
  for (const meta of all) groupCache.set(meta.id, { meta, at: now });
  return all.sort((a, b) => (a.subject ?? '').localeCompare(b.subject ?? '', 'pt-BR'));
}

/** Primeira vez com esta versão: os grupos em que o bot já está continuam ativos. */
async function adoptGroups(): Promise<void> {
  if (groups.initialized) return;
  try {
    const all = await allGroups();
    groups.adopt(all.map(meta => meta.id));
    if (all.length) log.info(`${all.length} grupo(s) registrados`, 'todos ativos, como antes · mande !grupos no privado do bot para ver');
  } catch (error) {
    log.warn('não consegui listar os grupos agora', technicalText(error));
  }
}

/** Situação de um grupo numa palavra: ativo, silenciado ou pausado (flood). */
function groupStatus(jid: string, config = groups.get(jid)): string {
  if (config.state === 'silenciado') return '🔇 silenciado';
  const paused = floodGuard.pausedUntil(`g:${jid}`);
  return paused ? `⏸️ pausado até ${hhmm(paused)} (flood)` : '🔊 ativo';
}

function groupFlags(config: GroupConfig): string[] {
  return [config.adminsOnly ? '👑 só adms' : '', config.auto ? '🤖 auto' : '', config.pack ? `🏷️ ${config.pack}` : ''].filter(Boolean);
}

/** "!grupos": todos os grupos, numerados, com o estado de cada um. */
async function groupListText(): Promise<string> {
  const all = await allGroups();
  groupListing = all.map(meta => meta.id);
  const lines = all.map((meta, i) => {
    groups.ensure(meta.id);
    const config = groups.get(meta.id);
    const status = groupStatus(meta.id, config);
    return `${i + 1}. ${status.split(' ')[0]} ${meta.subject || 'grupo sem nome'} · ${people(meta.participants.length)}` +
      `${status.startsWith('⏸️') ? ` · ${status.slice(3)}` : ''}${groupFlags(config).map(flag => ` · ${flag}`).join('')}`;
  });
  return [
    `📍 *GRUPOS (${all.length})*`,
    ...(lines.length ? lines : ['_Ainda não estou em nenhum grupo. Mande *!entrar* com o link de um._']),
    '',
    `Grupos novos: *${groups.newGroups}s* · Privado: *${groups.privateChats ? 'ligado' : 'desligado'}*` +
      ` · Você nos silenciados: *${groups.ownerInSilenced ? 'atendido' : 'calado'}*`,
    ...(lines.length ? ['*!painel 1* · *!silenciar 1* · *!ativar 1* · *!sair 1*'] : []),
    '*!entrar <link>* · *!grupos novos silenciados* · *!privado off*',
  ].join('\n');
}

// ---------------------------------------------------------------- painéis com enquete (tocar numa opção = clicar)
const pollMenus = new PollMenus();
/** Ids do próprio bot (número e @lid): é com eles que os votos das enquetes dele são cifrados. */
const botIds = () => [socket.user?.id, socket.user?.lid].filter((id): id is string => !!id);
const short = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Manda uma enquete de uma escolha e guarda o que cada opção faz. O nome da enquete leva o painel (até 255 letras). */
/** Último painel de cada tipo em cada conversa ("conversa|tipo|grupo"): ao mandar outro, o anterior é apagado. */
const livePanels = new Map<string, WAMessage['key']>();

async function sendPollMenu(chat: string, name: string, menu: Omit<PollMenu, 'chat' | 'secret' | 'createdAt'>, quoted?: WAMessage): Promise<boolean> {
  // O WhatsApp não entrega enquete com menos de 2 opções (e não avisa): completa com "Fechar".
  if (menu.options.length < 2) menu = { ...menu, options: [...menu.options, { label: '✖️ Fechar', action: 'fechar' }] };
  const secret = newPollSecret();
  const sent = await send(chat, { poll: { name: short(name, 255), values: pollValues(menu.options), selectableCount: 1, messageSecret: secret } },
    quoted ? { quoted } : undefined).catch(error => { log.warn('não consegui mandar o painel', technicalText(error)); return undefined; });
  if (!sent?.key.id) return false;
  pollMenus.register(sent.key.id, { ...menu, chat, secret, createdAt: Date.now() });
  const slot = `${chat}|${menu.kind}|${menu.target ?? ''}`;
  const previous = livePanels.get(slot);
  livePanels.set(slot, sent.key);
  if (livePanels.size > 500) livePanels.delete(livePanels.keys().next().value!);
  if (previous) await send(chat, { delete: previous }).catch(() => {});
  return true;
}

/**
 * "!painel": o painel do grupo é uma enquete. O nome mostra como o bot está; as opções mudam conforme o estado.
 * `who`: quem pode votar (o dono, ou também os adms do grupo); para o dono aparece "Sair do grupo". `result`: o que a última ação fez.
 */
async function sendGroupPanel(chat: string, jid: string, options: { who: 'dono' | 'adm'; result?: string; quoted?: WAMessage }): Promise<boolean> {
  const config = groups.get(jid);
  const subject = (await groupMetadata(jid))?.subject || 'grupo';
  const paused = config.state === 'ativo' && !!floodGuard.pausedUntil(`g:${jid}`);
  const choices: PollOption[] = [
    config.state === 'silenciado' ? { label: '🔊 Ativar o bot aqui', action: 'ativar' }
      : paused ? { label: '▶️ Tirar a pausa de flood', action: 'ativar' } : { label: '🔇 Silenciar o bot aqui', action: 'silenciar' },
    config.adminsOnly ? { label: '👥 Liberar para todos', action: 'soadm-off' } : { label: '👑 Só os adms usam', action: 'soadm-on' },
    config.auto ? { label: '🤖 Desligar a auto-figurinha', action: 'auto-off' } : { label: '🤖 Ligar a auto-figurinha', action: 'auto-on' },
    ...(config.pack ? [{ label: '🏷️ Voltar ao pacote padrão', action: 'pacote-padrao' }] : []),
    ...(options.who === 'dono' ? [{ label: '🚪 Sair do grupo', action: 'sair' }] : []),
  ];
  const name = [
    ...(options.result ? [options.result, ''] : []),
    `⚙️ PAINEL · ${short(subject, 40)}`,
    `${groupStatus(jid, config)} · ${config.adminsOnly ? '👑 só adms usam' : '👥 todos usam'}`,
    `🤖 auto-figurinha: ${config.auto ? 'ligada' : 'desligada'}`,
    `🏷️ pacote: ${short(config.pack ?? STICKER_META.packName, 40)}${config.pack ? '' : ' (padrão)'}`,
    'Toque numa opção:',
  ].join('\n');
  return sendPollMenu(chat, name, { kind: 'grupo', target: jid, who: options.who, options: choices }, options.quoted);
}

/** "!grupos": depois da lista, uma enquete para abrir o painel de um grupo (até 12). */
async function sendGroupListPoll(chat: string, quoted?: WAMessage): Promise<void> {
  const listed = groupListing.filter(Boolean);
  if (!listed.length) return;
  // Um grupo só: abre o painel dele direto (não precisa escolher).
  if (listed.length === 1) { await sendGroupPanel(chat, listed[0]!, { who: 'dono', quoted }); return; }
  const choices = groupListing.slice(0, 12).flatMap((jid, i) => jid ? [{
    label: `${i + 1}. ${short(groupCache.get(jid)?.meta.subject || 'grupo', 60)}`, action: `abrir:${jid}`,
  }] : []);
  const more = groupListing.length > 12 ? `\n(Os outros: !painel 13, !painel 14...)` : '';
  await sendPollMenu(chat, `📍 Qual grupo abrir?${more}`, { kind: 'lista', who: 'dono', options: choices }, quoted);
}

/** "!dono": o painel de quem cuida do bot, numa enquete. */
async function sendOwnerHub(chat: string, result?: string, quoted?: WAMessage): Promise<void> {
  // O resultado vai numa mensagem à parte: junto com o estado, passaria do limite do título da enquete (255) e cortaria o fim.
  if (result) await send(chat, { text: result }).catch(error => log.warn('não consegui responder', technicalText(error)));
  const name = [
    `🛠️ PAINEL DO DONO · ${VERSION}`,
    `${online ? '🟢 online' : '🟡 reconectando'} há ${formatAge(Math.round((Date.now() - stats.since) / 1000))} · ${stats.stickers} figurinha(s), ${stats.failures} erro(s)`,
    `📦 fila: ${queue.runningCount} fazendo, ${queue.waitingCount} esperando`,
    `👥 ${groups.silencedCount ? `${groups.silencedCount} grupo(s) silenciado(s)` : 'grupos ativos'} · novos: ${groups.newGroups}s`,
    `💬 privado: ${groups.privateChats ? 'ligado' : 'desligado'} · 🔄 atualização: ${autoUpdate ? 'automática' : 'manual'}`,
    `🤫 você nos silenciados: ${groups.ownerInSilenced ? 'atendido' : 'calado'}`,
  ].join('\n');
  await sendPollMenu(chat, name, {
    kind: 'dono', who: 'dono', options: [
      { label: '📍 Ver os grupos', action: 'grupos' },
      { label: '🔄 Procurar atualização', action: 'atualizar' },
      { label: '⚠️ Últimos erros', action: 'erros' },
      groups.privateChats ? { label: '💬 Desligar o privado', action: 'privado-off' } : { label: '💬 Ligar o privado', action: 'privado-on' },
      groups.newGroups === 'ativo' ? { label: '🆕 Grupos novos começam calados', action: 'novos-silenciado' }
        : { label: '🆕 Grupos novos começam ativos', action: 'novos-ativo' },
      groups.ownerInSilenced ? { label: '🤫 Calar para mim nos silenciados', action: 'dono-calado' }
        : { label: '🤫 Me atender nos silenciados', action: 'dono-responde' },
      { label: '📖 Todos os comandos', action: 'comandos' },
    ],
  }, quoted);
}

/** Muda uma configuração do grupo (pela enquete). Devolve a frase do que foi feito. */
function applyGroupAction(jid: string, action: string): string {
  switch (action) {
    case 'silenciar': groups.update(jid, { state: 'silenciado' }); return '🔇 Pronto: não respondo mais aqui (continuo no grupo).';
    case 'ativar': {
      groups.update(jid, { state: 'ativo' });
      return floodGuard.release(`g:${jid}`) ? '▶️ Pronto: tirei a pausa e voltei a responder.' : '🔊 Pronto: voltei a responder aqui.';
    }
    case 'soadm-on': groups.update(jid, { adminsOnly: true }); return '👑 Pronto: só os adms usam o bot aqui.';
    case 'soadm-off': groups.update(jid, { adminsOnly: false }); return '👥 Pronto: todo mundo pode usar o bot aqui.';
    case 'auto-on': groups.update(jid, { auto: true }); return '🤖 Pronto: toda foto, GIF ou vídeo de até 15 s vira figurinha.';
    case 'auto-off': groups.update(jid, { auto: false }); return '🤖 Pronto: auto-figurinha desligada.';
    case 'pacote-padrao': groups.update(jid, { pack: undefined, publisher: undefined }); return `🏷️ Pronto: pacote voltou a ser ${STICKER_META.packName}.`;
    default: return '';
  }
}

/** No máximo 1 painel a cada 30 s por pessoa no privado (o bot não sai mandando mensagem para desconhecidos). */
const privatePanelLimiter = new RateLimiter(1, 30_000);

/**
 * "!painel" num grupo: manda o painel no PRIVADO de quem pediu, onde só ele vê e vota (o grupo fica limpo).
 * Se não der para mandar no privado, manda no próprio grupo.
 */
async function sendPanelPrivately(message: WAMessage, group: string, owner: boolean): Promise<void> {
  const key = message.key;
  const person = personOf(message);
  if (!privatePanelLimiter.hit(person)) {
    await notice(message, `painel-repetido|${person}`, '📩 Já mandei o painel no seu privado. Confira a conversa comigo.');
    return;
  }
  // O privado da pessoa: pelo número, se o WhatsApp mandou; senão pelo @lid. Do próprio número do bot: "conversar comigo mesmo".
  const privateChat = key.fromMe ? jidNormalizedUser(socket.user?.id ?? '') : jidNormalizedUser(key.participantAlt?.endsWith('@s.whatsapp.net') ? key.participantAlt : key.participant ?? '');
  const sent = privateChat && await sendGroupPanel(privateChat, group, { who: owner ? 'dono' : 'adm' });
  if (sent) await reply(message, '📩 Mandei o painel do grupo no seu privado.');
  else await sendGroupPanel(group, group, { who: 'adm', quoted: message });
}

/** Um voto numa enquete do bot: confere quem votou e faz o que a opção diz. */
async function handlePollVote(message: WAMessage): Promise<void> {
  if (!firstTime(message)) return;
  const result = pollMenus.readVote(message, botIds());
  if (DEBUG) log.debug(`voto em enquete: ${result.status}`);
  if (result.status !== 'ok' && result.status !== 'expirada') return;
  const { menu } = result;
  const owner = await isAdmin(message);
  const voter = [message.key.participant, message.key.participantAlt, message.key.remoteJid, message.key.remoteJidAlt]
    .filter(id => !!id && !isGroupJid(id));
  // Voto de quem não pode (ou de quem deixou de ser adm daquele grupo): ignora, calado.
  if (!owner && !(menu.who === 'adm' && menu.target && await isGroupAdminIn(menu.target, voter))) return;
  if (result.status === 'expirada') {
    const again = menu.kind === 'dono' || menu.kind === 'lista' ? (menu.kind === 'dono' ? '!dono' : '!grupos') : '!painel';
    await notice(message, `painel-velho|${menu.chat}`, `Esse painel é antigo. Mande *${again}* de novo para um novo.`);
    return;
  }
  if (!owner && !personLimiter.hit(personOf(message))) return;
  const { option } = result;
  const actor = await who(message);
  const say = (text: string) => send(menu.chat, { text }).then(() => {}, error => log.warn('não consegui responder', technicalText(error)));
  log.info(`${actor} tocou em "${plainName(option.label)}"`, menu.kind === 'grupo' && menu.target ? await groupName(menu.target) : undefined);

  if (menu.kind === 'grupo' && menu.target) {
    if (option.action === 'sair') {
      const subject = (await groupMetadata(menu.target))?.subject || 'grupo';
      await sendPollMenu(menu.chat, `🚪 Sair do grupo ${short(subject, 60)}?`, {
        kind: 'sair', target: menu.target, who: 'dono',
        options: [{ label: '🚪 Sim, sair do grupo', action: 'sair-sim' }, { label: '✖️ Não, cancelar', action: 'cancelar' }],
      });
      return;
    }
    await sendGroupPanel(menu.chat, menu.target, { who: menu.who, result: applyGroupAction(menu.target, option.action) });
    return;
  }
  if (menu.kind === 'sair' && menu.target) {
    if (option.action !== 'sair-sim') { await say('Certo, continuo no grupo.'); return; }
    const subject = (await groupMetadata(menu.target))?.subject || 'grupo';
    await say(await leaveGroupNow(menu.target, actor) ? `👋 Saí do grupo *${subject}*.` : `Não consegui sair de *${subject}* agora. Tente de novo em instantes.`);
    return;
  }
  if (menu.kind === 'lista' && option.action.startsWith('abrir:')) {
    await sendGroupPanel(menu.chat, option.action.slice(6), { who: 'dono' });
    return;
  }
  if (menu.kind === 'dono') {
    switch (option.action) {
      case 'grupos': await say(await groupListText()); await sendGroupListPoll(menu.chat); return;
      case 'atualizar': await updateAction('agora', say); return;
      case 'erros': await say(errorsText(undefined)); return;
      case 'comandos': await say(ADMIN_HELP_TEXT); return;
      case 'privado-on': case 'privado-off': {
        groups.privateChats = option.action === 'privado-on';
        await saveEnvSetting('PRIVATE_CHATS', String(groups.privateChats)).catch(() => {});
        await sendOwnerHub(menu.chat, groups.privateChats ? '💬 Pronto: privado ligado.' : '💬 Pronto: privado desligado (só grupos).');
        return;
      }
      case 'novos-ativo': case 'novos-silenciado': {
        groups.newGroups = option.action === 'novos-ativo' ? 'ativo' : 'silenciado';
        await saveEnvSetting('NEW_GROUPS', `${groups.newGroups}s`).catch(() => {});
        await sendOwnerHub(menu.chat, `🆕 Pronto: grupos novos começam ${groups.newGroups === 'ativo' ? 'respondendo' : 'calados'}.`);
        return;
      }
      case 'dono-calado': case 'dono-responde': {
        groups.ownerInSilenced = option.action === 'dono-responde';
        await saveEnvSetting('OWNER_IN_SILENCED_GROUPS', String(groups.ownerInSilenced)).catch(() => {});
        await sendOwnerHub(menu.chat, ownerInSilencedText(groups.ownerInSilenced));
        return;
      }
    }
  }
}

/** Nome do pacote das figurinhas feitas nesta conversa (o do grupo, se o grupo escolheu um). */
function stickerMetaFor(jid: string | null | undefined): { packName: string; publisher: string } {
  const config = isGroupJid(jid) ? groups.get(jid) : undefined;
  return config?.pack ? { packName: config.pack, publisher: config.publisher ?? '' } : STICKER_META;
}

/** Resposta de "!grupos dono calado/responde" (e da opção do !dono). */
function ownerInSilencedText(on: boolean): string {
  return on ? '🔊 Pronto: nos grupos silenciados, continuo atendendo *você* (só você).'
    : '🤫 Pronto: nos grupos silenciados, fico calado para *você* também. *!ativar* e *!painel* continuam funcionando lá.';
}

/** Comandos só de quem cuida do bot: !entrar, !sair, !grupos, !privado. */
async function handleOwnerGroupCommand(command: GroupOwnerCommand, text: string, message: WAMessage, actor: string): Promise<void> {
  if (!(await isAdmin(message))) {
    log.warn(`${actor} tentou !${command}`, 'só quem cuida do bot pode');
    await reply(message, `Só quem cuida do bot pode usar o *!${command}*.`);
    return;
  }
  const arg = commandArgument(text);
  if (command === 'grupos' && arg?.toLowerCase() === 'dono') {
    const value = parseOwnerInSilenced(text.trim().split(/\s+/)[2]);
    if (value === undefined) {
      await reply(message, `Nos grupos silenciados, ${groups.ownerInSilenced ? '*atendo você*' : 'fico *calado para você também*'}. ` +
        'Use *!grupos dono calado* ou *!grupos dono responde*.');
      return;
    }
    groups.ownerInSilenced = value;
    const saved = await saveEnvSetting('OWNER_IN_SILENCED_GROUPS', String(value)).then(() => true, () => false);
    log.info(`${actor} usou !grupos dono`, value ? 'atendido nos silenciados' : 'calado nos silenciados');
    await reply(message, ownerInSilencedText(value) + (saved ? '' : SAVE_FAILED));
    return;
  }
  if (command === 'grupos') {
    const state = arg?.toLowerCase() === 'novos' ? parseGroupState(text.trim().split(/\s+/)[2]) : undefined;
    if (arg?.toLowerCase() === 'novos') {
      if (!state) { await reply(message, 'Use *!grupos novos ativos* ou *!grupos novos silenciados*.'); return; }
      groups.newGroups = state;
      const saved = await saveEnvSetting('NEW_GROUPS', `${state}s`).then(() => true, () => false);
      log.info(`${actor} usou !grupos novos`, `grupos novos: ${state}s`);
      await reply(message, (state === 'ativo'
        ? '🔊 Pronto: nos grupos em que eu entrar daqui para frente, já começo *respondendo*.'
        : '🔇 Pronto: nos grupos em que eu entrar daqui para frente, começo *calado*. Para ligar num deles: *!ativar* com o número do *!grupos*.') +
        (saved ? '' : SAVE_FAILED));
      return;
    }
    log.info(`${actor} usou !grupos`);
    await reply(message, await groupListText());
    await sendGroupListPoll(message.key.remoteJid!);
    return;
  }
  if (command === 'privado') {
    const on = parseOnOff(arg);
    if (on === undefined) {
      await reply(message, `Conversas privadas: *${groups.privateChats ? 'ligadas' : 'desligadas'}*. Use *!privado on* ou *!privado off*.`);
      return;
    }
    groups.privateChats = on;
    const saved = await saveEnvSetting('PRIVATE_CHATS', String(on)).then(() => true, () => false);
    log.info(`${actor} usou !privado ${on ? 'on' : 'off'}`);
    await reply(message, (on ? '🔊 Pronto: respondo nas *conversas privadas*.'
      : '🔇 Pronto: não respondo mais em *conversas privadas* (só nos grupos). Quem cuida do bot continua sendo atendido.') +
      (saved ? '' : SAVE_FAILED));
    return;
  }
  if (command === 'entrar') { await joinGroup(text, message, actor); return; }
  if (command === 'dono') {
    log.info(`${actor} usou !dono`);
    await sendOwnerHub(message.key.remoteJid!, undefined, message);
    return;
  }
  await leaveGroup(text, message, actor);
}

async function joinGroup(text: string, message: WAMessage, actor: string): Promise<void> {
  const quoted = messageText(normalizeMessageContent(normalizeMessageContent(message.message)?.extendedTextMessage?.contextInfo?.quotedMessage));
  const code = parseInviteCode(text) ?? parseInviteCode(quoted);
  if (!code) { await reply(message, 'Mande *!entrar* com o link do grupo: *!entrar https://chat.whatsapp.com/...*'); return; }
  const info = await socket.groupGetInviteInfo(code).catch(() => undefined);
  if (!info) {
    log.info(`${actor} usou !entrar`, 'link inválido ou expirado');
    await reply(message, 'Esse link não funciona: ele pode ter expirado ou sido trocado por um adm. Peça um link novo.');
    return;
  }
  if (groupCache.has(info.id) || (await allGroups().catch(() => [])).some(meta => meta.id === info.id)) {
    await reply(message, `Já estou no grupo *${info.subject}*. Mande *!grupos* para ver a lista.`);
    return;
  }
  let jid: string | undefined;
  try { jid = await socket.groupAcceptInvite(code); }
  catch (error) {
    log.warn(`${actor} usou !entrar`, `não consegui entrar: ${technicalText(error)}`);
    await reply(message, `Não consegui entrar no grupo *${info.subject}*. O grupo pode estar cheio, ou o link foi trocado.`);
    return;
  }
  if (!jid) {
    log.info(`${actor} usou !entrar`, `pedi para entrar em "${plainName(info.subject)}" (precisa de aprovação)`);
    await reply(message, `O grupo *${info.subject}* pede aprovação de um adm. Pedi para entrar; quando aprovarem, eu entro.`);
    return;
  }
  groups.ensure(jid);
  const config = groups.get(jid);
  log.ok(`${actor} usou !entrar`, `entrei em "${plainName(info.subject)}" · ${config.state}`);
  if (config.state === 'ativo') await send(jid, { text: GREETING }).catch(() => {});
  await reply(message, `✅ Entrei em *${info.subject}* (${people(info.size ?? info.participants.length)}). ` +
    (config.state === 'ativo' ? 'Já estou *respondendo* lá.' : 'Estou *calado* lá (grupos novos começam silenciados).'));
  // O painel do grupo novo, para já mexer nele daqui.
  if (!isGroupJid(message.key.remoteJid)) await sendGroupPanel(message.key.remoteJid!, jid, { who: 'dono' });
}

async function leaveGroup(text: string, message: WAMessage, actor: string): Promise<void> {
  const here = message.key.remoteJid!;
  const { target, rest } = parseTarget(text);
  const confirmed = /^(sim|confirmar)$/i.test(rest.trim());
  let jid: string | undefined;
  if (typeof target === 'number') jid = groupListing[target - 1];
  else if (isGroupJid(here)) jid = here;
  if (!jid) {
    await reply(message, groupListing.length ? `Não achei o grupo ${target ?? ''} na lista. Mande *!grupos* para ver os números.`.replace('  ', ' ')
      : 'Mande *!grupos* primeiro para ver os números, depois *!sair* com o número do grupo.');
    return;
  }
  const name = (await groupMetadata(jid))?.subject || 'grupo';
  const again = typeof target === 'number' ? `!sair ${target} sim` : '!sair sim';
  if (!confirmed) { await reply(message, `Vou sair do grupo *${name}*. Para confirmar, mande *${again}*.`); return; }
  if (jid === here) await reply(message, 'Saindo do grupo. Tchau! 👋');
  const left = await leaveGroupNow(jid, actor);
  if (jid !== here) await reply(message, left ? `👋 Saí do grupo *${name}*.` : `Não consegui sair de *${name}* agora. Tente de novo em instantes.`);
}

/** Sai do grupo e esquece as escolhas dele. */
async function leaveGroupNow(jid: string, actor: string): Promise<boolean> {
  const name = plainName((await groupMetadata(jid))?.subject) || 'grupo';
  try { await socket.groupLeave(jid); }
  catch (error) { log.warn(`${actor} pediu para sair de "${name}"`, technicalText(error)); return false; }
  groups.forget(jid);
  groupCache.delete(jid);
  groupListing = groupListing.map(id => id === jid ? '' : id);
  log.ok(`${actor} pediu para sair do grupo`, `saí de "${name}"`);
  return true;
}

/**
 * Comandos dos adms do grupo (e de quem cuida do bot): !painel, !silenciar, !ativar, !soadm, !auto, !pacote.
 * Dentro do grupo valem para ele; o dono pode dar o número da lista ou "todos" ("!auto 3 on", "!silenciar todos"),
 * no privado ou de dentro de qualquer grupo (`commandScope`).
 */
async function handleGroupAdminCommand(command: GroupAdminCommand, text: string, message: WAMessage, actor: string): Promise<void> {
  const here = message.key.remoteJid!;
  const owner = await isAdmin(message);
  let jids: string[];
  let rest: string;
  let prefix = '';
  // Dentro de um grupo, "!silenciar todos" ou "!auto 3 on" do dono valem como no privado.
  const parsed = parseTarget(text);
  const scope = commandScope({ inGroup: isGroupJid(here), owner, command, target: parsed.target });
  if (scope !== 'alvo') {
    if (!owner && !(await isGroupAdmin(message))) {
      log.info(`${actor} tentou !${command}`, 'só os adms do grupo podem');
      await reply(message, `Só os administradores do grupo podem usar o *!${command}*.`);
      return;
    }
    if (scope === 'so-dono') {
      await reply(message, `Só quem cuida do bot mexe em todos os grupos. Aqui, *!${command}* vale para este grupo.`);
      return;
    }
    jids = [here];
    rest = text.trim().split(/\s+/).slice(1).join(' ');
  } else {
    if (!owner) { await reply(message, `O *!${command}* é para os administradores, dentro do grupo.`); return; }
    rest = parsed.rest;
    if (parsed.target === 'todos' && (command === 'silenciar' || command === 'ativar')) {
      jids = (await allGroups()).map(meta => meta.id);
      prefix = 'todos';
    } else if (typeof parsed.target === 'number' && groupListing[parsed.target - 1]) {
      jids = [groupListing[parsed.target - 1]!];
      prefix = String(parsed.target);
    } else {
      await reply(message, groupListing.length
        ? `Diga o número do grupo, como na lista do *!grupos*: *!${command} 1*.`
        : `Mande *!grupos* primeiro para ver os números, depois *!${command}* com o número do grupo.`);
      return;
    }
  }
  const single = jids.length === 1 ? jids[0]! : undefined;
  const where = single ? (single === here ? 'neste grupo' : `em *${(await groupMetadata(single))?.subject || 'grupo'}*`) : `em *${jids.length} grupos*`;

  let answer: string;
  if (command === 'painel') {
    log.info(`${actor} usou !painel${prefix ? ` ${prefix}` : ''}`, single === here ? undefined : await groupName(single!));
    if (single !== here) { await sendGroupPanel(here, single!, { who: 'dono', quoted: message }); return; }
    await sendPanelPrivately(message, here, owner);
    return;
  }
  if (command === 'silenciar' || command === 'ativar') {
    const state = command === 'ativar' ? 'ativo' : 'silenciado';
    let released = false;
    for (const jid of jids) {
      groups.update(jid, { state });
      if (state === 'ativo') released = floodGuard.release(`g:${jid}`) || released;
    }
    answer = state === 'ativo'
      ? `🔊 Pronto: voltei a responder ${where}.${released ? ' (Tirei também a pausa de flood.)' : ''}`
      : `🔇 Pronto: não respondo mais ${where}. Continuo no grupo, calado. Para voltar: *!ativar${prefix ? ` ${prefix}` : ''}*.` +
        (owner && !groups.ownerInSilenced ? '\n_Calado para você também. Para eu te atender nos grupos silenciados: *!grupos dono responde*._' : '');
  } else if (command === 'soadm' || command === 'auto') {
    const on = parseOnOff(rest.split(/\s+/)[0]);
    const config = groups.get(single!);
    const current = command === 'soadm' ? !!config.adminsOnly : !!config.auto;
    if (on === undefined) {
      answer = command === 'soadm'
        ? `Só adms: *${current ? 'ligado' : 'desligado'}*. Use *!soadm${prefix ? ` ${prefix}` : ''} on* ou *off*.`
        : `Auto-figurinha: *${current ? 'ligada' : 'desligada'}*. Use *!auto${prefix ? ` ${prefix}` : ''} on* ou *off*.`;
    } else {
      groups.update(single!, command === 'soadm' ? { adminsOnly: on } : { auto: on });
      answer = command === 'soadm'
        ? (on ? `👑 Pronto: ${where} só os administradores usam o bot.` : `Pronto: ${where} todo mundo pode usar o bot.`)
        : (on ? `🤖 Auto-figurinha *ligada* ${where}: toda foto, GIF ou vídeo de até 15 s vira figurinha.`
          : `Auto-figurinha *desligada* ${where}.`);
    }
  } else {
    // !pacote Nome | Autor · !pacote padrão
    const value = rest.trim();
    if (!value) {
      const config = groups.get(single!);
      answer = `Pacote ${where}: *${config.pack ?? STICKER_META.packName}*. Para mudar: *!pacote${prefix ? ` ${prefix}` : ''} Nome | Autor*.`;
    } else if (/^(padr[aã]o|normal|limpar|reset)$/i.test(value)) {
      groups.update(single!, { pack: undefined, publisher: undefined });
      answer = `🏷️ Pronto: as figurinhas ${where} voltam a sair com o nome *${STICKER_META.packName}*.`;
    } else {
      const [pack = '', ...author] = value.split('|').map(part => part.trim());
      const packName = pack.slice(0, 60), publisher = author.join(' | ').slice(0, 60);
      if (!packName) { answer = 'Escreva o nome: *!pacote Nome do pacote | Autor* (o autor é opcional).'; }
      else {
        groups.update(single!, { pack: packName, publisher: publisher || undefined });
        answer = `🏷️ Pronto: as figurinhas feitas ${where} saem com o nome *${packName}*${publisher ? ` · ${publisher}` : ''}.`;
      }
    }
  }
  log.info(`${actor} usou !${command}${prefix ? ` ${prefix}` : ''}`, groups.summary());
  await reply(message, answer);
}

/** Na janela do bot: "grupos", "grupos novos ...", "grupos dono ...", "privado on/off" (sem emoji nem _itálico_, que o cmd antigo não mostra). */
async function terminalGroupCommand(name: 'grupos' | 'privado', arg: string | undefined, line: string): Promise<void> {
  const plain = (text: string) => text.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]\s?/gu, '').replace(/(^|\s)_([^_\n]+)_/gm, '$1$2');
  if (name === 'grupos' && arg?.toLowerCase() === 'dono') {
    const value = parseOwnerInSilenced(line.trim().split(/\s+/)[2]);
    if (value === undefined) {
      log.info(`dono nos grupos silenciados: ${groups.ownerInSilenced ? 'atendido' : 'calado'}`, 'use: grupos dono calado · grupos dono responde');
      return;
    }
    groups.ownerInSilenced = value;
    await saveEnvSetting('OWNER_IN_SILENCED_GROUPS', String(value)).catch(() => {});
    log.info(`dono nos grupos silenciados: ${value ? 'atendido' : 'calado'}`);
    return;
  }
  if (name === 'grupos' && arg?.toLowerCase() !== 'novos') { log.block(plain(await groupListText())); return; }
  if (name === 'grupos') {
    const state = parseGroupState(line.trim().split(/\s+/)[2]);
    if (!state) { log.info('use: grupos novos ativos · grupos novos silenciados'); return; }
    groups.newGroups = state;
    await saveEnvSetting('NEW_GROUPS', `${state}s`).catch(() => {});
    log.info(`grupos novos: ${state}s`);
    return;
  }
  const on = parseOnOff(arg);
  if (on === undefined) { log.info(`conversas privadas: ${groups.privateChats ? 'ligadas' : 'desligadas'}`, 'use: privado on · privado off'); return; }
  groups.privateChats = on;
  await saveEnvSetting('PRIVATE_CHATS', String(on)).catch(() => {});
  log.info(`conversas privadas ${on ? 'ligadas' : 'desligadas'}`);
}

// ---------------------------------------------------------------- conexão

const pairingAsked = new WeakSet<WASocket>();
/** Pede ao WhatsApp o código de 8 caracteres para conectar pelo número (uma vez por conexão) e mostra na janela. */
async function showPairingCode(current: WASocket): Promise<boolean> {
  if (pairingAsked.has(current)) return true;
  pairingAsked.add(current);
  try {
    const code = await current.requestPairingCode(PAIRING_NUMBER);
    qrShown = true;
    header(VERSION);
    lines(`${paint.bold('Conecte o WhatsApp do bot pelo código')}\n` +
      `No celular: Configurações › Aparelhos conectados › Conectar um aparelho\n` +
      `› ${paint.bold('Conectar com número de telefone')} e digite:\n\n` +
      `      ${paint.bold(`${code.slice(0, 4)}-${code.slice(4)}`)}\n\n` +
      paint.gray(`Número do bot: ${formatPhone(PAIRING_NUMBER)} (PAIRING_NUMBER no .env). O código vale por poucos minutos;\nse expirar, aparece outro aqui.`) + '\n');
    return true;
  } catch (error) {
    log.warn('não consegui gerar o código de conexão', `${technicalText(error)} · confira o PAIRING_NUMBER no .env; vou mostrar o QR`);
    return false;
  }
}

// ---------------------------------------------------------------- entrada local (figurinha pronta vinda deste computador)

let inboxToken = '';
let inboxJid: string | undefined;

/** Conversa que recebe as figurinhas da entrada local (o número certo no WhatsApp, com ou sem o 9). */
async function localInboxTarget(): Promise<string> {
  if (inboxJid) return inboxJid;
  const own = jidNormalizedUser(socket.user?.id ?? '');
  if (!LOCAL_INBOX_TO) return own;
  const found = (await socket.onWhatsApp(...phoneVariants(LOCAL_INBOX_TO)).catch(() => undefined))?.find(r => r.exists);
  inboxJid = found?.jid ?? own;
  if (!found) log.warn('entrada local', `o número ${LOCAL_INBOX_TO.slice(0, 4)}… não foi achado no WhatsApp; mando para o próprio número do bot`);
  return inboxJid;
}

/** Figurinha pronta (WebP + som opcional) → WhatsApp do dono, com o nome do pacote. */
async function sendInboxSticker(input: InboxSticker): Promise<InboxResult> {
  let info: ReturnType<typeof inspectWebp>;
  try { info = inspectWebp(input.webp); }
  catch { throw new InboxError('Não consegui ler essa figurinha (WebP inválido).'); }
  if (info.width > 512 || info.height > 512) throw new InboxError('A figurinha passa de 512×512.');
  // Parada grande demais (sem som): comprime de novo. Animada grande demais: recusa (recomprimir estraga a animação).
  if (!info.animated && !input.audio && input.webp.length > MAX_STATIC_BYTES) {
    input = { ...input, webp: (await createStaticSticker(input.webp, 'inteiro')).sticker };
  }
  const limit = input.audio ? MAX_SOUND_BYTES : info.animated ? MAX_ANIMATED_BYTES : MAX_STATIC_BYTES;
  if (input.webp.length > limit) throw new InboxError(`A figurinha tem ${Math.round(input.webp.length / 1024)} KB; o WhatsApp aceita até ${Math.round(limit / 1024)} KB.`);
  let emojis: string[] | undefined;
  try { const old = readStickerMetadata(input.webp)?.emojis; if (Array.isArray(old)) emojis = old.filter((e): e is string => typeof e === 'string'); }
  catch { /* sem metadados */ }
  const sticker = addStickerMetadata(input.webp, { packName: input.pack ?? STICKER_META.packName, publisher: input.publisher ?? STICKER_META.publisher, emojis });
  const to = await localInboxTarget();
  const started = performance.now();
  let withSound = false;
  if (input.audio) {
    try {
      const { audio, durationMs } = await normalizeStickerAudio(input.audio);
      // Figurinha parada com som: vira animada com a duração do som (a figurinha com som é sempre animada).
      const visual = info.animated ? sticker : addStickerMetadata(await stillToAnimated(input.webp, durationMs),
        { packName: input.pack ?? STICKER_META.packName, publisher: input.publisher ?? STICKER_META.publisher, emojis });
      if (visual.length > MAX_SOUND_BYTES) throw new InboxError('A figurinha com som passou de 1 MB.');
      const sent = await retryOnce(async () => { await pacer.wait(); return sendSoundSticker(socket, to, { sticker: visual, audio, durationMs: Math.max(info.durationMs, durationMs) }); }, 'Envio com som');
      soundMemory.remember(sent.id, sent.audio);
      withSound = true;
    } catch (error) {
      reportError(error, 'entrada local (som)', { silent: true });
      log.warn('entrada local', `o som não foi aceito, mando sem som · ${technicalText(error)}`);
    }
  }
  if (!withSound) await retryOnce(() => send(to, { sticker, isAnimated: info.animated, width: 512, height: 512 }), 'Envio da figurinha');
  stats.stickers++;
  log.ok('entrada local mandou uma figurinha', `${withSound ? 'com som' : 'sem som'} · ${seconds(performance.now() - started)}`);
  return { withSound, to: maskedNumber(to) };
}

const maskedNumber = (jid: string) => jid.split('@')[0]!.replace(/\d(?=\d{4})/g, '•');
const STILL_TYPE = /^image\/(png|jpe?g|bmp|tiff?|heic|heif|avif)$/;
const STILL_EXT = /\.(png|jpe?g|bmp|tiff?|heic|heif|avif)$/i;

/**
 * Arquivo arrastado na página da entrada local → figurinha: foto vira parada; GIF e vídeo viram animada, com som
 * quando o vídeo tem (até 30 s; o resto é cortado). WebP que já é figurinha vai como está.
 */
async function sendInboxFile(file: InboxFile): Promise<InboxResult> {
  try {
    if (isWebp(file.data)) {
      let info: ReturnType<typeof inspectWebp> | undefined;
      try { info = inspectWebp(file.data); } catch { /* lido abaixo pelo FFmpeg */ }
      const fits = info && info.width <= 512 && info.height <= 512 && file.data.length <= (info.animated ? MAX_ANIMATED_BYTES : MAX_STATIC_BYTES * 4);
      if (fits) return await sendInboxSticker({ webp: file.data });
      if (info && !info.animated) return await sendInboxStill(file);
    }
    if (STILL_TYPE.test(file.type) || STILL_EXT.test(file.name)) return await sendInboxStill(file);
    return await sendInboxMoving(file);
  } catch (error) {
    if (error instanceof ConversionError) throw new InboxError(error.message);
    throw error;
  }
}

async function sendInboxStill(file: InboxFile): Promise<InboxResult> {
  const started = performance.now();
  const result = await createStaticSticker(file.data, file.fit, STICKER_META);
  const to = await localInboxTarget();
  await retryOnce(() => send(to, { sticker: result.sticker, isAnimated: false, width: 512, height: 512 }), 'Envio da figurinha');
  stats.stickers++;
  log.ok('entrada local: arquivo virou figurinha', `parada · ${seconds(performance.now() - started)}`);
  return { withSound: false, to: maskedNumber(to) };
}

async function sendInboxMoving(file: InboxFile): Promise<InboxResult> {
  const started = performance.now();
  const result = await createAnimatedSticker(file.data, { fit: file.fit, withAudio: true, maxSeconds: MAX_SOUND_SECONDS, meta: STICKER_META });
  const to = await localInboxTarget();
  let withSound = false;
  let notice: string | undefined;
  if (result.audio && !result.audioSilent) {
    try {
      const sent = await retryOnce(async () => { await pacer.wait(); return sendSoundSticker(socket, to, { sticker: result.sticker, audio: result.audio!, durationMs: result.durationMs }); }, 'Envio com som');
      soundMemory.remember(sent.id, sent.audio);
      withSound = true;
    } catch (error) {
      reportError(error, 'entrada local (som)', { silent: true });
      notice = 'o WhatsApp recusou a versão com som';
    }
  } else if (result.hasAudio && result.audioSilent) notice = 'o áudio está mudo';
  if (!withSound) {
    // A versão feita para ir com som pode passar dos limites da figurinha comum (500 KB, 10 s): refaz sem som.
    const plain = result.soundOnly ? await createAnimatedSticker(file.data, { fit: file.fit, maxSeconds: MAX_SECONDS, meta: STICKER_META }) : result;
    await retryOnce(() => send(to, { sticker: plain.sticker, isAnimated: plain.animated, width: 512, height: 512 }), 'Envio da figurinha');
  }
  if (result.trimmed) notice = [notice, `usei só os primeiros ${Math.round(result.durationMs / 1000)} s`].filter(Boolean).join(' · ');
  stats.stickers++;
  log.ok('entrada local: arquivo virou figurinha', `${withSound ? 'com som' : 'sem som'} · ${seconds(performance.now() - started)}`);
  return { withSound, to: maskedNumber(to), notice };
}

// A página de QR vira estúdio quando o WhatsApp conecta. Só uma prévia fica na memória por cinco minutos.
const STUDIO_PREVIEW_MS = 5 * 60_000;
let studioLoaded: (StudioLoaded & {
  requestKey: string;
  fit: 'cortar' | 'inteiro';
  created: number;
}) | undefined;
let studioItem: {
  preview: StudioPreview;
  source: Buffer;
  start: number;
  seconds: number;
  fit: 'cortar' | 'inteiro';
  created: number;
} | undefined;
let studioPreparing = false;
let studioSending = false;

function studioRequestKey(request: StudioRequest): string {
  return JSON.stringify([request.link.trim(), request.start?.trim() ?? '', request.end?.trim() ?? '', request.mode, request.fit]);
}

function getStudioLoaded(id: string): StudioLoaded | undefined {
  if (studioLoaded && Date.now() - studioLoaded.created > STUDIO_PREVIEW_MS) studioLoaded = undefined;
  return studioLoaded?.id === id ? studioLoaded : undefined;
}

function studioPreview(id: string): StudioPreview | undefined {
  if (studioItem && Date.now() - studioItem.created > STUDIO_PREVIEW_MS) studioItem = undefined;
  return studioItem?.preview.id === id ? studioItem.preview : undefined;
}

async function studioSourceVideo(source: Buffer, start: number, seconds: number): Promise<{ video: Buffer; durationMs: number }> {
  return withTempDir(async dir => {
    const input = join(dir, 'entrada.media');
    const output = join(dir, 'trecho.mp4');
    await writeFile(input, source);
    const sourceInfo = await probe(input);
    const expected = Math.min(seconds, Math.max(0, (sourceInfo.durationSec ?? (start + seconds)) - start));
    await ffmpeg(['-loglevel', 'error', '-ss', start.toFixed(3), '-i', input, '-t', seconds.toFixed(3),
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', 'fps=24,scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '27', '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart', output], 120_000);
    const info = await probe(output);
    const durationMs = Math.round((info.durationSec ?? 0) * 1000);
    const video = await readFile(output);
    if (!info.hasVideo || durationMs < 200 || video.length < 10_000 || Math.abs(durationMs / 1000 - expected) > 2)
      throw new StudioError(`O trecho gerado não está completo (${(durationMs / 1000).toFixed(1)} s; esperado: ${expected.toFixed(1)} s). Tente outro link ou trecho.`);
    return { video, durationMs };
  });
}

async function loadStudioWork(request: StudioRequest): Promise<StudioLoaded> {
  studioLoaded = undefined;
  studioItem = undefined;
  try {
    const link = findLink(request.link.trim());
    if (!link) throw new StudioError('Cole um link do YouTube, TikTok, Instagram ou X.');
    const start = request.start ? parseTime(request.start) : (link.platform === 'youtube' ? youtubeStart(link.url) : undefined) ?? 0;
    if (start === undefined) throw new StudioError('Não entendi o início do trecho. Exemplo: 0:42.');
    const end = request.end ? parseTime(request.end) : undefined;
    if (request.end && end === undefined) throw new StudioError('Não entendi o fim do trecho. Exemplo: 1:05.');
    if (end !== undefined && end <= start) throw new StudioError('O fim precisa vir depois do início.');
    const requested = end === undefined ? undefined : end - start;
    const seconds = clipLength(request.mode === 'som' ? 'som' : 'figurinha', false, requested);
    if (seconds < 0.2) throw new StudioError('O trecho é curto demais. Use pelo menos 0,2 segundo.');
    log.info('estúdio: carregando trecho', `${link.platform} · ${start.toFixed(1)}–${(start + seconds).toFixed(1)} s`);
    const downloaded = await downloadFromLink(link, {
      maxBytes: MAX_INPUT_BYTES, clip: { start, seconds }, log: message => log.warn('link do estúdio', message),
    });
    const localStart = downloaded.startApplied ? 0 : start;
    log.info('estúdio: download concluído', `${Math.round(downloaded.buffer.length / 1024)} KB · corte na origem: ${downloaded.startApplied ? 'sim' : 'não'}`);
    const clip = await studioSourceVideo(downloaded.buffer, localStart, seconds);
    log.ok('estúdio: trecho pronto', `${(clip.durationMs / 1000).toFixed(1)} s · ${Math.round(clip.video.length / 1024)} KB`);
    const loaded = {
      id: randomBytes(16).toString('hex'), video: clip.video, durationMs: clip.durationMs,
      title: downloaded.title, notice: requested !== undefined && requested > seconds
        ? `Usei ${seconds} s: esse é o limite para esta figurinha.` : undefined,
      requestKey: studioRequestKey(request), fit: request.fit, created: Date.now(),
    };
    studioLoaded = loaded;
    return loaded;
  } catch (error) {
    log.fail('estúdio: falha ao carregar vídeo', error instanceof Error ? error.message : String(error));
    if (error instanceof ConversionError || error instanceof LinkError) throw new StudioError(error.message);
    throw error;
  }
}

async function loadStudio(request: StudioRequest): Promise<StudioLoaded> {
  if (studioPreparing || studioSending) throw new StudioError('O bot está ocupado. Aguarde um instante.', 429);
  studioPreparing = true;
  try {
    return await new Promise<StudioLoaded>((resolve, reject) => {
      const id = `estudio-video-${randomBytes(8).toString('hex')}`;
      const added = queue.add({ id, chat: 'estudio-web', person: 'estudio-web' }, async () => {
        try { resolve(await withTimeout(loadStudioWork(request), JOB_TIMEOUT_MS - 5000)); }
        catch (error) { reject(error); }
      });
      if (added.status === 'refused') reject(new StudioError('A fila está cheia. Tente de novo em instantes.', 429));
    });
  } finally { studioPreparing = false; }
}

async function prepareStudioWork(request: StudioRequest): Promise<StudioPreview> {
  studioItem = undefined;
  try {
    const loaded = request.loadedId && getStudioLoaded(request.loadedId);
    if (!loaded || !studioLoaded || studioLoaded.requestKey !== studioRequestKey(request))
      throw new StudioError('Carregue o vídeo e confira o trecho antes de preparar a figurinha.');
    // O MP4 exibido na primeira etapa já tem imagem e som alinhados no mesmo trecho.
    // Converter o arquivo bruto outra vez pode aplicar o seek em pontos diferentes para áudio e vídeo.
    const source = loaded.video;
    const start = 0;
    const seconds = loaded.durationMs / 1000;
    const { fit } = studioLoaded;
    log.info('estúdio: preparando figurinha', `${seconds.toFixed(1)} s · fonte sincronizada`);
    let result = await createAnimatedSticker(source, {
      fit: request.fit, meta: STICKER_META, withAudio: request.mode === 'som',
      startSeconds: start, maxSeconds: seconds,
    });
    const audio = request.mode === 'som' && result.audio && !result.audioSilent ? result.audio : undefined;
    if (!audio && result.soundOnly) result = await createAnimatedSticker(source, {
      fit, meta: STICKER_META, startSeconds: start, maxSeconds: MAX_SECONDS,
    });
    const notice = request.mode === 'som' && !audio ? 'Esse trecho saiu sem áudio utilizável.' : loaded.notice;
    const video = (await stickerToVideo(result.sticker, { audio })).video;
    log.ok('estúdio: figurinha pronta', `${(result.durationMs / 1000).toFixed(1)} s de imagem · ${audio ? 'com áudio' : 'sem áudio'}`);
    const preview: StudioPreview = {
      id: randomBytes(16).toString('hex'), sticker: result.sticker, audio, video,
      durationMs: result.durationMs, title: loaded.title, notice,
    };
    studioItem = { preview, source, start, seconds, fit, created: Date.now() };
    return preview;
  } catch (error) {
    if (error instanceof ConversionError || error instanceof LinkError) throw new StudioError(error.message);
    throw error;
  }
}

async function prepareStudio(request: StudioRequest): Promise<StudioPreview> {
  if (studioPreparing || studioSending) throw new StudioError('Já estou preparando uma prévia. Aguarde.', 429);
  studioPreparing = true;
  try {
    return await new Promise<StudioPreview>((resolve, reject) => {
      const id = `estudio-${randomBytes(8).toString('hex')}`;
      const added = queue.add({ id, chat: 'estudio-web', person: 'estudio-web' }, async () => {
        try { resolve(await withTimeout(prepareStudioWork(request), JOB_TIMEOUT_MS - 5000)); }
        catch (error) { reject(error); }
      });
      if (added.status === 'refused') reject(new StudioError('A fila está cheia. Tente de novo em instantes.', 429));
    });
  } finally { studioPreparing = false; }
}

async function studioDestination(request: StudioSendRequest): Promise<string> {
  if (request.kind === 'own') return jidNormalizedUser(socket.user?.id ?? '');
  if (request.kind === 'group') {
    const matches = (await allGroups()).some(group => group.id === request.target);
    if (!matches) throw new StudioError('Esse grupo não está na lista do bot. Atualize a página.');
    return request.target!;
  }
  const digits = (request.target ?? '').replace(/\D/g, '');
  if (!/^\d{8,15}$/.test(digits)) throw new StudioError('Digite o número com DDI e DDD, só dígitos.');
  const found = (await socket.onWhatsApp(...phoneVariants(digits)))?.find(item => item.exists);
  if (!found) throw new StudioError('Não achei esse número no WhatsApp.');
  return found.jid;
}

async function sendStudio(request: StudioSendRequest): Promise<{ withSound: boolean; to: string; notice?: string }> {
  if (studioSending || studioPreparing) throw new StudioError('O bot está ocupado. Tente de novo em instantes.', 429);
  const preview = studioPreview(request.id);
  const item = studioItem;
  if (!preview || !item) throw new StudioError('A prévia venceu. Prepare a figurinha de novo.', 404);
  studioSending = true;
  try {
    const to = await studioDestination(request);
    let withSound = false;
    let notice: string | undefined;
    if (preview.audio) {
      try {
        const sent = await retryOnce(async () => {
          await pacer.wait();
          return sendSoundSticker(socket, to, {
            sticker: preview.sticker, audio: preview.audio!, durationMs: preview.durationMs,
          });
        }, 'Envio do estúdio com som');
        soundMemory.remember(sent.id, sent.audio);
        withSound = true;
      } catch (error) {
        reportError(error, 'estúdio web (som)', { silent: true });
        notice = 'O WhatsApp recusou o som; mandei a figurinha sem som.';
      }
    }
    if (!withSound) {
      const needsPlain = preview.sticker.length > MAX_ANIMATED_BYTES || preview.durationMs > MAX_SECONDS * 1000;
      const plain = needsPlain ? await createAnimatedSticker(item.source, {
        fit: item.fit, meta: STICKER_META, startSeconds: item.start, maxSeconds: MAX_SECONDS,
      }) : undefined;
      await retryOnce(() => send(to, {
        sticker: plain?.sticker ?? preview.sticker, isAnimated: true, width: 512, height: 512,
      }), 'Envio do estúdio');
    }
    studioItem = undefined;
    stats.stickers++;
    log.ok('estúdio web enviou figurinha', withSound ? 'com som' : 'sem som');
    return { withSound, to: request.kind === 'group' ? 'grupo' : 'conversa', notice };
  } finally { studioSending = false; }
}

function startInbox(): void {
  if (!LOCAL_INBOX) return;
  inboxToken = loadOrCreateToken(DATA_DIR);
  const server = startLocalInbox({
    port: LOCAL_INBOX_PORT, token: inboxToken, online: () => online, handle: sendInboxSticker,
    handleFile: sendInboxFile, maxFileBytes: MAX_INPUT_BYTES,
    onError: error => { reportError(error, 'entrada local'); },
  });
  server.on('error', error => log.warn(`a entrada local (porta ${LOCAL_INBOX_PORT}) não abriu`, `${error.message} · mude LOCAL_INBOX_PORT no .env`));
  server.on('listening', () => log.info('mandar figurinhas do computador', `abra http://localhost:${LOCAL_INBOX_PORT}`));
}

/** "entrada" na janela: a página para arrastar arquivos, e o endereço e a senha para extensões e programas. */
function localInboxText(): string {
  if (!LOCAL_INBOX) return 'Entrada local desligada. Para ligar: LOCAL_INBOX=true no .env e abra o bot de novo.';
  return [
    row('Página', `http://localhost:${LOCAL_INBOX_PORT}  (arraste fotos, vídeos e figurinhas)`),
    row('Endereço', `http://127.0.0.1:${LOCAL_INBOX_PORT}  (para extensões e programas)`),
    row('Senha', inboxToken),
    row('Manda para', LOCAL_INBOX_TO ? `o número do LOCAL_INBOX_TO/ADMIN_NUMBERS (${LOCAL_INBOX_TO.slice(0, 4)}…)` : 'o próprio número do bot'),
    '',
    'A página não pede senha (só abre neste computador). Extensões e programas usam o endereço e a senha.',
    'Não passe a senha para ninguém.',
  ].join('\n');
}

/** Mostra o QR de vinculação: na janela e na página local. */
function showQr(qr: string): void {
  setQr(qr);
  startQrPage(QR_PORT, { open: process.env.ABRIR_QR === 'true' });
  // Tela limpa a cada QR novo (ele muda a cada ~20 s): só o cabeçalho, a instrução e o QR.
  qrShown = true;
  header(VERSION);
  lines(`${paint.bold('Conecte o WhatsApp do bot')}\n` +
    `No celular: Configurações › Aparelhos conectados › Conectar um aparelho\n` +
    `e escaneie o QR abaixo. Página web: ${qrPageUrl(QR_PORT)}\n`);
  qrcode.generate(qr, { small: true }, code => {
    lines(code);
    lines(`Página web: ${qrPageUrl(QR_PORT)}\n`);
  });
}

async function connect(): Promise<void> {
  await mkdir(AUTH_DIR, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version, fromWhatsApp } = await whatsAppVersion();
  if (DEBUG) log.debug(`versão do WhatsApp Web ${version.join('.')} (${fromWhatsApp ? 'perguntada ao WhatsApp' : 'reserva: não deu para perguntar'})`);
  const current = makeWASocket({ version, auth: state, logger, markOnlineOnConnect: false, syncFullHistory: false });
  socket = current;
  current.ev.on('creds.update', () => { saveCreds().catch(error => logError('não consegui salvar a sessão do WhatsApp', error, technicalText(error))); });
  current.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (PAIRING_NUMBER) void showPairingCode(current).then(shown => { if (!shown && socket === current) showQr(qr); });
      else showQr(qr);
    }
    if (connection === 'open') {
      reconnectAttempt = 0;
      tooOldInARow = 0;
      markConnected();
      online = true;
      if (connectedOnce) log.ok('conectado de novo');
      else {
        connectedOnce = true;
        if (qrShown) header(VERSION); // tira o QR da tela
        showOnline();
      }
      scheduleUpdates();
      listenTerminal();
      resumePending();
      void adoptGroups();
    }
    if (connection === 'close' && !stopping && socket === current) {
      const status = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
      // Problemas que reabrir não resolve: registra e sai com código 1 (o inicializador não reabre).
      const fatal = status === DisconnectReason.loggedOut
        ? { code: 'SESSAO-DESCONECTADA', text: `O celular desconectou o bot. Apague a pasta "${AUTH_DIR}" e rode de novo para gerar outro QR.` }
        : status === DisconnectReason.connectionReplaced
          ? { code: 'SESSAO-DUPLICADA', text: 'Outra cópia do bot abriu esta mesma sessão. Feche a outra antes de rodar esta.' }
          : status === DisconnectReason.forbidden
            ? { code: 'NUMERO-BLOQUEADO', text: 'O WhatsApp recusou a conexão (403). O número pode ter sido bloqueado.' }
            : status === CLIENT_TOO_OLD && ++tooOldInARow >= 3
              ? { code: 'WHATSAPP-VERSAO', text: 'O WhatsApp recusou a versão do bot (405) três vezes. Confira a internet e abra o bot de novo: ele procura atualização ao abrir.' }
              : undefined;
      if (fatal) {
        const entry = errorLog.record(lastDisconnect?.error ?? new Error(fatal.text), 'conexão', { status }, { code: fatal.code });
        detachPrompt();
        logError(fatal.text, undefined, `erro ${fatal.code} · ref ${entry.ref}`);
        process.exit(1);
      }
      // Versão velha: pergunta a atual de novo antes de reconectar.
      if (status === CLIENT_TOO_OLD) forgetWhatsAppVersion();
      else tooOldInARow = 0;
      const delay = status === DisconnectReason.restartRequired ? 500 : Math.min(60_000, 1000 * 2 ** Math.min(reconnectAttempt++, 6));
      online = false;
      // "restartRequired" é a troca normal de conexão logo depois de escanear o QR: não é queda.
      if (status === CLIENT_TOO_OLD)
        log.warn(`o WhatsApp recusou a versão do bot (405) · tentando com a versão atual em ${seconds(delay)}`);
      else if (status !== DisconnectReason.restartRequired)
        log.warn(`conexão caiu · tentando de novo em ${seconds(delay)}`,
          reconnectAttempt > 3 ? 'confira a internet; o que chegar nesse tempo será respondido quando voltar' : undefined);
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => { connect().catch(error => logError('falha ao reconectar', error, technicalText(error))); }, delay);
    }
  });
  // Grupos: o bot entrou num grupo novo (alguém o adicionou, ou !entrar), mudou nome/adms, ou saiu.
  current.ev.on('groups.upsert', metas => {
    for (const meta of metas) {
      groupCache.set(meta.id, { meta, at: Date.now() });
      if (groups.ensure(meta.id)) log.info(`entrei no grupo ${plainName(meta.subject) || 'sem nome'}`, `${groups.get(meta.id).state} · mande !grupos no privado do bot para ver`);
    }
  });
  current.ev.on('groups.update', updates => { for (const update of updates) if (update.id) groupCache.delete(update.id); });
  current.ev.on('group-participants.update', ({ id, participants, action }) => {
    groupCache.delete(id);
    const me = [current.user?.id, current.user?.lid].filter(Boolean).map(jid => jid!.replace(/:\d+@/, '@'));
    if (action === 'remove' && participants.some(p => me.includes(p.id) || (!!p.phoneNumber && me.includes(p.phoneNumber)))) {
      groups.forget(id);
      log.info('saí de um grupo', 'fui removido ou saí');
    }
  });
  current.ev.on('messages.upsert', ({ messages, type }) => {
    for (const message of messages) {
      if (DEBUG) logArrival(type, message);
      // Figurinha com som que passou por aqui: lembra o som dela (para um !video depois).
      const sound = stickerAudio(normalizeMessageContent(message.message)?.stickerMessage);
      if (sound) soundMemory.remember(message.key.id, sound);
      if (type !== 'notify' && type !== 'append') continue;
      // Voto numa enquete do bot (painéis): é um "clique".
      if (normalizeMessageContent(message.message)?.pollUpdateMessage) {
        handlePollVote(message).catch(error => reportError(error, 'enquete'));
        continue;
      }
      onMessage(message).catch(error => reportError(error, 'ler mensagem'));
    }
  });
}

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  detachPrompt();
  log.info(queue.size ? 'desligando · terminando o que está em andamento (até 15 s)...' : 'desligando...');
  clearTimeout(reconnectTimer);
  await Promise.race([queue.idle(), wait(15_000)]);
  socket?.end(undefined);
  soundMemory.flush();
  log.ok(signal === 'SIGTERM' ? 'bot desligado' : 'bot desligado · até logo!');
  process.exit(0);
}

process.on('SIGINT', () => { void shutdown('SIGINT'); });
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
// Erro solto numa promessa: registra e segue. Exceção não tratada: o estado pode estar quebrado, então registra
// e sai com o código de queda; o inicializador reabre o bot e os pedidos salvos em dados/ são retomados.
process.on('unhandledRejection', error => { reportError(error, 'processo (promessa sem tratamento)'); });
process.on('uncaughtException', error => {
  const entry = errorLog.record(error, 'processo (queda)');
  soundMemory.flush();
  detachPrompt();
  logError(`o bot caiu  ${entry.code} · ref ${entry.ref}`, error, technicalText(error));
  process.exit(EXIT_CRASH);
});

// ---------------------------------------------------------------- abertura

let connectedOnce = false;
let qrShown = false;
let online = false;
const VERSION = installedVersion();

/** Aviso no topo quando o inicializador reabriu o bot (depois de atualizar ou de uma queda). */
function reopenNote(): string | undefined {
  if (process.env.BOT_REOPENED === 'atualizacao') return paint.cyan('↑ atualizado agora');
  if (process.env.BOT_REOPENED === 'queda') {
    const last = errorLog.list(1)[0];
    return paint.yellow(`↻ reaberto depois de uma queda${last ? ` · digite erros ${last.ref} para ver o motivo` : ''}`);
  }
  return undefined;
}

header(VERSION, reopenNote());
const [problems, FFMPEG_VERSION] = await Promise.all([checkTools(), ffmpegVersion()]);
for (const warning of allowedNumberWarnings(ALLOWED_LIST)) log.warn('ALLOWED_NUMBERS', warning);
if (!groups.isDefault) log.info('onde respondo', `${groups.summary()} · mande !grupos no privado do bot para ver`);
if (problems.length) {
  log.fail('o bot não pode começar');
  lines(`${problems.map(p => `  - ${p}`).join('\n')}\n\n  Instale um FFmpeg completo:\n` +
    '  Windows: winget install Gyan.FFmpeg · Linux: sudo apt install ffmpeg · macOS: brew install ffmpeg');
  process.exit(1);
}
status(false, 'conectando...');
setQrStudio({
  online: () => online,
  load: loadStudio,
  getLoaded: getStudioLoaded,
  prepare: prepareStudio,
  getPreview: studioPreview,
  targets: async () => (await allGroups()).map(group => ({ id: group.id, name: plainName(group.subject) || 'grupo' })),
  send: sendStudio,
  onError: error => { reportError(error, 'estúdio web', { silent: true }); },
});
startQrPage(QR_PORT);
startInbox();
// Figurinha com som recebida: lê o áudio antes que o Baileys o descarte (necessário para o !video).
installSoundStickerDecoder();
savedJobs = pending.load();
for (const job of savedJobs) handled.add(job.id); // se o WhatsApp entregar a mesma mensagem de novo, não faz duas vezes
await updateAtStartup();
await connect();
