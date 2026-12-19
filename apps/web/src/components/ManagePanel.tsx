import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type {
  AlertRuleRecord,
  MatchMode,
  MetricsSnapshot,
  RulePreviewResult,
  SourceKind,
  SourceRecord,
  WatchlistRecord,
} from '../types';

interface ManagePanelProps {
  token: string;
  username: string;
  sources: readonly SourceRecord[];
  watchlists: readonly WatchlistRecord[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

type ManageTab = 'feeds' | 'rules' | 'metrics';

export function ManagePanel({
  token,
  username,
  sources,
  watchlists,
  onChanged,
  onError,
}: ManagePanelProps) {
  const [tab, setTab] = useState<ManageTab>('feeds');

  const [sourceName, setSourceName] = useState('');
  const [sourceKind, setSourceKind] = useState<SourceKind>('RSS');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pollingId, setPollingId] = useState<string | null>(null);

  const [wlName, setWlName] = useState('');
  const [selectedWlId, setSelectedWlId] = useState<string>('');
  const [rules, setRules] = useState<AlertRuleRecord[]>([]);

  const [ruleName, setRuleName] = useState('');
  const [includeCsv, setIncludeCsv] = useState('');
  const [excludeCsv, setExcludeCsv] = useState('');
  const [matchMode, setMatchMode] = useState<MatchMode>('ANY');
  const [wholeWord, setWholeWord] = useState(true);

  const [sampleText, setSampleText] = useState(
    'Atlassian off-campus OA invites out for 2027 SWE Intern',
  );
  const [previewResult, setPreviewResult] = useState<RulePreviewResult | null>(null);
  const [metrics, setMetrics] = useState<MetricsSnapshot | null>(null);

  useEffect(() => {
    if (!selectedWlId && watchlists.length > 0) {
      setSelectedWlId(watchlists[0]!.id);
    } else if (selectedWlId && !watchlists.some((w) => w.id === selectedWlId)) {
      setSelectedWlId(watchlists[0]?.id ?? '');
    }
  }, [watchlists, selectedWlId]);

  useEffect(() => {
    if (!selectedWlId) {
      setRules([]);
      return;
    }
    void api
      .listRules(token, selectedWlId)
      .then((res) => setRules(res.items))
      .catch((err) => onError(err instanceof ApiError ? err.message : 'Failed to load rules'));
  }, [token, selectedWlId, onError]);

  useEffect(() => {
    if (tab !== 'metrics') return;
    void api
      .getMetrics()
      .then(setMetrics)
      .catch(() => {});
  }, [tab, sources.length, rules.length]);

  const handleCreateSource = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.createSource(token, {
        name: sourceName,
        kind: sourceKind,
        url: sourceUrl,
      });
      setSourceName('');
      setSourceUrl('');
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not add source');
    }
  };

  const handlePollSource = async (id: string) => {
    setPollingId(id);
    try {
      await api.pollSource(token, id);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Source poll failed');
    } finally {
      setPollingId(null);
    }
  };

  const handleCreateWatchlist = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.createWatchlist(token, {
        name: wlName,
        sourceIds: sources.map((s) => s.id),
      });
      setWlName('');
      setSelectedWlId(res.watchlist.id);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not create watchlist');
    }
  };

  const handleCreateRule = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedWlId) return;
    const includeTerms = includeCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const excludeTerms = excludeCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (includeTerms.length === 0) {
      onError('Add at least one include keyword');
      return;
    }

    try {
      await api.createRule(token, selectedWlId, {
        name: ruleName,
        includeTerms,
        excludeTerms,
        matchMode,
        wholeWord,
      });
      setRuleName('');
      setIncludeCsv('');
      setExcludeCsv('');
      const refreshed = await api.listRules(token, selectedWlId);
      setRules(refreshed.items);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not create rule');
    }
  };

  const handlePreview = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.previewRules(token, [sampleText]);
      setPreviewResult(res.results[0] ?? null);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Rule test failed');
    }
  };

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
            Watchlists & Rules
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
        <span className="count-label">{username}</span>
      </div>

      {tab === 'feeds' && (
        <div>
          <form className="form-card stack" onSubmit={(e) => void handleCreateSource(e)}>
            <div className="row">
              <input
                name="sourceName"
                aria-label="Feed name"
                className="input"
                style={{ flex: 1, minWidth: 160 }}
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
            <div className="row">
              <input
                name="sourceUrl"
                aria-label="Feed URL"
                className="input"
                style={{ flex: 1 }}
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
              {sources.map((src) => (
                <div key={src.id} className="list-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="list-row-title">{src.name}</div>
                    <div className="list-row-sub">{src.canonicalUrl}</div>
                  </div>
                  <div className="row" style={{ gap: '0.25rem', flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={pollingId === src.id}
                      onClick={() => void handlePollSource(src.id)}
                      title="Poll feed now"
                    >
                      <RefreshCw size={13} />
                      {pollingId === src.id ? 'Polling...' : 'Poll'}
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() =>
                        void api
                          .deleteSource(token, src.id)
                          .then(onChanged)
                          .catch((err) =>
                            onError(err instanceof ApiError ? err.message : 'Delete failed'),
                          )
                      }
                      aria-label={`Delete ${src.name}`}
                      title="Delete feed"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'rules' && (
        <div>
          <form
            className="row"
            style={{ marginBottom: '1rem' }}
            onSubmit={(e) => void handleCreateWatchlist(e)}
          >
            <input
              name="watchlistName"
              aria-label="New watchlist name"
              className="input"
              style={{ flex: 1, minWidth: 160 }}
              placeholder="New watchlist name"
              required
              value={wlName}
              onChange={(e) => setWlName(e.target.value)}
            />
            <button type="submit" className="btn btn-sm">
              Add watchlist
            </button>
          </form>

          {watchlists.length > 0 && (
            <div className="row" style={{ marginBottom: '1rem', flexWrap: 'nowrap' }}>
              <select
                name="selectedWatchlist"
                aria-label="Select watchlist"
                className="select"
                style={{ flex: 1 }}
                value={selectedWlId}
                onChange={(e) => setSelectedWlId(e.target.value)}
              >
                {watchlists.map((wl) => (
                  <option key={wl.id} value={wl.id}>
                    {wl.name}
                  </option>
                ))}
              </select>
              {selectedWlId && (
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() =>
                    void api
                      .deleteWatchlist(token, selectedWlId)
                      .then(onChanged)
                      .catch((err) =>
                        onError(err instanceof ApiError ? err.message : 'Delete failed'),
                      )
                  }
                  aria-label="Delete selected watchlist"
                  title="Delete watchlist"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          )}

          {selectedWlId ? (
            <>
              <form className="form-card stack" onSubmit={(e) => void handleCreateRule(e)}>
                <input
                  name="ruleName"
                  aria-label="Rule name"
                  className="input"
                  placeholder="Rule name (e.g. Summer 2027 SWE)"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                />
                <input
                  name="includeTerms"
                  aria-label="Include keywords"
                  className="input"
                  placeholder="Include keywords (comma-separated): intern, oa, off-campus"
                  required
                  value={includeCsv}
                  onChange={(e) => setIncludeCsv(e.target.value)}
                />
                <input
                  name="excludeTerms"
                  aria-label="Exclude keywords"
                  className="input"
                  placeholder="Exclude keywords (optional): unpaid, us only"
                  value={excludeCsv}
                  onChange={(e) => setExcludeCsv(e.target.value)}
                />
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div className="row" style={{ gap: '0.75rem' }}>
                    <select
                      name="matchMode"
                      aria-label="Match mode"
                      className="select"
                      value={matchMode}
                      onChange={(e) => setMatchMode(e.target.value as MatchMode)}
                    >
                      <option value="ANY">Match any</option>
                      <option value="ALL">Match all</option>
                    </select>
                    <label
                      className="row"
                      style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', cursor: 'pointer' }}
                    >
                      <input
                        name="wholeWord"
                        type="checkbox"
                        checked={wholeWord}
                        onChange={(e) => setWholeWord(e.target.checked)}
                      />
                      Whole word
                    </label>
                  </div>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Add rule
                  </button>
                </div>
              </form>

              {rules.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem', fontSize: '0.88rem' }}>
                  No keyword rules for this watchlist yet.
                </div>
              ) : (
                <div className="list-section">
                  {rules.map((rule) => (
                    <div key={rule.id} className="list-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="list-row-title">{rule.name}</div>
                        <div className="term-text" style={{ marginTop: '0.2rem' }}>
                          {rule.includeTerms.map((t) => `+${t}`).join('  ')}
                          {rule.excludeTerms.length > 0
                            ? `  ${rule.excludeTerms.map((t) => `-${t}`).join('  ')}`
                            : ''}
                          {' · '}
                          {rule.matchMode === 'ALL' ? 'all' : 'any'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() =>
                          void api
                            .deleteRule(token, rule.id)
                            .then(() => api.listRules(token, selectedWlId))
                            .then((res) => setRules(res.items))
                            .catch((err) =>
                              onError(err instanceof ApiError ? err.message : 'Delete failed'),
                            )
                        }
                        aria-label={`Delete ${rule.name}`}
                        title="Delete rule"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <details className="subtle-disclosure">
                <summary>Test a sample headline against your rules</summary>
                <form
                  className="row"
                  style={{ marginTop: '0.75rem' }}
                  onSubmit={(e) => void handlePreview(e)}
                >
                  <input
                    name="sampleText"
                    aria-label="Sample headline"
                    className="input"
                    style={{ flex: 1 }}
                    value={sampleText}
                    onChange={(e) => setSampleText(e.target.value)}
                    placeholder="Type a headline..."
                  />
                  <button type="submit" className="btn btn-sm">
                    Test
                  </button>
                </form>
                {previewResult && (
                  <p
                    style={{
                      margin: '0.6rem 0 0',
                      fontSize: '0.82rem',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    {previewResult.matches.length === 0
                      ? 'No rules matched.'
                      : previewResult.matches
                          .map((m) => `${m.ruleName} (${m.matchedIncludeTerms.join(', ')})`)
                          .join(' · ')}
                  </p>
                )}
              </details>
            </>
          ) : (
            <div className="empty-state" style={{ padding: '2rem 1rem', fontSize: '0.88rem' }}>
              Create a watchlist above to add keyword rules.
            </div>
          )}
        </div>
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
                    style={{ color: 'var(--ink-muted)', fontSize: '0.82rem' }}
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
