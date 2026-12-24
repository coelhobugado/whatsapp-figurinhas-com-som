/**
 * Sessão do WhatsApp guardada na pasta `sessao/`, com três cuidados sobre o que o Baileys já faz:
 *
 * - as chaves ficam também na memória: sem isso, cada mensagem lê e grava vários arquivos, o que deixa lento pôr em
 *   dia o que chegou com o bot desligado (sobretudo no celular). Gravar continua indo para o disco;
 * - o segredo de cada mensagem recebida (`message-secret`) não vai para o disco: o Baileys 7.2 criaria um arquivo por
 *   mensagem, para sempre. O bot não usa (as enquetes dele guardam o próprio segredo) e o Baileys mantém os recentes
 *   na memória;
 * - arquivo cortado pela metade (o computador desligou enquanto gravava) sai do caminho, com o nome `.corrompido`, e
 *   conta como inexistente. O Baileys daria erro para sempre; assim, a chave é criada de novo na mensagem seguinte.
 */
import { rename } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  makeCacheableSignalKeyStore, useMultiFileAuthState,
  type AuthenticationCreds, type SignalDataSet, type SignalKeyStore,
} from '@whiskeysockets/baileys';

const IN_MEMORY_ONLY = 'message-secret';
/** Um arquivo pode ter a cópia `.bak` também cortada: duas trocas por arquivo bastam. */
const REPAIRS_PER_FILE = 2;

type Logger = Parameters<typeof makeCacheableSignalKeyStore>[1];
/** Recebe só o nome do arquivo (as chaves têm o número da pessoa no nome: não mostre fora do DEBUG). */
export type OnRepair = (file: string) => void;

async function repairing<T>(read: () => Promise<T>, files: number, onRepair: OnRepair): Promise<T> {
  for (let left = files * REPAIRS_PER_FILE; ; left--) {
    try { return await read(); }
    catch (error) {
      const { name, path } = error as { name?: string; path?: string };
      if (name !== 'AuthFileCorruptError' || !path || left <= 0) throw error;
      // Duas leituras ao mesmo tempo podem achar o mesmo arquivo: a segunda já não o encontra.
      await rename(path, `${path}.corrompido`).then(() => onRepair(basename(path)), (failure: NodeJS.ErrnoException) => {
        if (failure.code !== 'ENOENT') throw failure;
      });
    }
  }
}

export async function openSession(dir: string, logger: Logger, onRepair: OnRepair = () => {}): Promise<{
  auth: { creds: AuthenticationCreds; keys: SignalKeyStore };
  saveCreds: () => Promise<void>;
}> {
  const { state, saveCreds } = await repairing(() => useMultiFileAuthState(dir), 1, onRepair);
  const disk = state.keys;
  const keys: SignalKeyStore = {
    ...disk,
    get: async (type, ids) => type === IN_MEMORY_ONLY ? {} : repairing(async () => disk.get(type, ids), ids.length, onRepair),
    set: async data => {
      const { [IN_MEMORY_ONLY]: _memoryOnly, ...rest } = data as SignalDataSet & { [IN_MEMORY_ONLY]?: unknown };
      if (Object.keys(rest).length) await disk.set(rest as SignalDataSet);
    },
  };
  return { auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(keys, logger) }, saveCreds };
}
