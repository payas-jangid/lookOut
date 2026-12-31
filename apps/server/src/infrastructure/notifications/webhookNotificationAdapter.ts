import type { NotificationChannelRecord } from '../../application/models.js';
import type {
  NotificationDeliveryPayload,
  NotificationPort,
} from '../../application/ports/index.js';

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const ALLOWED_DISCORD_HOSTS = new Set(['discord.com', 'discordapp.com']);

export function isValidDiscordWebhookUrl(raw: string): boolean {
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

export class WebhookNotificationAdapter implements NotificationPort {
  constructor(
    private readonly fetchFn: FetchFn = fetch,
    private readonly timeoutMs = 5000,
  ) {}

  async send(
    channel: NotificationChannelRecord,
    payload: NotificationDeliveryPayload,
  ): Promise<void> {
    if (channel.kind === 'DISCORD') {
      await this.sendDiscord(channel, payload);
      return;
    }
    await this.sendTelegram(channel, payload);
  }

  private async sendDiscord(
    channel: NotificationChannelRecord,
    payload: NotificationDeliveryPayload,
  ): Promise<void> {
    const url = channel.webhookUrl?.trim();
    if (!url || !isValidDiscordWebhookUrl(url)) {
      throw new Error('Invalid Discord webhook URL');
    }

    const terms = payload.matchedTerms.length > 0 ? payload.matchedTerms.join(', ') : '—';
    const body = {
      username: 'lookOut',
      embeds: [
        {
          title: payload.alertTitle.slice(0, 250),
          ...(payload.clusterUrl ? { url: payload.clusterUrl } : {}),
          description: payload.isTest
            ? 'Test alert delivered from lookOut.'
            : `Rule: **${payload.ruleName}**\nMatched: \`${terms}\``,
          color: 0xf4f4f5,
          timestamp: new Date().toISOString(),
        },
      ],
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Discord webhook returned HTTP ${res.status}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendTelegram(
    channel: NotificationChannelRecord,
    payload: NotificationDeliveryPayload,
  ): Promise<void> {
    const token = channel.telegramToken?.trim();
    const chatId = channel.telegramChatId?.trim();
    if (!token || !chatId) {
      throw new Error('Missing Telegram bot token or chat ID');
    }

    const terms = payload.matchedTerms.length > 0 ? payload.matchedTerms.join(', ') : '—';
    const lines = [
      payload.isTest ? 'lookOut test alert' : `lookOut alert · ${payload.ruleName}`,
      payload.alertTitle,
      ...(payload.isTest ? [] : [`Matched: ${terms}`]),
      ...(payload.clusterUrl ? [payload.clusterUrl] : []),
    ];

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: lines.join('\n'),
          disable_web_page_preview: false,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Telegram API returned HTTP ${res.status}`);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
