import { NotFoundError } from '../errors.js';
import type {
  FeedSourceRegistryPort,
  IngestionQueuePort,
  LoggerPort,
  SourceRepositoryPort,
} from '../ports/index.js';
import type { IngestBatchResult, IngestService } from './ingestService.js';

export interface PollSourceOutcome {
  readonly sourceId: string;
  readonly notModified: boolean;
  readonly fetchedCount: number;
  readonly ingestResult: IngestBatchResult | null;
}

export class PollSourceService {
  constructor(
    private readonly sources: SourceRepositoryPort,
    private readonly feedRegistry: FeedSourceRegistryPort,
    private readonly ingestService: IngestService,
    private readonly logger: LoggerPort,
  ) {}

  async pollSource(
    sourceId: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<PollSourceOutcome> {
    const source = await this.sources.findByIdForUser(sourceId, userId);
    if (!source) {
      throw new NotFoundError('Source not found');
    }

    const adapter = this.feedRegistry.resolve(source.kind);
    const fetched = await adapter.fetch({ source });

    await this.sources.updateById(source.id, {
      etag: fetched.etag,
      lastModified: fetched.lastModified,
      lastPolledAt: now,
    });

    if (fetched.notModified || fetched.items.length === 0) {
      this.logger.debug('Source poll yielded no new items', {
        sourceId: source.id,
        notModified: fetched.notModified,
      });
      return {
        sourceId: source.id,
        notModified: fetched.notModified,
        fetchedCount: 0,
        ingestResult: null,
      };
    }

    const ingestResult = await this.ingestService.ingestBatch({
      userId,
      sourceId: source.id,
      items: fetched.items,
      now,
    });

    this.logger.info('Source poll ingested items', {
      sourceId: source.id,
      fetchedCount: fetched.items.length,
      ingestedCount: ingestResult.ingestedCount,
      mergedClusterCount: ingestResult.mergedClusterCount,
      alertHitsCreated: ingestResult.alertHitsCreated,
    });

    return {
      sourceId: source.id,
      notModified: false,
      fetchedCount: fetched.items.length,
      ingestResult,
    };
  }

  async scheduleDueSources(
    queue: IngestionQueuePort,
    now: Date = new Date(),
  ): Promise<{ enqueuedCount: number }> {
    const activeSources = await this.sources.listActive();
    let enqueuedCount = 0;

    for (const source of activeSources) {
      const dueAtMs = source.lastPolledAt
        ? source.lastPolledAt.getTime() + source.pollIntervalSec * 1000
        : 0;

      if (now.getTime() >= dueAtMs) {
        const bucket = Math.floor(
          now.getTime() / Math.max(10_000, source.pollIntervalSec * 1000),
        ).toString(36);
        await queue.enqueueSourcePoll(
          {
            sourceId: source.id,
            userId: source.userId,
            trigger: 'scheduled',
          },
          bucket,
        );
        enqueuedCount += 1;
      }
    }

    return { enqueuedCount };
  }
}
