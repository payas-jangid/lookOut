import { Redis } from 'ioredis';
import type {
  LoggerPort,
  RealtimeEvent,
  RealtimeEventBusPort,
  RealtimeEventHandler,
} from '../../application/ports/index.js';

const CHANNEL_NAME = 'lookout:events';

export class RedisPubSubEventBus implements RealtimeEventBusPort {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly handlers = new Set<RealtimeEventHandler>();
  private subscribed = false;

  constructor(
    redisUrl: string,
    private readonly logger: LoggerPort,
  ) {
    this.pub = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
    });
    this.sub = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });

    this.pub.on('error', (err) => {
      this.logger.warn('Redis Pub/Sub publisher error', { error: err.message });
    });
    this.sub.on('error', (err) => {
      this.logger.warn('Redis Pub/Sub subscriber error', { error: err.message });
    });

    this.sub.on('message', (channel, raw) => {
      if (channel !== CHANNEL_NAME) return;
      try {
        const event = JSON.parse(raw) as RealtimeEvent;
        for (const handler of this.handlers) {
          try {
            handler(event);
          } catch (err) {
            this.logger.warn('Realtime subscriber handler failed', {
              error: err instanceof Error ? err.message : 'Unknown error',
            });
          }
        }
      } catch (err) {
        this.logger.warn('Failed to parse Redis Pub/Sub event', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    });
  }

  async connect(): Promise<void> {
    if (this.pub.status === 'wait') {
      await this.pub.connect();
    }
    if (this.sub.status === 'wait') {
      await this.sub.connect();
    }
    if (!this.subscribed) {
      await this.sub.subscribe(CHANNEL_NAME);
      this.subscribed = true;
    }
  }

  async publish(event: RealtimeEvent): Promise<void> {
    try {
      if (this.pub.status === 'wait') {
        await this.pub.connect();
      }
      await this.pub.publish(CHANNEL_NAME, JSON.stringify(event));
    } catch (err) {
      this.logger.warn('Failed to publish realtime event to Redis', {
        type: event.type,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  subscribe(handler: RealtimeEventHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async close(): Promise<void> {
    this.handlers.clear();
    if (this.subscribed) {
      await this.sub.unsubscribe(CHANNEL_NAME).catch(() => {});
      this.subscribed = false;
    }
    this.pub.disconnect();
    this.sub.disconnect();
  }
}
