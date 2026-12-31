import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pause, Play, Send, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { NotificationKind, SafeNotificationChannel } from '../types';
import { formatRelativeTime } from './ClusterCard';

interface WebhooksSectionProps {
  token: string;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function WebhooksSection({ token, onError, onNotice }: WebhooksSectionProps) {
  const [channels, setChannels] = useState<SafeNotificationChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<NotificationKind>('DISCORD');
  const [label, setLabel] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [telegramToken, setTelegramToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    try {
      const res = await api.listNotificationChannels(token);
      setChannels(res.items);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not load notification channels');
    } finally {
      setLoading(false);
    }
  }, [token, onError]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const body =
        kind === 'DISCORD'
          ? { kind: 'DISCORD' as const, label, webhookUrl }
          : { kind: 'TELEGRAM' as const, label, telegramToken, telegramChatId };
      const res = await api.createNotificationChannel(token, body);
      setChannels((prev) => [res.channel, ...prev]);
      setLabel('');
      setWebhookUrl('');
      setTelegramToken('');
      setTelegramChatId('');
      onNotice(`Added ${res.channel.label}`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not add channel');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (ch: SafeNotificationChannel) => {
    setBusyId(ch.id);
    try {
      const res = await api.updateNotificationChannel(token, ch.id, { isActive: !ch.isActive });
      setChannels((prev) => prev.map((c) => (c.id === ch.id ? res.channel : c)));
      onNotice(`${ch.label} ${ch.isActive ? 'paused' : 'resumed'}`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update channel');
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (ch: SafeNotificationChannel) => {
    setBusyId(ch.id);
    try {
      const res = await api.testNotificationChannel(token, ch.id);
      setChannels((prev) => prev.map((c) => (c.id === ch.id ? res.channel : c)));
      if (res.ok) {
        onNotice(`Test sent to ${ch.label}`);
      } else {
        onError(res.error ?? `Test failed for ${ch.label}`);
      }
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Test notification failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ch: SafeNotificationChannel) => {
    setBusyId(ch.id);
    try {
      await api.deleteNotificationChannel(token, ch.id);
      setChannels((prev) => prev.filter((c) => c.id !== ch.id));
      onNotice(`Removed ${ch.label}`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <form className="form-card stack" autoComplete="off" onSubmit={(e) => void handleCreate(e)}>
        <div className="webhook-kind-row">
          <div className="webhook-kind-toggle" role="group" aria-label="Channel type">
            <button
              type="button"
              className={`webhook-kind-btn ${kind === 'DISCORD' ? 'active' : ''}`}
              aria-pressed={kind === 'DISCORD'}
              onClick={() => setKind('DISCORD')}
            >
              Discord
            </button>
            <button
              type="button"
              className={`webhook-kind-btn ${kind === 'TELEGRAM' ? 'active' : ''}`}
              aria-pressed={kind === 'TELEGRAM'}
              onClick={() => setKind('TELEGRAM')}
            >
              Telegram
            </button>
          </div>
          <span className="webhook-hint">URLs and tokens are masked after saving.</span>
        </div>

        <div className="form-row">
          <input
            name="webhookLabel"
            aria-label="Channel label"
            className="input form-grow"
            autoComplete="off"
            data-1p-ignore="true"
            placeholder={kind === 'DISCORD' ? 'Label (e.g. Internships)' : 'Label (e.g. My Phone)'}
            required
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>

        {kind === 'DISCORD' ? (
          <div className="form-row">
            <input
              name="webhookUrl"
              aria-label="Discord webhook URL"
              className="input form-grow"
              type="url"
              autoComplete="off"
              required
              placeholder="https://discord.com/api/webhooks/..."
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? 'Adding...' : 'Add webhook'}
            </button>
          </div>
        ) : (
          <div className="form-row">
            <input
              name="telegramToken"
              aria-label="Telegram bot token"
              className="input form-grow"
              type="password"
              autoComplete="new-password"
              data-1p-ignore="true"
              data-lpignore="true"
              required
              placeholder="Bot token (123456:ABC...)"
              value={telegramToken}
              onChange={(e) => setTelegramToken(e.target.value)}
            />
            <input
              name="telegramChatId"
              aria-label="Telegram chat ID"
              className="input"
              autoComplete="off"
              required
              placeholder="Chat ID"
              value={telegramChatId}
              onChange={(e) => setTelegramChatId(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? 'Adding...' : 'Add bot'}
            </button>
          </div>
        )}
      </form>

      {loading ? (
        <div className="empty-state" style={{ padding: '2.5rem 1rem', fontSize: '0.88rem' }}>
          Loading channels...
        </div>
      ) : channels.length === 0 ? (
        <div className="empty-state" style={{ padding: '2.5rem 1rem', fontSize: '0.88rem' }}>
          No notification channels yet. Add a Discord webhook or Telegram bot to receive matched
          alerts automatically.
        </div>
      ) : (
        <div className="list-section">
          {channels.map((ch) => {
            const isBusy = busyId === ch.id;
            return (
              <div
                key={ch.id}
                className={`list-row list-row-source ${ch.isActive ? '' : 'is-paused'}`}
              >
                <div className="list-row-content">
                  <div className="list-row-title">
                    {ch.label}{' '}
                    <span className="webhook-kind-tag">
                      {ch.kind === 'DISCORD' ? 'Discord' : 'Telegram'}
                    </span>
                  </div>
                  <div className="list-row-sub">{ch.maskedTarget}</div>
                  <div className="source-meta-line">
                    <span>{ch.isActive ? 'Active' : 'Paused'}</span>
                    <span className="meta-sep">·</span>
                    <span>
                      {ch.lastSentAt ? `Sent ${formatRelativeTime(ch.lastSentAt)}` : 'Never sent'}
                    </span>
                  </div>
                  {ch.lastError && <div className="webhook-error-line">{ch.lastError}</div>}
                </div>
                <div className="list-row-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isBusy}
                    onClick={() => void handleTest(ch)}
                    title="Send test alert"
                  >
                    <Send size={13} />
                    Test
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isBusy}
                    onClick={() => void handleToggleActive(ch)}
                    aria-label={ch.isActive ? `Pause ${ch.label}` : `Resume ${ch.label}`}
                    title={ch.isActive ? 'Pause channel' : 'Resume channel'}
                  >
                    {ch.isActive ? <Pause size={13} /> : <Play size={13} />}
                    {ch.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={isBusy}
                    onClick={() => void handleDelete(ch)}
                    aria-label={`Delete ${ch.label}`}
                    title="Delete channel"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
