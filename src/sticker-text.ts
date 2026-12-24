/**
 * Texto na figurinha, no estilo de meme: letras brancas com contorno preto, em cima e/ou embaixo.
 *
 * O desenho é feito aqui, e não pelo `drawtext` do FFmpeg, porque vários FFmpeg vêm sem ele (Homebrew, o compilado
 * para o Alpine) e porque dependeria das fontes de cada sistema. `letras.json` tem o contorno das letras da fonte
 * Archivo (licença livre OFL, em `letras-LICENCA.txt`): { letra: [largura, contorno, contorno...] }, cada contorno
 * uma lista x,y,x,y... em milésimos do tamanho da letra. O resultado é uma camada RGBA 512×512 para pôr por cima.
 */
import { readFileSync } from 'node:fs';
import { ConversionError } from './ffmpeg.js';

export type StickerText = { top?: string; bottom?: string };

const SIZE = 512;
/** Distância das bordas: o WhatsApp arredonda os cantos da figurinha. */
const MARGIN = 16;
const MAX_FONT = 92, MIN_FONT = 28;
const MAX_LINES = 4;
/** Mais que isso nunca caberia; recusa antes de medir, para um texto enorme não ocupar o bot. */
const MAX_CHARACTERS = 150;
/** Altura máxima de cada bloco de texto, para não cobrir a imagem toda. */
const MAX_BLOCK = 190;
const LINE_HEIGHT = 0.92;
/** Altura das maiúsculas na fonte (o acento passa disso). */
const CAP_HEIGHT = 0.69;
const ACCENT_HEIGHT = 0.2;
const OUTLINE = 0.075;
/** Desenha maior e reduz, para as bordas saírem suaves. */
const SUPERSAMPLE = 3;

type Glyph = [width: number, ...contours: number[][]];
let glyphs: Record<string, Glyph> | undefined;
const font = () => glyphs ??= JSON.parse(readFileSync(new URL('./letras.json', import.meta.url), 'utf8')) as Record<string, Glyph>;

const TOO_LONG = 'Esse texto é comprido demais para a figurinha. Use uma frase mais curta.';

/** Só o que dá para desenhar: maiúsculas, sem emoji nem alfabetos que a fonte não tem. */
function drawable(raw: string): string {
  const known = font();
  return [...raw.normalize('NFC').replace(/ß/g, 'ss').toLocaleUpperCase('pt-BR')].map(c => /\s/.test(c) ? ' ' : known[c] ? c : '')
    .join('').replace(/ +/g, ' ').trim();
}

/** "cima | baixo" → os dois; sem "|", o texto vai embaixo; "cima |" → só em cima. Vazio → undefined. */
export function splitStickerText(raw: string): StickerText | undefined {
  const [first = '', ...others] = raw.split('|');
  const top = others.length ? first.trim() : '', bottom = (others.length ? others.join(' ') : first).trim();
  return top || bottom ? { ...(top && { top }), ...(bottom && { bottom }) } : undefined;
}

/** O texto tem emoji ou letras que a fonte não desenha (e que vão ficar de fora)? */
export function losesCharacters(text: StickerText): boolean {
  const known = font();
  return [...`${text.top ?? ''}${text.bottom ?? ''}`.normalize('NFC').toLocaleUpperCase('pt-BR')].some(c => !/[\s\u200d\ufe0f]/.test(c) && !known[c]);
}

const lineWidth = (line: string, size: number) => [...line].reduce((sum, c) => sum + (font()[c]?.[0] ?? 0), 0) * size / 1000;

/** Quebra em linhas que cabem na largura; undefined se uma palavra sozinha não couber ou se passar de MAX_LINES. */
function wrap(text: string, size: number): string[] | undefined {
  const max = SIZE - 2 * MARGIN - 2 * OUTLINE * size;
  const rows: string[] = [];
  for (const word of text.split(' ')) {
    if (lineWidth(word, size) > max) return undefined;
    const joined = rows.length ? `${rows.at(-1)} ${word}` : word;
    if (rows.length && lineWidth(joined, size) <= max) rows[rows.length - 1] = joined;
    else if (rows.push(word) > MAX_LINES) return undefined;
  }
  return rows;
}

type Block = { rows: string[]; size: number };

function fitBlock(raw: string | undefined): Block | undefined {
  if ((raw?.length ?? 0) > MAX_CHARACTERS) throw new ConversionError(TOO_LONG, 'TEXTO');
  const text = drawable(raw ?? '');
  if (!text) return undefined;
  for (let size = MAX_FONT; size >= MIN_FONT; size -= 2) {
    const rows = wrap(text, size);
    if (rows && rows.length * size * LINE_HEIGHT <= MAX_BLOCK) return { rows, size };
  }
  throw new ConversionError(TOO_LONG, 'TEXTO');
}

/** Confere antes de entrar na fila: devolve o que dizer à pessoa se o texto não servir. */
export function stickerTextProblem(text: StickerText): string | undefined {
  try {
    return fitBlock(text.top) || fitBlock(text.bottom) ? undefined
      : 'Não consigo desenhar esse texto: use letras e números (emoji não entra).';
  } catch (error) {
    if (error instanceof ConversionError) return error.message;
    throw error;
  }
}

type Span = [from: number, to: number];

/** Trechos preenchidos de cada linha de pixels (regra "nonzero", porque os contornos da fonte se sobrepõem). */
function fillSpans(contours: number[][], rows: Map<number, Span[]>): void {
  const crossings = new Map<number, [x: number, direction: number][]>();
  for (const points of contours) {
    for (let i = 0; i < points.length; i += 2) {
      const next = (i + 2) % points.length;
      const x0 = points[i]!, y0 = points[i + 1]!, x1 = points[next]!, y1 = points[next + 1]!;
      if (y0 === y1) continue;
      const direction = y1 > y0 ? 1 : -1;
      const from = Math.ceil(Math.min(y0, y1) - 0.5), to = Math.ceil(Math.max(y0, y1) - 0.5);
      for (let y = from; y < to; y++) {
        const list = crossings.get(y) ?? [];
        list.push([x0 + (y + 0.5 - y0) * (x1 - x0) / (y1 - y0), direction]);
        crossings.set(y, list);
      }
    }
  }
  for (const [y, list] of crossings) {
    list.sort((a, b) => a[0] - b[0]);
    const spans = rows.get(y) ?? [];
    let winding = 0, start = 0;
    for (const [x, direction] of list) {
      if (!winding) start = x;
      winding += direction;
      if (!winding) spans.push([start, x]);
    }
    rows.set(y, spans);
  }
}

/** Camada transparente 512×512 (RGBA, 4 bytes por pixel) com o texto. */
export function renderStickerText(text: StickerText): Buffer {
  const big = SIZE * SUPERSAMPLE;
  // 0 = vazio, 1 = contorno, 2 = letra.
  const mask = new Uint8Array(big * big);
  const paint = (y: number, from: number, to: number, value: number) => {
    if (y < 0 || y >= big) return;
    const a = Math.max(0, Math.round(from)), b = Math.min(big, Math.round(to));
    if (b > a) mask.fill(value, y * big + a, y * big + b);
  };

  const spans: { rows: Map<number, Span[]>; radius: number }[] = [];
  const place = (block: Block | undefined, atTop: boolean) => {
    if (!block) return;
    const { rows, size } = block, scale = size * SUPERSAMPLE / 1000, step = size * LINE_HEIGHT;
    const outline = OUTLINE * size;
    // Linha de base da primeira linha: em cima, sobra espaço para o acento; embaixo, para a cedilha e a vírgula.
    const first = atTop ? MARGIN + outline + (CAP_HEIGHT + ACCENT_HEIGHT) * size
      : SIZE - MARGIN - outline - 0.12 * size - (rows.length - 1) * step;
    const filled = new Map<number, Span[]>();
    rows.forEach((line, i) => {
      let x = (SIZE - lineWidth(line, size)) / 2 * SUPERSAMPLE;
      const y = (first + i * step) * SUPERSAMPLE;
      for (const c of line) {
        const [width, ...contours] = font()[c]!;
        fillSpans(contours.map(points => points.map((v, k) => k % 2 ? y - v * scale : x + v * scale)), filled);
        x += width * scale;
      }
    });
    spans.push({ rows: filled, radius: Math.max(2, outline * SUPERSAMPLE) });
  };
  place(fitBlock(text.top), true);
  place(fitBlock(text.bottom), false);

  // Todo o contorno primeiro, depois as letras: o contorno de uma letra nunca cobre a vizinha.
  for (const { rows, radius } of spans) {
    for (let dy = -Math.floor(radius); dy <= radius; dy++) {
      const dx = Math.sqrt(radius * radius - dy * dy);
      for (const [y, list] of rows) for (const [from, to] of list) paint(y + dy, from - dx, to + dx, 1);
    }
  }
  for (const { rows } of spans) for (const [y, list] of rows) for (const [from, to] of list) paint(y, from, to, 2);

  const layer = Buffer.alloc(SIZE * SIZE * 4);
  const samples = SUPERSAMPLE * SUPERSAMPLE;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let covered = 0, letter = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        const row = (y * SUPERSAMPLE + sy) * big + x * SUPERSAMPLE;
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const value = mask[row + sx]!;
          if (value) covered++;
          if (value === 2) letter++;
        }
      }
      if (!covered) continue;
      const at = (y * SIZE + x) * 4, white = Math.round(255 * letter / covered);
      layer[at] = layer[at + 1] = layer[at + 2] = white;
      layer[at + 3] = Math.round(255 * covered / samples);
    }
  }
  return layer;
}
