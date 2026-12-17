import type {
  IngestionQueuePort,
  LoggerPort,
  PollSourceJobPayload,
} from '../../application/ports/index.js';
import type { PollSourceService } from '../../application/useCases/pollSourceService.js';

export class InlineIngestionQueue implements IngestionQueuePort {
  private readonly inflight = new Set<string>();

  constructor(
    private readonly pollSourceService: PollSourceService,
    private readonly logger: LoggerPort,
  ) {}

  async enqueueSourcePoll(payload: PollSourceJobPayload): Promise<void> {
    if (this.inflight.has(payload.sourceId)) return;
    this.inflight.add(payload.sourceId);
    try {
      await this.pollSourceService.pollSource(payload.sourceId, payload.userId);
    } catch (err) {
      this.logger.warn('Inline source poll failed', {
        sourceId: payload.sourceId,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      this.inflight.delete(payload.sourceId);
    }
  }

  async close(): Promise<void> {
    this.inflight.clear();
  }
}
