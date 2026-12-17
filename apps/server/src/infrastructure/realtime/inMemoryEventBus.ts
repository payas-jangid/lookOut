import type {
  RealtimeEvent,
  RealtimeEventBusPort,
  RealtimeEventHandler,
} from '../../application/ports/index.js';

export class InMemoryEventBus implements RealtimeEventBusPort {
  private readonly handlers = new Set<RealtimeEventHandler>();

  async publish(event: RealtimeEvent): Promise<void> {
    for (const handler of this.handlers) {
      try {
        handler(event);
      } catch {
        // Isolate subscriber exceptions so one listener never blocks others
      }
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
  }
}
