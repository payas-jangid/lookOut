import type { AlertHitRecord, ClusterRecord } from '../models.js';

export type RealtimeEvent =
  | {
      readonly type: 'alert.created';
      readonly userId: string;
      readonly alert: AlertHitRecord;
    }
  | {
      readonly type: 'cluster.updated';
      readonly userId: string;
      readonly cluster: ClusterRecord;
      readonly isNew: boolean;
    };

export type RealtimeEventHandler = (event: RealtimeEvent) => void;

export interface RealtimeEventBusPort {
  publish(event: RealtimeEvent): Promise<void>;
  subscribe(handler: RealtimeEventHandler): () => void;
  close(): Promise<void>;
}
