import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { MetricsSnapshot, SourceRecord, WatchlistRecord } from '../types';
import { FeedsSection } from './FeedsSection';
import { RulesSection } from './RulesSection';
import { WebhooksSection } from './WebhooksSection';

interface ManagePanelProps {
  token: string;
  username: string;
  sources: readonly SourceRecord[];
  watchlists: readonly WatchlistRecord[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

type ManageTab = 'feeds' | 'rules' | 'webhooks' | 'metrics';

export function ManagePanel({
  token,
  username,
  sources,
  watchlists,
  onChanged,
  onError,
  onNotice,
}: ManagePanelProps) {
  const [tab, setTab] = useState<ManageTab>('feeds');
  const [rulesCount, setRulesCount] = useState(0);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);

  const handleRulesCountChange = useCallback((count: number) => setRulesCount(count), []);

  useEffect(() => {
    if (tab !== 'metrics') return;
    void api
      .getMetrics()
      .then(setMetrics)
      .catch(() => {});
  }, [tab, sources.length, rulesCount]);

  const histogramEntries = metrics
    ? Object.entries(metrics.histograms)
        .filter(([name]) => name.startsWith('ingest_stage_'))
        .concat(
          Object.entries(metrics.histograms).filter(([name]) => !name.startsWith('ingest_stage_')),
        )
    : [];

  return (
    <div>
      <div className="tabs-bar">
        <div className="tabs-list" role="tablist" aria-label="Source settings">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'feeds'}
            className={`tab-btn ${tab === 'feeds' ? 'active' : ''}`}
            onClick={() => setTab('feeds')}
          >
            Feeds
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rules'}
            className={`tab-btn ${tab === 'rules' ? 'active' : ''}`}
            onClick={() => setTab('rules')}
          >
            Rules
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'webhooks'}
            className={`tab-btn ${tab === 'webhooks' ? 'active' : ''}`}
            onClick={() => setTab('webhooks')}
          >
            Webhooks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'metrics'}
            className={`tab-btn ${tab === 'metrics' ? 'active' : ''}`}
            onClick={() => setTab('metrics')}
          >
            Metrics
          </button>
        </div>
        <span className="count-label manage-username">{username}</span>
      </div>

      {tab === 'feeds' && (
        <FeedsSection
          token={token}
          sources={sources}
          onChanged={onChanged}
          onError={onError}
          onNotice={onNotice}
        />
      )}

      {tab === 'rules' && (
        <RulesSection
          token={token}
          sources={sources}
          watchlists={watchlists}
          onChanged={onChanged}
          onRulesCountChange={handleRulesCountChange}
          onError={onError}
          onNotice={onNotice}
        />
      )}

      {tab === 'webhooks' && (
        <WebhooksSection token={token} onError={onError} onNotice={onNotice} />
      )}

      {tab === 'metrics' && (
        <div>
          {histogramEntries.length === 0 ? (
            <div className="empty-state" style={{ padding: '2.5rem 1rem', fontSize: '0.88rem' }}>
              Poll a feed to record pipeline latency metrics.
            </div>
          ) : (
            <div className="metrics-grid">
              {histogramEntries.slice(0, 8).map(([name, stats]) => (
                <div key={name} className="metrics-row">
                  <span className="mono-label">{name}</span>
                  <span
                    className="tabular"
                    style={{ color: 'var(--ink-muted)', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                  >
                    p95 {stats.p95Ms.toFixed(2)}ms · {stats.count}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
