import { NotFoundError, ValidationError } from '../errors.js';
import type {
  AlertHitRecord,
  NotificationChannelRecord,
  NotificationKind,
  SafeNotificationChannel,
} from '../models.js';
import type {
  LoggerPort,
  NotificationChannelRepositoryPort,
  NotificationPort,
} from '../ports/index.js';

const ALLOWED_DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com']);

function isValidDiscordUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      ALLOWED_DISCORD_HOSTS.has(parsed.hostname.toLowerCase()) &&
      parsed.pathname.startsWith('/api/webhooks/')
    );
  } catch {
    return false;
  }
}

export function maskNotificationTarget(channel: NotificationChannelRecord): string {
  if (channel.kind === 'DISCORD') {
    const raw = channel.webhookUrl ?? '';
    const tail = raw.length >= 6 ? raw.slice(-6) : '****';
    return `discord.com/api/webhooks/…${tail}`;
  }
  const chatId = channel.telegramChatId ?? 'unknown';
  const token = channel.telegramToken ?? '';
  const tail = token.length >= 4 ? token.slice(-4) : '****';
  return `Chat ${chatId} (bot …${tail})`;
}

export function toSafeChannel(channel: NotificationChannelRecord): SafeNotificationChannel {
  return {
    id: channel.id,
    kind: channel.kind,
    label: channel.label,
    maskedTarget: maskNotificationTarget(channel),
    isActive: channel.isActive,
    lastSentAt: channel.lastSentAt,
    lastError: channel.lastError,
    createdAt: channel.createdAt,
  };
}

export interface CreateChannelInput {
  readonly userId: string;
  readonly kind: NotificationKind;
  readonly label: string;
  readonly webhookUrl?: string;
  readonly telegramToken?: string;
  readonly telegramChatId?: string;
}

export class NotificationService {
  constructor(
    private readonly channels: NotificationChannelRepositoryPort,
    private readonly notifier: NotificationPort,
    private readonly logger: LoggerPort,
  ) {}

  async listChannels(userId: string): Promise<SafeNotificationChannel[]> {
    const rows = await this.channels.listByUser(userId);
    return rows.map(toSafeChannel);
  }

  async createChannel(input: CreateChannelInput): Promise<SafeNotificationChannel> {
    const label = input.label.trim();
    if (!label) {
      throw new ValidationError('Channel label is required');
    }

    if (input.kind === 'DISCORD') {
      const url = input.webhookUrl?.trim() ?? '';
      if (!isValidDiscordUrl(url)) {
        throw new ValidationError(
          'Discord webhook must be an https://discord.com/api/webhooks/... URL',
        );
      }
      const created = await this.channels.create({
        userId: input.userId,
        kind: 'DISCORD',
        label,
        webhookUrl: url,
        telegramToken: null,
        telegramChatId: null,
      });
      return toSafeChannel(created);
    }

    const token = input.telegramToken?.trim() ?? '';
    const chatId = input.telegramChatId?.trim() ?? '';
    if (!token || !chatId) {
      throw new ValidationError('Telegram bot token and chat ID are required');
    }
    const created = await this.channels.create({
      userId: input.userId,
      kind: 'TELEGRAM',
      label,
      webhookUrl: null,
      telegramToken: token,
      telegramChatId: chatId,
    });
    return toSafeChannel(created);
  }

  async updateChannel(
    id: string,
    userId: string,
    patch: { readonly label?: string; readonly isActive?: boolean },
  ): Promise<SafeNotificationChannel> {
    const existing = await this.channels.findByIdForUser(id, userId);
    if (!existing) {
      throw new NotFoundError('Notification channel not found');
    }
    const updated = await this.channels.updateById(id, {
      ...(patch.label !== undefined ? { label: patch.label.trim() } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
    });
    return toSafeChannel(updated);
  }

  async deleteChannel(id: string, userId: string): Promise<void> {
    const existing = await this.channels.findByIdForUser(id, userId);
    if (!existing) {
      throw new NotFoundError('Notification channel not found');
    }
    await this.channels.deleteById(id);
  }

  async sendTestNotification(
    id: string,
    userId: string,
  ): Promise<{
    readonly ok: boolean;
    readonly error?: string;
    readonly channel: SafeNotificationChannel;
  }> {
    const channel = await this.channels.findByIdForUser(id, userId);
    if (!channel) {
      throw new NotFoundError('Notification channel not found');
    }

    try {
      await this.notifier.send(channel, {
        ruleName: 'Test Alert',
        alertTitle: 'lookOut notifications are connected',
        clusterUrl: null,
        matchedTerms: ['test'],
        isTest: true,
      });
      const updated = await this.channels.updateById(channel.id, {
        lastSentAt: new Date(),
        lastError: null,
      });
      return { ok: true, channel: toSafeChannel(updated) };
    } catch (err) {
      const msg = (err instanceof Error ? err.message : 'Delivery failed').slice(0, 240);
      const updated = await this.channels.updateById(channel.id, { lastError: msg });
      return { ok: false, error: msg, channel: toSafeChannel(updated) };
    }
  }

  async dispatchAlert(userId: string, alert: AlertHitRecord): Promise<void> {
    const active = await this.channels.listActiveByUser(userId);
    if (active.length === 0) return;

    await Promise.allSettled(
      active.map(async (channel) => {
        try {
          await this.notifier.send(channel, {
            ruleName: alert.ruleName ?? 'Keyword rule',
            alertTitle: alert.clusterTitle ?? 'New matched story',
            clusterUrl: alert.clusterUrl ?? null,
            matchedTerms: alert.matchedTerms,
          });
          await this.channels.updateById(channel.id, {
            lastSentAt: new Date(),
            lastError: null,
          });
        } catch (err) {
          const msg = (err instanceof Error ? err.message : 'Delivery failed').slice(0, 240);
          await this.channels.updateById(channel.id, { lastError: msg }).catch(() => {});
          this.logger.warn('Webhook alert delivery failed', {
            channelId: channel.id,
            kind: channel.kind,
            error: msg,
          });
        }
      }),
    );
  }
}
