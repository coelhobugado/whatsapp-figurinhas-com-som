/**
 * Mensagens de quando o bot estava desligado. Ao conectar, o WhatsApp entrega tudo o que chegou nesse tempo e o
 * Baileys decifra uma por vez, antes das novas: com um dia de grupos, no celular, isso leva minutos e o bot parece
 * não ouvir os comandos. `CatchUp` só acompanha esse período para a janela avisar quando ele demora e quando termina.
 *
 * Termina quando o WhatsApp avisa que entregou tudo (`serverFinished`) e as mensagens param de chegar por `quietMs`;
 * sem esse aviso, quando elas param por `fallbackMs`.
 */
export class CatchUp {
  private count = 0;
  private serverDone = false;
  private finished = false;
  private noticed = false;
  private noticeTimer?: NodeJS.Timeout;
  private quietTimer?: NodeJS.Timeout;

  constructor(
    private readonly on: { slow: () => void; done: (count: number, noticed: boolean) => void },
    private readonly times = { noticeAfterMs: 5000, quietMs: 3000, fallbackMs: 30_000 },
  ) {}

  /** Conectou: começa a contar. */
  start(): void {
    this.armNotice();
    this.armQuiet();
  }

  /** Chegou uma mensagem atrasada (`append`). */
  arrived(): void {
    if (this.finished) return;
    this.count++;
    this.armQuiet();
  }

  /** O WhatsApp avisou que entregou tudo (`receivedPendingNotifications`); falta o Baileys terminar de decifrar. */
  serverFinished(): void {
    if (this.finished || this.serverDone) return;
    this.serverDone = true;
    this.armQuiet();
  }

  /** A conexão caiu: esquece sem avisar. */
  stop(): void {
    this.finished = true;
    clearTimeout(this.noticeTimer);
    clearTimeout(this.quietTimer);
  }

  private armNotice(): void {
    this.noticeTimer = setTimeout(() => {
      if (this.finished) return;
      if (!this.count) { this.armNotice(); return; } // ainda nada chegou: não há o que avisar
      this.noticed = true;
      this.on.slow();
    }, this.times.noticeAfterMs);
    this.noticeTimer.unref?.();
  }

  private armQuiet(): void {
    clearTimeout(this.quietTimer);
    this.quietTimer = setTimeout(() => this.finish(), this.serverDone ? this.times.quietMs : this.times.fallbackMs);
    this.quietTimer.unref?.();
  }

  private finish(): void {
    if (this.finished) return;
    this.stop();
    this.on.done(this.count, this.noticed);
  }
}
