/**
 * Enquetes como botões: o bot manda uma enquete de uma escolha e trata cada voto como um clique.
 *
 * O WhatsApp não deixa mais conta comum mandar botões nem listas; enquete funciona em todo aparelho.
 * Cada voto chega cifrado: para ler, é preciso a chave secreta da enquete (que o próprio bot gera ao mandar)
 * e os ids de quem criou e de quem votou. O Baileys 7 não decifra sozinho, então é feito aqui.
 *
 * A enquete nunca fecha. Por isso: cada enquete vale por um tempo (`ttlMs`); depois de uma ação o bot manda outra,
 * já atualizada; "tirar o voto" (tocar de novo na mesma opção) é ignorado.
 * Guarda só na memória: ao reiniciar, as enquetes antigas deixam de valer (é só pedir o painel de novo).
 */
import { createHash, randomBytes } from 'node:crypto';
import { decryptPollVote, jidNormalizedUser, normalizeMessageContent, type WAMessage } from '@whiskeysockets/baileys';

/** O que uma opção faz, e quem pode usá-la. */
export type PollOption = { label: string; action: string };
export type PollMenu = {
  /** Conversa da enquete. */
  chat: string;
  /** Tipo do painel ("grupo", "lista", "dono", "sair") e o grupo de que ele trata, quando há. */
  kind: string;
  target?: string;
  /** Quem pode votar: só o dono, ou também os adms do grupo `target`. */
  who: 'dono' | 'adm';
  options: PollOption[];
  secret: Uint8Array;
  createdAt: number;
};
export type VoteResult =
  | { status: 'ok'; menu: PollMenu; option: PollOption; voter: string }
  | { status: 'expirada'; menu: PollMenu }
  | { status: 'desmarcou' | 'repetido' | 'ilegivel' | 'desconhecida' };

/** Hash SHA-256 do texto da opção: é assim que o voto diz qual opção foi escolhida. */
export const optionHash = (label: string) => createHash('sha256').update(Buffer.from(label)).digest('hex');
export const newPollSecret = () => new Uint8Array(randomBytes(32));

/** Enquete: no máximo 12 opções, nomes únicos e curtos. */
export function pollValues(options: PollOption[]): string[] {
  return options.slice(0, 12).map(option => option.label.slice(0, 100));
}

export class PollMenus {
  private readonly menus = new Map<string, PollMenu>();
  /** Último voto de cada pessoa em cada enquete (o WhatsApp às vezes manda o mesmo voto duas vezes). */
  private readonly lastVote = new Map<string, { hash: string; at: number }>();

  constructor(private readonly ttlMs = 10 * 60_000, private readonly keepMs = 24 * 60 * 60_000, private readonly max = 500) {}

  /** Guarda a enquete que o bot acabou de mandar (pelo id da mensagem). */
  register(id: string, menu: PollMenu): void {
    this.menus.set(id, menu);
    const now = Date.now();
    for (const [key, old] of this.menus) if (now - old.createdAt > this.keepMs || this.menus.size > this.max) this.menus.delete(key);
  }


  /**
   * Lê um voto (mensagem com pollUpdateMessage). `creators` são os ids do bot (número e @lid);
   * tenta as combinações de ids até a chave bater (em grupos com @lid o id usado pode ser um ou outro).
   */
  readVote(message: WAMessage, creators: string[], now = Date.now()): VoteResult {
    const update = normalizeMessageContent(message.message)?.pollUpdateMessage;
    const pollId = update?.pollCreationMessageKey?.id;
    const menu = pollId ? this.menus.get(pollId) : undefined;
    if (!update?.vote || !pollId || !menu) return { status: 'desconhecida' };
    const key = message.key;
    const voters = unique([key.participant, key.participantAlt, key.remoteJid, key.remoteJidAlt, ...(key.fromMe ? creators : [])]);
    let selected: string[] | undefined;
    let voter = '';
    for (const creator of unique(creators)) {
      for (const candidate of voters) {
        try {
          const vote = decryptPollVote(update.vote, { pollCreatorJid: creator, pollMsgId: pollId, pollEncKey: menu.secret, voterJid: candidate });
          selected = (vote.selectedOptions ?? []).map(hash => Buffer.from(hash).toString('hex'));
          voter = candidate;
          break;
        } catch { /* outra combinação */ }
      }
      if (selected) break;
    }
    if (!selected) return { status: 'ilegivel' };
    if (now - menu.createdAt > this.ttlMs) return { status: 'expirada', menu };
    if (!selected.length) return { status: 'desmarcou' };
    const option = menu.options.find(o => optionHash(o.label) === selected![0]);
    if (!option) return { status: 'desconhecida' };
    const voteKey = `${pollId}|${voter}`;
    const last = this.lastVote.get(voteKey);
    if (last && last.hash === selected[0] && now - last.at < 5000) return { status: 'repetido' };
    this.lastVote.set(voteKey, { hash: selected[0]!, at: now });
    if (this.lastVote.size > 2000) this.lastVote.delete(this.lastVote.keys().next().value!);
    return { status: 'ok', menu, option, voter };
  }
}

function unique(jids: (string | null | undefined)[]): string[] {
  return [...new Set(jids.filter((jid): jid is string => !!jid).map(jid => jidNormalizedUser(jid)))];
}
