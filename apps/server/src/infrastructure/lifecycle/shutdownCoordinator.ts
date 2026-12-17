import type { LoggerPort } from '../../application/ports/index.js';

export interface ShutdownHook {
  readonly name: string;
  close(): Promise<void> | void;
}

/**
 * Coordinates ordered, idempotent graceful shutdown across scheduler, WS gateway,
 * HTTP server, workers, and database/Redis connections with timeout protection.
 */
export class ShutdownCoordinator {
  private shuttingDown = false;
  private readonly hooks: ShutdownHook[] = [];

  constructor(
    private readonly logger: LoggerPort,
    private readonly timeoutMs = 10_000,
    private readonly onExit: (code: number) => void = (code) => process.exit(code),
  ) {}

  register(hook: ShutdownHook): void {
    this.hooks.push(hook);
  }

  get isShuttingDown(): boolean {
    return this.shuttingDown;
  }

  async shutdown(signal: string): Promise<void> {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    this.logger.info('Graceful shutdown initiated', { signal, hookCount: this.hooks.length });

    const forceTimer = setTimeout(() => {
      this.logger.error('Graceful shutdown timed out, forcing exit', {
        timeoutMs: this.timeoutMs,
      });
      this.onExit(1);
    }, this.timeoutMs);
    forceTimer.unref();

    for (const hook of this.hooks) {
      try {
        await hook.close();
        this.logger.debug('Shutdown hook completed', { hook: hook.name });
      } catch (err) {
        this.logger.warn('Shutdown hook threw error', {
          hook: hook.name,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    clearTimeout(forceTimer);
    this.logger.info('Graceful shutdown complete');
    this.onExit(0);
  }
}
