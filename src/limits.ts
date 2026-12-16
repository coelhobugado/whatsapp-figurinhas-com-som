/**
 * Proteção contra flood.
 *
 * - `RateLimiter`: no máximo N ações por chave (pessoa, grupo) numa janela de tempo.
 * - `Pacer`: ritmo de envio de mensagens do bot. Responder rápido demais a muita gente é o que faz o
 *   WhatsApp bloquear números de bot; o Pacer segura o envio sem perder nada (na ordem de chegada).
 */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  /** Registra uma ação de `key`. Devolve false se passou do limite (a ação não é contada). */
  hit(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter(t => t > now - this.windowMs);
    if (recent.length >= this.limit) { this.hits.set(key, recent); return false; }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) this.prune(now);
    return true;
  }

  private prune(now: number): void {
    for (const [key, times] of this.hits) if (!times.some(t => t > now - this.windowMs)) this.hits.delete(key);
  }
}

/** Balde de fichas: até `burst` mensagens de uma vez e depois `perMinute` por minuto. */
export class Pacer {
  private tokens: number;
  private last: number;
  private readonly waiters: (() => void)[] = [];
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly perMinute: number, private readonly burst: number, private readonly clock = () => Date.now()) {
    this.tokens = burst;
    this.last = clock();
  }

  private refill(): void {
    const now = this.clock();
    this.tokens = Math.min(this.burst, this.tokens + (now - this.last) * this.perMinute / 60_000);
    this.last = now;
  }

  /** Pega uma ficha só se tiver agora (para avisos que podem ser descartados). */
  tryTake(): boolean {
    this.refill();
    if (this.waiters.length || this.tokens < 1) return false;
    this.tokens--;
    return true;
  }

  /** Espera a vez de enviar (na ordem de chegada). */
  wait(): Promise<void> {
    if (this.tryTake()) return Promise.resolve();
    return new Promise(resolve => { this.waiters.push(resolve); this.schedule(); });
  }

  get queued(): number { return this.waiters.length; }

  private schedule(): void {
    if (this.timer) return;
    const ms = Math.max(10, (1 - this.tokens) * 60_000 / this.perMinute);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.refill();
      while (this.waiters.length && this.tokens >= 1) { this.tokens--; this.waiters.shift()!(); }
      if (this.waiters.length) this.schedule();
    }, ms);
  }
}

/**
 * Pausa por flood: quem passa do limite de novo pouco depois de já ter passado fica um tempo sendo ignorado
 * (uma pessoa, ou um grupo inteiro). Ninguém é bloqueado no WhatsApp: o bot só deixa de responder por um tempo.
 *
 * Cada estouro do limite é uma "falta" (no máximo uma por minuto, porque cada mensagem a mais no mesmo minuto é o
 * mesmo estouro). `strikes` faltas dentro de `windowMs` = pausa de `pauseMs`.
 */
export class FloodGuard {
  private readonly strikesAt = new Map<string, number[]>();
  private readonly pausedUntilAt = new Map<string, number>();

  constructor(
    private readonly pauseMs: number,
    private readonly strikes = 2,
    private readonly windowMs = 10 * 60_000,
    private readonly strikeGapMs = 60_000,
  ) {}

  /** Registra um estouro do limite. Devolve até quando ficou pausado, se este estouro causou a pausa. */
  strike(key: string, now = Date.now()): number | undefined {
    this.prune(now);
    if (this.pausedUntil(key, now) || this.pauseMs <= 0) return undefined;
    const recent = (this.strikesAt.get(key) ?? []).filter(t => t > now - this.windowMs);
    if (recent.length && now - recent[recent.length - 1]! < this.strikeGapMs) return undefined;
    recent.push(now);
    if (recent.length < this.strikes) { this.strikesAt.set(key, recent); return undefined; }
    this.strikesAt.delete(key);
    const until = now + this.pauseMs;
    this.pausedUntilAt.set(key, until);
    return until;
  }

  /** Até quando `key` está pausado (undefined = não está). */
  pausedUntil(key: string, now = Date.now()): number | undefined {
    const until = this.pausedUntilAt.get(key);
    if (until === undefined) return undefined;
    if (until > now) return until;
    this.pausedUntilAt.delete(key);
    return undefined;
  }

  /** Com o bot ligado por dias, tira de vez faltas e pausas vencidas (senão as listas só crescem). */
  private prune(now: number): void {
    if (this.strikesAt.size + this.pausedUntilAt.size < 500) return;
    for (const [key, times] of this.strikesAt) if ((times[times.length - 1] ?? 0) <= now - this.windowMs) this.strikesAt.delete(key);
    for (const [key, until] of this.pausedUntilAt) if (until <= now) this.pausedUntilAt.delete(key);
  }

  /** Tira a pausa antes da hora (o dono ou um adm mandou !ativar). */
  release(key: string): boolean {
    this.strikesAt.delete(key);
    return this.pausedUntilAt.delete(key);
  }
}
