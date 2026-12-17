import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { Redis } from 'ioredis';
import type {
  IngestionQueuePort,
  LoggerPort,
  PollSourceJobPayload,
} from '../../application/ports/index.js';
import type { PollSourceService } from '../../application/useCases/pollSourceService.js';

export const POLL_QUEUE_NAME = 'lookout-source-polls';

export function createBullMqConnection(redisUrl: string): Redis {
  const conn = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
  });
  conn.on('error', () => {});
  return conn;
}

export class BullMqIngestionQueue implements IngestionQueuePort {
  private readonly queue: Queue<PollSourceJobPayload>;

  constructor(
    private readonly connection: Redis,
    private readonly logger: LoggerPort,
  ) {
    this.queue = new Queue<PollSourceJobPayload>(POLL_QUEUE_NAME, {
      connection: connection as unknown as ConnectionOptions,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }

  async enqueueSourcePoll(payload: PollSourceJobPayload, dedupBucket?: string): Promise<void> {
    const jobId = dedupBucket
      ? `poll-${payload.sourceId}-${dedupBucket}`
      : `poll-${payload.sourceId}-${Date.now()}`;

    await this.queue.add('poll-source', payload, { jobId });
    this.logger.debug('Enqueued source poll job', {
      sourceId: payload.sourceId,
      trigger: payload.trigger,
      jobId,
    });
  }

  async close(): Promise<void> {
    await this.queue.close();
    this.connection.disconnect();
  }
}

export function createPollWorker(
  connection: Redis,
  pollSourceService: PollSourceService,
  logger: LoggerPort,
  concurrency = 4,
): { readonly worker: Worker<PollSourceJobPayload>; close(): Promise<void> } {
  const worker = new Worker<PollSourceJobPayload>(
    POLL_QUEUE_NAME,
    async (job) => {
      await pollSourceService.pollSource(job.data.sourceId, job.data.userId);
    },
    {
      connection: connection as unknown as ConnectionOptions,
      concurrency,
    },
  );

  worker.on('failed', (job, err) => {
    logger.warn('Source poll worker job failed', {
      jobId: job?.id,
      sourceId: job?.data.sourceId,
      error: err.message,
    });
  });

  return {
    worker,
    async close(): Promise<void> {
      await worker.close();
      connection.disconnect();
    },
  };
}

export class PollScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly pollSourceService: PollSourceService,
    private readonly queue: IngestionQueuePort,
    private readonly logger: LoggerPort,
    private readonly intervalMs = 30_000,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref();
  }

  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const { enqueuedCount } = await this.pollSourceService.scheduleDueSources(this.queue);
      return enqueuedCount;
    } catch (err) {
      this.logger.warn('Poll scheduler tick failed', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return 0;
    } finally {
      this.running = false;
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
