/** One piece of long work at a time that nobody waits for. Asking again while it runs does nothing. */
export class Background {
  private running: Promise<void> | undefined;

  constructor(
    private readonly work: () => Promise<void>,
    private readonly onError: (error: unknown) => void,
  ) {}

  start(): void {
    this.running ??= this.work()
      .catch(this.onError)
      .finally(() => (this.running = undefined));
  }

  async idle(): Promise<void> {
    await this.running;
  }
}
