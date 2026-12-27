import { useState, type FormEvent } from 'react';
import { Pause, Play, RefreshCw, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { SourceKind, SourceRecord } from '../types';
import { POLL_INTERVAL_OPTIONS, formatPollSummary } from '../utils/formatters';
import { formatRelativeTime } from './ClusterCard';

interface FeedsSectionProps {
  token: string;
  sources: readonly SourceRecord[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function FeedsSection({ token, sources, onChanged, onError, onNotice }: FeedsSectionProps) {
  const [sourceName, setSourceName] = useState('');
  const [sourceKind, setSourceKind] = useState<SourceKind>('RSS');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCreateSource = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.createSource(token, {
        name: sourceName,
        kind: sourceKind,
        url: sourceUrl,
      });
      setSourceName('');
      setSourceUrl('');
      onNotice(`Added ${res.source.name}`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not add feed');
    }
  };

  const handlePollSource = async (src: SourceRecord) => {
    setPollingId(src.id);
    try {
      const res = await api.pollSource(token, src.id);
      onNotice(`${src.name}: ${formatPollSummary(res.outcome)}`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : `${src.name} poll failed`);
    } finally {
      setPollingId(null);
    }
  };

  const handleToggleActive = async (src: SourceRecord) => {
    setBusyId(src.id);
    try {
      await api.updateSource(token, src.id, { isActive: !src.isActive });
      onNotice(`${src.name} ${src.isActive ? 'paused' : 'resumed'}`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update feed');
    } finally {
      setBusyId(null);
    }
  };

  const handleIntervalChange = async (src: SourceRecord, pollIntervalSec: number) => {
    setBusyId(src.id);
    try {
      await api.updateSource(token, src.id, { pollIntervalSec });
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update poll interval');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <form className="form-card stack" onSubmit={(e) => void handleCreateSource(e)}>
        <div className="form-row">
          <input
            name="sourceName"
            aria-label="Feed name"
            className="input form-grow"
            placeholder="Name (e.g. Lobsters)"
            required
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
          />
          <select
            name="sourceKind"
            aria-label="Feed type"
            className="select"
            value={sourceKind}
            onChange={(e) => setSourceKind(e.target.value as SourceKind)}
          >
            <option value="RSS">RSS / Atom</option>
            <option value="HACKER_NEWS">Hacker News</option>
            <option value="GITHUB_ATOM">GitHub Atom</option>
            <option value="REDDIT_RSS">Reddit RSS</option>
            <option value="MOCK">Mock Fixture</option>
          </select>
        </div>
        <div className="form-row">
          <input
            name="sourceUrl"
            aria-label="Feed URL"
            className="input form-grow"
            type="url"
            required
            placeholder="https://lobste.rs/rss"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Add feed
          </button>
        </div>
      </form>

      {sources.length === 0 ? (
        <div className="empty-state" style={{ padding: '2.5rem 1rem', fontSize: '0.88rem' }}>
          No feeds added yet.
        </div>
      ) : (
        <div className="list-section">
          {sources.map((src) => {
            const isBusy = busyId === src.id || pollingId === src.id;
            const intervalKnown = POLL_INTERVAL_OPTIONS.some(
              (o) => o.value === src.pollIntervalSec,
            );
            return (
              <div
                key={src.id}
                className={`list-row list-row-source ${src.isActive ? '' : 'is-paused'}`}
              >
                <div className="list-row-content">
                  <div className="list-row-title">{src.name}</div>
                  <div className="list-row-sub">{src.canonicalUrl}</div>
                  <div className="source-meta-line">
                    <span>{src.isActive ? 'Active' : 'Paused'}</span>
                    <span className="meta-sep">·</span>
                    <span>
                      {src.lastPolledAt
                        ? `Polled ${formatRelativeTime(src.lastPolledAt)}`
                        : 'Never polled'}
                    </span>
                  </div>
                </div>
                <div className="list-row-actions">
                  <select
                    name={`pollInterval-${src.id}`}
                    aria-label={`Poll interval for ${src.name}`}
                    className="select select-compact"
                    disabled={isBusy}
                    value={src.pollIntervalSec}
                    onChange={(e) => void handleIntervalChange(src, Number(e.target.value))}
                  >
                    {!intervalKnown && (
                      <option value={src.pollIntervalSec}>
                        {Math.round(src.pollIntervalSec / 60)}m
                      </option>
                    )}
                    {POLL_INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isBusy}
                    onClick={() => void handleToggleActive(src)}
                    aria-label={src.isActive ? `Pause ${src.name}` : `Resume ${src.name}`}
                    title={src.isActive ? 'Pause feed' : 'Resume feed'}
                  >
                    {src.isActive ? <Pause size={13} /> : <Play size={13} />}
                    {src.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={isBusy}
                    onClick={() => void handlePollSource(src)}
                    title="Poll feed now"
                  >
                    <RefreshCw size={13} />
                    {pollingId === src.id ? 'Polling...' : 'Poll'}
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={isBusy}
                    onClick={() =>
                      void api
                        .deleteSource(token, src.id)
                        .then(async () => {
                          onNotice(`Removed ${src.name}`);
                          await onChanged();
                        })
                        .catch((err) =>
                          onError(err instanceof ApiError ? err.message : 'Delete failed'),
                        )
                    }
                    aria-label={`Delete ${src.name}`}
                    title="Delete feed"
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
