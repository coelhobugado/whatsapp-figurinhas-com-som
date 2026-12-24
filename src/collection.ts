/**
 * Coleção de figurinhas da conversa: `!salvar risada` guarda a figurinha respondida e `!risada` manda de novo.
 *
 * Cada grupo (ou conversa privada) tem a sua, em `dados/colecao/<código da conversa>/`: um `indice.json` e, para cada
 * figurinha, o `.webp` e o `.ogg` do som. Guarda os arquivos, e não só as chaves de download, porque o WhatsApp apaga
 * a mídia depois de um tempo. Não guarda telefone nem o id do grupo: só resumos (hash) deles.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const MAX_PER_CHAT = 60;
/** Espaço de todas as coleções juntas (um bot aberto a muita gente não pode encher o disco). */
export const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
/** Espaço de uma conversa, para uma só não gastar o de todas. */
export const MAX_CHAT_BYTES = 50 * 1024 * 1024;
/** Figurinha de verdade tem até ~1 MB de imagem e ~0,5 MB de som: acima disso é arquivo adulterado. */
const MAX_IMAGE_BYTES = 2 * 1024 * 1024, MAX_SOUND_BYTES = 1024 * 1024;
export const MAX_NAME = 20;

export type SavedSticker = {
  /** Como a pessoa escreveu ("avião"); a busca ignora maiúsculas e acentos. */
  name: string;
  /** Nome dos arquivos. */
  file: string;
  sound: boolean;
  bytes: number;
  /** Resumo de quem salvou (o WhatsApp dá dois ids à mesma pessoa), para ela poder apagar. */
  by: string[];
};
export type SaveResult = 'salva' | 'ja-existe' | 'cheia' | 'sem-espaco' | 'grande';

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** "Boa Noite!" → "boa-noite". Sem nenhuma letra, ou comprido demais → undefined. */
export function cleanStickerName(raw: string): string | undefined {
  const name = raw.normalize('NFC').trim().toLocaleLowerCase('pt-BR').replace(/^!+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  return /\p{L}/u.test(name) && name.length >= 2 && name.length <= MAX_NAME ? name : undefined;
}

/** "avião" e "aviao" são a mesma figurinha. */
export const nameKey = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "!risada" (a mensagem inteira) → "risada". Qualquer outra coisa → undefined. */
export function calledName(text: string): string | undefined {
  const match = /^!([\p{L}\p{N}-]+)$/u.exec(text.normalize('NFC').trim());
  return match ? cleanStickerName(match[1]!) : undefined;
}

export class StickerCollection {
  private readonly root: string;
  /** Coleções já lidas, por pasta. */
  private readonly loaded = new Map<string, Map<string, SavedSticker>>();
  private totalBytes: number | undefined;

  constructor(dir: string, private readonly maxPerChat = MAX_PER_CHAT, private readonly maxTotalBytes = MAX_TOTAL_BYTES) {
    this.root = join(dir, 'colecao');
  }

  private folder(chat: string): string { return join(this.root, hash(chat)); }

  private items(chat: string): Map<string, SavedSticker> {
    const folder = this.folder(chat);
    let items = this.loaded.get(folder);
    if (items) return items;
    items = new Map();
    const index = join(folder, 'indice.json');
    if (existsSync(index)) {
      try {
        for (const item of JSON.parse(readFileSync(index, 'utf8')) as SavedSticker[])
          if (item?.name && /^[a-f0-9]{16}$/.test(item.file)) items.set(nameKey(item.name), item);
      } catch {
        // Índice cortado: põe de lado em vez de gravar por cima.
        try { renameSync(index, `${index}.corrompido`); } catch { /* fica como está */ }
      }
    }
    this.loaded.set(folder, items);
    return items;
  }

  private saveIndex(chat: string): void {
    const index = join(this.folder(chat), 'indice.json');
    writeFileSync(`${index}.tmp`, JSON.stringify([...this.items(chat).values()], null, 1));
    renameSync(`${index}.tmp`, index);
  }

  private usedBytes(): number {
    if (this.totalBytes !== undefined) return this.totalBytes;
    let total = 0;
    if (existsSync(this.root)) {
      for (const file of readdirSync(this.root, { recursive: true, withFileTypes: true }))
        if (file.isFile()) total += statSync(join(file.parentPath, file.name)).size;
    }
    return this.totalBytes = total;
  }

  get(chat: string, name: string): SavedSticker | undefined { return this.items(chat).get(nameKey(name)); }

  list(chat: string): SavedSticker[] {
    return [...this.items(chat).values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /** `person`: todos os ids conhecidos de quem está salvando. */
  save(chat: string, name: string, sticker: { webp: Buffer; audio?: Buffer }, person: string[]): SaveResult {
    const items = this.items(chat);
    if (items.has(nameKey(name))) return 'ja-existe';
    if (items.size >= this.maxPerChat) return 'cheia';
    if (sticker.webp.length > MAX_IMAGE_BYTES || (sticker.audio?.length ?? 0) > MAX_SOUND_BYTES) return 'grande';
    const bytes = sticker.webp.length + (sticker.audio?.length ?? 0);
    if ([...items.values()].reduce((sum, item) => sum + (item.bytes || 0), bytes) > MAX_CHAT_BYTES) return 'cheia';
    if (this.usedBytes() + bytes > this.maxTotalBytes) return 'sem-espaco';
    const folder = this.folder(chat), file = randomBytes(8).toString('hex');
    mkdirSync(folder, { recursive: true });
    try {
      writeFileSync(join(folder, `${file}.webp`), sticker.webp);
      if (sticker.audio) writeFileSync(join(folder, `${file}.ogg`), sticker.audio);
      items.set(nameKey(name), { name, file, sound: !!sticker.audio, bytes, by: person.map(hash) });
      this.saveIndex(chat);
    } catch (error) {
      items.delete(nameKey(name));
      this.removeFiles(folder, file);
      throw error;
    }
    this.totalBytes = this.usedBytes() + bytes;
    return 'salva';
  }

  /** Os arquivos da figurinha, ou undefined se não existir (ou se alguém apagou os arquivos da pasta). */
  read(chat: string, name: string): { webp: Buffer; audio?: Buffer } | undefined {
    const item = this.get(chat, name);
    if (!item) return undefined;
    const base = join(this.folder(chat), item.file);
    try {
      return { webp: readFileSync(`${base}.webp`), ...(item.sound && { audio: readFileSync(`${base}.ogg`) }) };
    } catch { return undefined; }
  }

  savedBy(chat: string, name: string, person: string[]): boolean {
    const by = this.get(chat, name)?.by;
    return Array.isArray(by) && person.some(id => by.includes(hash(id)));
  }

  remove(chat: string, name: string): boolean {
    const item = this.get(chat, name);
    if (!item) return false;
    // Os arquivos primeiro: com o disco cheio, é isso que abre espaço para gravar o índice.
    this.removeFiles(this.folder(chat), item.file);
    this.items(chat).delete(nameKey(name));
    if (this.totalBytes !== undefined) this.totalBytes -= item.bytes || 0;
    this.saveIndex(chat);
    return true;
  }

  private removeFiles(folder: string, file: string): void {
    for (const extension of ['webp', 'ogg']) rmSync(join(folder, `${file}.${extension}`), { force: true });
  }
}
