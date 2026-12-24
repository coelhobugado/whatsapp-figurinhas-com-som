import { normalizeMessageContent, type proto, type WAMessage } from '@whiskeysockets/baileys';
import { DEFAULT_SECONDS, MAX_INPUT_BYTES, MAX_SECONDS, MAX_SOUND_SECONDS, type FitMode } from './convert.js';
import { findLink, type FoundLink } from './link-download.js';
import { stickerAudio } from './sound-sticker.js';
import { splitStickerText, type StickerText } from './sticker-text.js';

export type Command = 'som' | 'figurinha' | 'video' | 'foto' | 'imgSom' | 'vidSom' | 'roubar' | 'texto' | 'salvar' | 'salva'
  | 'apagar' | 'colecao' | 'ajuda' | 'atualizar' | 'erros' | GroupOwnerCommand | GroupAdminCommand;
/** Só quem cuida do bot: entrar e sair de grupos, ver todos, conversas privadas. */
export type GroupOwnerCommand = 'entrar' | 'sair' | 'grupos' | 'privado' | 'dono';
/** Adms do grupo (dentro dele) e quem cuida do bot (também do privado, pelo número da lista). */
export type GroupAdminCommand = 'painel' | 'silenciar' | 'ativar' | 'soadm' | 'auto' | 'pacote';
export const GROUP_OWNER_COMMANDS: readonly Command[] = ['entrar', 'sair', 'grupos', 'privado', 'dono'];
export const GROUP_ADMIN_COMMANDS: readonly Command[] = ['painel', 'silenciar', 'ativar', 'soadm', 'auto', 'pacote'];
/** Comandos que fazem figurinha ou mexem numa (passam pela fila). */
export type MediaCommand = 'som' | 'figurinha' | 'video' | 'foto' | 'imgSom' | 'vidSom' | 'roubar' | 'texto' | 'salvar' | 'salva';

const ALIASES: Record<string, Command> = {
  '!som': 'som', '!fs': 'som', '!figsom': 'som',
  '!fig': 'figurinha', '!figurinha': 'figurinha', '!f': 'figurinha', '!s': 'figurinha',
  '!video': 'video', '!vídeo': 'video', '!mp4': 'video', '!v': 'video',
  '!foto': 'foto', '!img': 'foto', '!imagem': 'foto', '!toimg': 'foto',
  '!img+som': 'imgSom', '!vid+som': 'vidSom',
  '!roubar': 'roubar', '!renomear': 'roubar', '!take': 'roubar', '!rename': 'roubar', '!steal': 'roubar',
  '!texto': 'texto', '!txt': 'texto',
  // 'salva' (chamar uma figurinha guardada pelo nome dela) não tem apelido: veja calledName em collection.ts.
  '!salvar': 'salvar', '!guardar': 'salvar', '!save': 'salvar', '!apagar': 'apagar',
  '!colecao': 'colecao', '!coleção': 'colecao', '!salvas': 'colecao',
  '!ajuda': 'ajuda', '!help': 'ajuda', '!comandos': 'ajuda', '!menu': 'ajuda',
  '!dono': 'dono', '!owner': 'dono',
  '!atualizar': 'atualizar', '!update': 'atualizar',
  '!erros': 'erros', '!erro': 'erros', '!logs': 'erros',
  '!entrar': 'entrar', '!join': 'entrar',
  '!sair': 'sair', '!leave': 'sair',
  '!grupos': 'grupos',
  '!privado': 'privado',
  '!painel': 'painel', '!config': 'painel', '!configuracoes': 'painel', '!configurações': 'painel',
  '!silenciar': 'silenciar', '!bloquear': 'silenciar', '!mutar': 'silenciar', '!desligar': 'silenciar',
  '!ativar': 'ativar', '!liberar': 'ativar', '!desmutar': 'ativar', '!ligar': 'ativar',
  '!soadm': 'soadm', '!soadms': 'soadm', '!onlyadmins': 'soadm',
  '!auto': 'auto', '!autofig': 'auto', '!autofigurinha': 'auto',
  '!pacote': 'pacote', '!nomepacote': 'pacote',
};

/**
 * Menu do !ajuda, no formato do WhatsApp: *negrito*, _itálico_, `código` e "> " para citação.
 * Curto e em blocos, para dar para bater o olho no celular.
 */
export const HELP_TEXT = [
  '🔊 *FIGURINHAS COM SOM*',
  '',
  '🎬 `!som` → vídeo ou GIF vira figurinha *com som*',
  '🖼️ `!fig` → foto, vídeo ou GIF vira figurinha',
  '🔁 `!video` · `!foto` → figurinha vira vídeo ou foto',
  '💬 `!texto Bom dia` → figurinha com texto',
  '💾 `!salvar risada` → guarda a figurinha; depois é só mandar `!risada`',
  '✏️ `!roubar Nome` → muda o nome de uma figurinha',
  '_Mande com a legenda, ou responda à mídia com o comando._',
  '',
  '📖 *Mais:* `!ajuda audio` · `!ajuda texto` · `!ajuda salvar` · `!ajuda link` · `!ajuda trecho` · `!ajuda limites`',
].join('\n');

/** Linha a mais no menu para os adms do grupo. */
export const GROUP_ADMIN_MENU_LINE = '👑 *Adm do grupo:* `!painel` configura o bot aqui';
/** Linha a mais no menu para quem cuida do bot. */
export const OWNER_MENU_LINE = '🛠️ *Dono:* `!dono` (painel) · `!ajuda dono` (todos os comandos)';

/** Parte da ajuda que só aparece para quem cuida do bot (o próprio número do bot e o `ADMIN_NUMBERS`). */
export const ADMIN_HELP_TEXT = [
  '🛠️ *COMANDOS DO DONO*',
  '`!dono` → painel: como o bot está, com atalhos',
  '`!atualizar` → procura e instala a versão nova · `!atualizar off`/`on` → automática',
  '`!erros` → últimos erros · `!erros a1b2c3` → detalhes de um',
  '',
  '*GRUPOS* 👥',
  '`!entrar https://chat.whatsapp.com/...` → entro no grupo',
  '`!grupos` → todos os grupos em que estou, com atalhos',
  '`!painel 3` · `!silenciar 3` · `!ativar 3` · `!sair 3` → o grupo 3 da lista',
  '`!silenciar todos` / `!ativar todos`',
  '`!grupos novos silenciados` / `ativos` → como começam os grupos novos',
  '`!grupos dono responde` / `calado` → nos grupos silenciados, atendo você ou não',
  '`!privado off` / `on` → conversas privadas',
].join('\n');

/** Comandos de texto dos adms do grupo (o !painel faz o mesmo tocando nas opções). */
export const GROUP_ADMIN_HELP_TEXT = [
  '👑 *PARA OS ADMS DO GRUPO*',
  '`!painel` → painel do grupo: toque nas opções da enquete',
  '`!silenciar` / `!ativar` → calo ou volto a responder aqui',
  '`!soadm on` / `off` → só os adms usam o bot aqui',
  '`!auto on` / `off` → toda foto, GIF ou vídeo curto vira figurinha',
  '`!pacote Nome | Autor` → nome das figurinhas feitas aqui · `!pacote padrão` volta ao normal',
].join('\n');

/** Tópicos do "!ajuda <tópico>": os detalhes que não cabem no menu curto. */
const HELP_TOPICS: Record<string, string> = {
  link: [
    '🔗 *DIRETO DO LINK*',
    '`!som https://youtu.be/...` → figurinha com som',
    '`!fig https://www.tiktok.com/...` → figurinha comum',
    '_Funciona com YouTube, TikTok, Instagram e X (Twitter). Também dá para responder a uma mensagem com o link._',
    '_De link, sem dizer o fim do trecho, saem 10 s. Link do YouTube com ?t= já começa no ponto certo._',
    '',
    '`!img+som <link>` ou `!vid+som <link>` → responda a uma foto ou vídeo; o link fornece o áudio.',
    '_Sem trecho, `!vid+som` usa 10 s e `!img+som` até 30 s. Com intervalo escolhido, ambos usam até 30 s._',
  ].join('\n'),
  audio: [
    '🎙️ *ÁUDIO DA CONVERSA COMO SOM*',
    '*Com uma foto ou vídeo da galeria:* responda ao áudio mandando a foto com a legenda `!som`.',
    '*Com uma foto que já está na conversa:* responda ao áudio com `!som` e depois responda à foto com `!som`.',
    '_Usa até 30 s. Para escolher o pedaço do áudio: `!som 0:05-0:12`._',
  ].join('\n'),
  texto: [
    '💬 *TEXTO NA FIGURINHA*',
    'Na legenda da foto, vídeo ou GIF, ou respondendo a um deles (ou a uma figurinha parada):',
    '`!texto Bom dia` → embaixo',
    '`!texto Quando chega | sexta-feira` → em cima e embaixo',
    '`!som "Bom dia"` → com som: ponha o texto entre aspas',
    '_Emoji não entra no texto._',
  ].join('\n'),
  salvar: [
    '💾 *COLEÇÃO DESTA CONVERSA*',
    'Responda a uma figurinha com `!salvar risada`. Depois, qualquer pessoa daqui manda `!risada` e eu mando a figurinha, com o som.',
    '`!colecao` → todas as salvas aqui',
    '`!apagar risada` → quem salvou, os adms do grupo ou o dono podem apagar',
  ].join('\n'),
  trecho: [
    '✂️ *ESCOLHA O TRECHO*',
    '`!som 0:42` → começa em 0:42',
    '`!som 0:42-1:05` → só esse pedaço (até 30 s com som, 10 s sem som)',
    '_Vale para vídeo enviado e para link. Formatos: 42 · 42s · 0:42 · 1:02:03._',
    '',
    '🔲 *IMAGEM INTEIRA*',
    '`!som inteiro` ou `!fig inteiro` → não corta as bordas',
  ].join('\n'),
  video: [
    '🔁 *FIGURINHA → VÍDEO OU FOTO*',
    'Responda a uma figurinha com:',
    '`!video` → vídeo (com o som, se for figurinha com som)',
    '`!foto` → foto',
    '_Fundo branco; para preto, use_ `!video preto` _ou_ `!foto preto`.',
  ].join('\n'),
  imgsom: [
    '🔗 *MÍDIA RESPONDIDA + ÁUDIO DO LINK*',
    'Responda a uma foto com `!img+som <link>` ou a um vídeo com `!vid+som <link>`.',
    'Sem trecho, o vídeo usa 10 s e a foto até 30 s, desde o começo (ou do `?t=` do YouTube).',
    'Com intervalo escolhido, ambos usam até 30 s.',
    '_Para escolher: `!img+som 0:42-0:52 <link>`._',
  ].join('\n'),
  limites: [
    '📏 *LIMITES*',
    '⏱️ com som até 30 s · sem som até 10 s · 📦 arquivo até 16 MB',
    '',
    '*O QUE AS REAÇÕES QUEREM DIZER*',
    '🕒 na fila · ⏳ fazendo · 🔊 com som · ✅ pronta · ❌ deu erro',
  ].join('\n'),
  painel: GROUP_ADMIN_HELP_TEXT,
  dono: ADMIN_HELP_TEXT,
};
const TOPIC_ALIASES: Record<string, string> = {
  links: 'link', youtube: 'link', tiktok: 'link', instagram: 'link', x: 'link', twitter: 'link',
  vidsom: 'imgsom', 'imagem-som': 'imgsom', 'video-som': 'imgsom',
  tempo: 'trecho', corte: 'trecho', inteiro: 'trecho',
  vídeo: 'video', foto: 'video', mp4: 'video',
  áudio: 'audio', voz: 'audio', som: 'audio', txt: 'texto', legenda: 'texto',
  colecao: 'salvar', coleção: 'salvar', salvas: 'salvar', apagar: 'salvar', guardar: 'salvar',
  limite: 'limites', reações: 'limites', reacoes: 'limites',
  adm: 'painel', adms: 'painel', grupo: 'painel', grupos: 'painel',
  roubar: 'roubar', renomear: 'roubar',
};

/**
 * Texto do "!ajuda": sem tópico, o menu curto (com a linha do !painel para adms e a do !dono para o dono);
 * com tópico ("!ajuda trecho"), os detalhes dele. "!ajuda dono" só para o dono.
 */
export function helpText(text: string, who: { owner: boolean; groupAdmin: boolean }): string {
  const asked = commandArgument(text)?.toLowerCase();
  const topic = asked ? TOPIC_ALIASES[asked] ?? asked : undefined;
  if (topic === 'roubar') return STEAL_HELP;
  if (topic && HELP_TOPICS[topic] && (topic !== 'dono' || who.owner)) return HELP_TOPICS[topic]!;
  return [HELP_TEXT, who.groupAdmin || who.owner ? GROUP_ADMIN_MENU_LINE : '', who.owner ? OWNER_MENU_LINE : ''].filter(Boolean).join('\n');
}

/** Explicação do !roubar, para quando usarem errado (sem responder a uma figurinha, ou sem o nome). */
export const STEAL_HELP = [
  '✏️ *Como renomear uma figurinha*',
  '*Responda à figurinha* com o comando e o novo nome:',
  '`!roubar Nome do pacote | Seu nome`',
  '',
  'Exemplos:',
  '`!roubar Minhas figurinhas | Ana`',
  '`!roubar Figurinhas do grupo` _(só o nome do pacote)_',
  '',
  '_Para responder: segure a figurinha (no computador, clique com o botão direito) e toque em Responder._',
].join('\n');

/** Nome do pacote e autor no máximo deste tamanho (o WhatsApp corta nomes longos de qualquer jeito). */
export const MAX_STICKER_NAME = 60;

/** "!roubar Meu pacote | Ana" → { pack: 'Meu pacote', author: 'Ana' }. Sem nome do pacote → undefined. */
export function parseStealArgs(text: string): { pack: string; author?: string } | undefined {
  const rest = text.trim().replace(/^\S+\s*/, '');
  const clean = (value: string | undefined) => (value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_STICKER_NAME).trim();
  const [packPart, ...authorParts] = rest.split('|');
  const pack = clean(packPart), author = clean(authorParts.join('|'));
  if (!pack) return undefined;
  return author ? { pack, author } : { pack };
}

/** Texto depois do comando ("!erros a1b2c3" → "a1b2c3"), ou undefined. */
export function commandArgument(text: string): string | undefined {
  return text.trim().split(/\s+/)[1];
}

export type UpdateAction = 'agora' | 'ligar' | 'desligar';

/** "!atualizar" → agora; "!atualizar off/desligar" → desligar; "!atualizar on/ligar" → ligar. */
export function parseUpdateAction(text: string): UpdateAction | undefined {
  const arg = commandArgument(text);
  if (!arg) return 'agora';
  const on = parseOnOff(arg);
  return on === undefined ? undefined : on ? 'ligar' : 'desligar';
}

/** "on"/"ligar"/"sim" → true; "off"/"desligar"/"não" → false; outra coisa → undefined. */
export function parseOnOff(arg: string | undefined): boolean | undefined {
  const value = arg?.toLowerCase();
  if (!value) return undefined;
  if (['off', 'desligar', 'desativar', 'nao', 'não', 'false'].includes(value)) return false;
  if (['on', 'ligar', 'ativar', 'sim', 'true'].includes(value)) return true;
  return undefined;
}

/**
 * Quantos segundos usar no pedido.
 * - `!som` num vídeo ENVIADO, sem dizer o fim: o vídeo inteiro, até 30 s (quem manda um vídeo de 13 s quer os 13 s).
 * - `!som <link>` sem dizer o fim: 10 s (vídeo de link costuma ter minutos).
 * - Com o fim do trecho (`0:42-1:05`): o pedido, até 30 s com som.
 * - `!fig`: sempre até 10 s (limite da figurinha sem som).
 */
export function clipLength(command: 'som' | 'figurinha', uploaded: boolean, asked?: number): number {
  if (command !== 'som') return Math.min(MAX_SECONDS, asked ?? DEFAULT_SECONDS);
  return Math.min(MAX_SOUND_SECONDS, asked ?? (uploaded ? MAX_SOUND_SECONDS : DEFAULT_SECONDS));
}

/** Duração do áudio de link usado com a mídia respondida. Vídeo sem trecho: 10 s; foto: até 30 s. */
export function linkedAudioClipLength(command: 'imgSom' | 'vidSom', asked?: number): number {
  return Math.min(MAX_SOUND_SECONDS, asked ?? (command === 'vidSom' ? DEFAULT_SECONDS : MAX_SOUND_SECONDS));
}

/** Abaixo disso (quadros por segundo) a animação parece travada. */
export const CHOPPY_FPS = 6;

/**
 * Dica quando a figurinha saiu travada só porque é longa: para caber no limite (1 MB com som), o bot tirou quadros.
 * Não avisa se o vídeo já tinha poucos quadros ou se o trecho já é curto: aí um trecho menor não ajudaria.
 */
export function choppyNotice(
  result: { fps?: number; sourceFps?: number; startSeconds?: number; clipSeconds?: number }, startOffset = 0,
  command = '!som', after = '',
): string | undefined {
  const { fps, sourceFps, clipSeconds } = result;
  if (!fps || !clipSeconds || fps > CHOPPY_FPS || (sourceFps ?? Infinity) <= fps || clipSeconds <= DEFAULT_SECONDS + 0.5) return undefined;
  const start = startOffset + (result.startSeconds ?? 0);
  return `Ficou meio travada (${fps} quadros por segundo) porque é longa: para caber no limite do WhatsApp, tirei quadros. ` +
    `Para ficar mais fluida, use um trecho menor, por exemplo *${command} ${formatTime(start)}-${formatTime(start + DEFAULT_SECONDS)}${after ? ` ${after}` : ''}*.`;
}

const QUOTED_TEXT = /["“”„«»]([^"“”„«»]*)["“”„«»]/g;

/** Tira o que está entre aspas (o texto da figurinha), para um "0:42" ou "inteiro" escrito nele não virar opção. */
export const withoutStickerText = (text: string) => text.replace(QUOTED_TEXT, ' ');

/**
 * Texto para escrever na figurinha. No `!texto`, tudo depois do comando (menos links); nos outros, só o que estiver
 * entre aspas: `!som 0:42 "cima | baixo"`.
 */
export function parseStickerText(command: Command, text: string): StickerText | undefined {
  if (command !== 'texto') return splitStickerText([...text.matchAll(QUOTED_TEXT)].map(m => m[1]).join(' '));
  return splitStickerText(text.trim().replace(/^\S+/, '').replace(/https?:\/\/\S+/gi, ' ').replace(/["“”„«»]/g, ''));
}

/**
 * Junta o que foi dito nos dois passos do `!som` com áudio da conversa: vale o da segunda mensagem, e a primeira
 * completa o que faltar (trecho, texto entre aspas, "inteiro").
 */
export function mergeSoundOptions(text: string, earlier: string): string {
  const options = withoutStickerText(earlier).trim().split(/\s+/).slice(1).filter(t => !(parseClip(text) && /^\d/.test(t)));
  const quoted = parseStickerText('som', text) ? [] : earlier.match(QUOTED_TEXT) ?? [];
  return [text, ...options, ...quoted].join(' ');
}

/** Trecho escolhido do vídeo, em segundos. */
export type Clip = { start: number; seconds?: number };

/** "42", "42s", "0:42", "1:02:03", "0:42.5" → segundos. */
export function parseTime(token: string): number | undefined {
  const t = token.trim().toLowerCase();
  if (/^\d+(?:[.,]\d+)?s?$/.test(t)) return Number(t.replace(/s$/, '').replace(',', '.'));
  if (!/^\d{1,2}(?::\d{1,2}){1,2}(?:[.,]\d+)?$/.test(t)) return undefined;
  const parts = t.replace(',', '.').split(':').map(Number);
  if (parts.slice(1).some(p => p >= 60)) return undefined;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

export function formatTime(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * Lê o trecho pedido depois do comando: "0:42" (início) ou "0:42-0:47" (início e fim).
 * Ignora links e o "inteiro". Devolve uma mensagem de erro se o tempo estiver errado.
 */
export function parseClip(text: string, command = '!som'): Clip | { error: string } | undefined {
  const tokens = withoutStickerText(text).split(/\s+/).slice(1).filter(t => t && !/^https?:\/\//i.test(t) && !/^!?inteiro$/i.test(t));
  const timeLike = tokens.find(t => /^\d[\d:.,s]*(?:-\d[\d:.,s]*)?$/i.test(t));
  if (!timeLike) return undefined;
  const [from, to] = timeLike.split('-');
  const start = parseTime(from!);
  if (start === undefined) return { error: `Não entendi o tempo "${timeLike}". Use assim: *${command} 0:42* ou *${command} 0:42-0:47*.` };
  if (to === undefined) return { start };
  const end = parseTime(to);
  if (end === undefined || end <= start) return { error: `O fim do trecho precisa vir depois do começo. Ex.: *${command} 0:42-0:47*.` };
  return { start, seconds: end - start };
}

/**
 * O número parece brasileiro escrito sem o 55 (DDD + celular com 9, ou DDD + fixo)?
 * É um palpite: um número estrangeiro sem o código do país pode ter o mesmo formato
 * (ex.: Rússia 7 999…, EUA sem o 1). Por isso o bot avisa ao iniciar quando usa esse palpite.
 */
export function assumedBrazilian(raw: string): boolean {
  const d = raw.replace(/\D/g, '');
  return (d.length === 11 && d[2] === '9') || (d.length === 10 && /^[1-9]{2}[2-9]/.test(d));
}

/** Avisos para mostrar ao iniciar: números que o bot vai tratar como brasileiros sem o 55. */
export function allowedNumberWarnings(entries: string[]): string[] {
  return entries.filter(assumedBrazilian).map(entry => {
    const d = entry.replace(/\D/g, '');
    return `Considerei ${d} um número brasileiro (+55 ${d.slice(0, 2)} ${d.slice(2)}). ` +
      'Se for de outro país, escreva com o código do país (ex.: 1 para EUA, 7 para Rússia).';
  });
}

/**
 * Formas aceitas de um número do `ALLOWED_NUMBERS`. Brasil: completa o 55 quando falta (DDD + número)
 * e aceita o celular com e sem o 9 da frente, porque o WhatsApp guarda muitos números antigos sem ele.
 */
export function phoneVariants(raw: string): string[] {
  const original = raw.replace(/\D/g, '');
  if (!original) return [];
  const digits = assumedBrazilian(original) ? `55${original}` : original;
  const variants = new Set([digits, original]);
  if (digits.startsWith('55')) {
    const ddd = digits.slice(2, 4), local = digits.slice(4);
    if (local.length === 9 && local.startsWith('9')) variants.add(`55${ddd}${local.slice(1)}`);
    if (local.length === 8 && /^[6-9]/.test(local)) variants.add(`55${ddd}9${local}`);
  }
  return [...variants];
}

/** Texto ou legenda da mensagem, já sem os embrulhos (temporária, visualização única etc.). */
export function messageText(content: proto.IMessage | undefined): string {
  return (content?.conversation ?? content?.extendedTextMessage?.text ?? content?.imageMessage?.caption
    ?? content?.videoMessage?.caption ?? content?.documentMessage?.caption ?? '').trim();
}

export function parseCommand(text: string): Command | undefined {
  const first = text.split(/\s+/, 1)[0]?.toLowerCase() ?? '';
  return ALIASES[first];
}

/** Quantas letras trocar para ir de `a` a `b` (distância de edição, com troca de letras vizinhas contando 1). */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** Comandos que valem a sugestão "Quis dizer ...?" (os nomes principais, não os apelidos). */
const SUGGESTABLE = ['!som', '!fig', '!video', '!foto', '!roubar', '!texto', '!salvar', '!ajuda', '!menu', '!painel', '!grupos', '!entrar', '!silenciar', '!ativar', '!pacote', '!auto', '!soadm', '!dono'];

/**
 * "!fgi" → "!fig": comando digitado quase certo (uma letra a mais, a menos, trocada ou fora de ordem).
 * Só para palavras de 3+ letras e bem parecidas, para não responder a comandos de outros bots do grupo.
 */
export function suggestCommand(text: string): string | undefined {
  const first = text.trim().split(/\s+/, 1)[0]?.toLowerCase() ?? '';
  if (!/^![a-zà-ú]{2,15}$/.test(first) || ALIASES[first]) return undefined;
  const close = SUGGESTABLE.filter(name => Math.abs(name.length - first.length) <= 1 && editDistance(first, name) === 1);
  return close.length === 1 ? close[0] : undefined;
}

/** `!som inteiro` mantém o quadro todo (com bordas transparentes); o padrão corta para preencher. */
export function parseFit(text: string): FitMode {
  return withoutStickerText(text).toLowerCase().split(/\s+/).slice(1).some(t => t === 'inteiro' || t === '!inteiro') ? 'inteiro' : 'cortar';
}

/** contextInfo da mensagem (onde fica a mensagem citada, quando é uma resposta). */
function contextOf(content: proto.IMessage | undefined): proto.IContextInfo | null | undefined {
  return content?.extendedTextMessage?.contextInfo ?? content?.imageMessage?.contextInfo
    ?? content?.videoMessage?.contextInfo ?? content?.documentMessage?.contextInfo;
}

export type MediaSource = { kind: 'image' | 'video'; message: WAMessage; fileLength: number; gif: boolean };

function mediaOf(content: proto.IMessage | undefined): Omit<MediaSource, 'message'> | undefined {
  if (content?.videoMessage) return { kind: 'video', fileLength: Number(content.videoMessage.fileLength ?? 0), gif: !!content.videoMessage.gifPlayback };
  if (content?.imageMessage) return { kind: 'image', fileLength: Number(content.imageMessage.fileLength ?? 0), gif: false };
  // Vídeo ou imagem mandados "como documento" (sem compressão do WhatsApp).
  const doc = content?.documentMessage;
  const mime = doc?.mimetype ?? '';
  if (doc && (mime.startsWith('video/') || mime === 'image/gif'))
    return { kind: 'video', fileLength: Number(doc.fileLength ?? 0), gif: mime === 'image/gif' };
  if (doc && mime.startsWith('image/')) return { kind: 'image', fileLength: Number(doc.fileLength ?? 0), gif: false };
  return undefined;
}

/** Mídia da própria mensagem ou, se não houver, da mensagem citada. */
export function findMedia(message: WAMessage): MediaSource | undefined {
  const content = normalizeMessageContent(message.message);
  const own = mediaOf(content);
  if (own) return { ...own, message };
  const context = contextOf(content);
  const quotedContent = normalizeMessageContent(context?.quotedMessage);
  const quoted = mediaOf(quotedContent);
  if (!quoted || !context?.stanzaId) return undefined;
  return {
    ...quoted,
    message: {
      key: { remoteJid: message.key.remoteJid, id: context.stanzaId, participant: context.participant ?? undefined },
      message: quotedContent,
    },
  };
}

/** Áudio da conversa ao qual a mensagem responde (mensagem de voz, áudio ou arquivo de som), para ser o som da figurinha. */
export function findQuotedAudio(message: WAMessage): { message: WAMessage; fileLength: number } | undefined {
  const context = contextOf(normalizeMessageContent(message.message));
  const quoted = normalizeMessageContent(context?.quotedMessage);
  const document = quoted?.documentMessage?.mimetype?.startsWith('audio/') ? quoted.documentMessage : undefined;
  const audio = quoted?.audioMessage ?? document;
  // Áudio de "ouvir uma vez" não vira figurinha: a pessoa mandou para ser ouvido uma vez só.
  if (!audio || quoted?.audioMessage?.viewOnce || !context?.stanzaId) return undefined;
  return {
    fileLength: Number(audio.fileLength ?? 0),
    message: {
      key: { remoteJid: message.key.remoteJid, id: context.stanzaId, participant: context.participant ?? undefined },
      message: quoted,
    },
  };
}

/** Vídeo mais longo que isso não vira auto-figurinha (a figurinha sem som tem até 10 s; vídeo longo só pesa na fila). */
export const AUTO_MAX_VIDEO_SECONDS = 15;

/**
 * Mídia para a auto-figurinha (!auto on): foto, GIF ou vídeo curto mandado NA PRÓPRIA mensagem (não citado).
 * Nunca a de visualização única (a pessoa mandou para ser vista uma vez, não para virar figurinha).
 */
export function autoStickerMedia(message: WAMessage): MediaSource | undefined {
  const raw = message.message;
  if (!raw || raw.viewOnceMessage || raw.viewOnceMessageV2 || raw.viewOnceMessageV2Extension) return undefined;
  const content = normalizeMessageContent(raw);
  if (content?.imageMessage?.viewOnce || content?.videoMessage?.viewOnce) return undefined;
  if (!content?.imageMessage && !content?.videoMessage) return undefined;
  const media = mediaOf(content);
  if (!media || media.fileLength > MAX_INPUT_BYTES) return undefined;
  const seconds = content.videoMessage?.seconds ?? 0;
  if (media.kind === 'video' && seconds > AUTO_MAX_VIDEO_SECONDS) return undefined;
  return { ...media, message };
}

/** Link de TikTok/Instagram/YouTube/X no texto da mensagem ou, se não houver, na mensagem citada. */
export function findMessageLink(message: WAMessage): FoundLink | undefined {
  const content = normalizeMessageContent(message.message);
  const own = findLink(messageText(content));
  if (own) return own;
  return findLink(messageText(normalizeMessageContent(contextOf(content)?.quotedMessage)));
}

export type StickerSource = {
  /** A figurinha citada, pronta para baixar. */
  message: WAMessage;
  sticker: proto.Message.IStickerMessage;
  /** Áudio, se for figurinha com som. */
  audio?: proto.Message.IAudioMessage;
  animated: boolean;
  /** Figurinha "Lottie" (as animadas oficiais do WhatsApp): outro formato, que não dá para converter. */
  lottie: boolean;
};

/** Figurinha à qual a mensagem responde (para !video e !foto). */
export function findSticker(message: WAMessage): StickerSource | undefined {
  const context = contextOf(normalizeMessageContent(message.message));
  const quotedContent = normalizeMessageContent(context?.quotedMessage);
  const sticker = quotedContent?.stickerMessage;
  if (!sticker || !context?.stanzaId) return undefined;
  return {
    sticker,
    audio: stickerAudio(sticker),
    animated: !!sticker.isAnimated,
    lottie: !!sticker.isLottie || sticker.mimetype === 'application/was',
    message: {
      key: { remoteJid: message.key.remoteJid, id: context.stanzaId, participant: context.participant ?? undefined },
      message: quotedContent,
    },
  };
}
