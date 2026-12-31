import type { NotificationChannelRecord } from '../models.js';

export interface NotificationDeliveryPayload {
  readonly ruleName: string;
  readonly alertTitle: string;
  readonly clusterUrl: string | null;
  readonly matchedTerms: readonly string[];
  readonly isTest?: boolean;
}

export interface NotificationPort {
  send(channel: NotificationChannelRecord, payload: NotificationDeliveryPayload): Promise<void>;
}
