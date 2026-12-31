import type { NotificationChannelRecord } from '../../application/models.js';
import type {
  NotificationDeliveryPayload,
  NotificationPort,
} from '../../application/ports/index.js';

export class NoopNotificationAdapter implements NotificationPort {
  public readonly sent: Array<{
    readonly channelId: string;
    readonly payload: NotificationDeliveryPayload;
  }> = [];

  async send(
    channel: NotificationChannelRecord,
    payload: NotificationDeliveryPayload,
  ): Promise<void> {
    this.sent.push({ channelId: channel.id, payload });
  }
}
