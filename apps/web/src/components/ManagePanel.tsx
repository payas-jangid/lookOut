import { useEffect, useState, type FormEvent } from 'react';
import { Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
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
  sources: readonly SourceRecord[];
  watchlists: readonly WatchlistRecord[];
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
}

export function ManagePanel({ token, sources, watchlists, onChanged, onError }: ManagePanelProps) {
  const [sourceName, setSourceName] = useState('');
  const [sourceKind, setSourceKind] = useState<SourceKind>('REDDIT_RSS');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pollingId, setPollingId] = useState<string | null>(null);

  const [wlName, setWlName] = useState('');
  const [wlDesc, setWlDesc] = useState('');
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
    void api
      .getMetrics()
      .then(setMetrics)
      .catch(() => {});
  }, [sources.length, rules.length]);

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
      const updatedMetrics = await api.getMetrics().catch(() => null);
      if (updatedMetrics) setMetrics(updatedMetrics);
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
        description: wlDesc || undefined,
      });
      setWlName('');
      setWlDesc('');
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
      onError(err instanceof ApiError ? err.message : 'Could not create alert rule');
    }
  };

  const handlePreview = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.previewRules(token, [sampleText]);
      setPreviewResult(res.results[0] ?? null);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Rule preview failed');
    }
  };

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="grid-2">
        {/* Sources Column */}
        <section className="card-panel stack">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Feed Sources</h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              Subreddit <code>.rss</code>, Hacker News, GitHub <code>.atom</code>, or standard
              RSS/Atom feeds.
            </p>
          </div>

          <form className="stack" onSubmit={(e) => void handleCreateSource(e)}>
            <div className="row">
              <input
                name="sourceName"
                aria-label="Source name"
                className="input"
                style={{ flex: 1, minWidth: 140 }}
                placeholder="Name (e.g. r/developersIndia)"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
              />
              <select
                name="sourceKind"
                aria-label="Source type"
                className="select"
                value={sourceKind}
                onChange={(e) => setSourceKind(e.target.value as SourceKind)}
              >
                <option value="REDDIT_RSS">Reddit RSS</option>
                <option value="HACKER_NEWS">Hacker News</option>
                <option value="GITHUB_ATOM">GitHub Atom</option>
                <option value="RSS">Standard RSS</option>
                <option value="MOCK">Mock Fixture</option>
              </select>
            </div>
            <div className="row">
              <input
                name="sourceUrl"
                aria-label="Source feed URL"
                className="input"
                style={{ flex: 1 }}
                type="url"
                required
                placeholder="https://www.reddit.com/r/developersIndia/new/.rss"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Add
              </button>
            </div>
          </form>

          <div className="stack">
            {sources.length === 0 ? (
              <div style={{ fontSize: '0.85rem', color: 'var(--ink-subtle)' }}>
                No sources added yet.
              </div>
            ) : (
              sources.map((src) => (
                <div
                  key={src.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '0.65rem 0.75rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: '0.4rem' }}>
                      <strong style={{ fontSize: '0.88rem' }}>{src.name}</strong>
                      <span className="mono-tag">{src.kind}</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--ink-subtle)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 260,
                      }}
                    >
                      {src.canonicalUrl}
                    </div>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={pollingId === src.id}
                      onClick={() => void handlePollSource(src.id)}
                      title="Poll this source now"
                    >
                      <RefreshCw size={13} /> {pollingId === src.id ? 'Polling...' : 'Poll'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        void api
                          .deleteSource(token, src.id)
                          .then(onChanged)
                          .catch((err) =>
                            onError(err instanceof ApiError ? err.message : 'Delete failed'),
                          )
                      }
                      aria-label={`Delete ${src.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Watchlists & Rules Column */}
        <section className="card-panel stack">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Watchlists & Keyword Rules</h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
              Compiled into a single linear-pass Aho-Corasick automaton.
            </p>
          </div>

          <form className="row" onSubmit={(e) => void handleCreateWatchlist(e)}>
            <input
              name="watchlistName"
              aria-label="Watchlist name"
              className="input"
              style={{ flex: 1, minWidth: 130 }}
              placeholder="Watchlist name"
              required
              value={wlName}
              onChange={(e) => setWlName(e.target.value)}
            />
            <input
              name="watchlistDescription"
              aria-label="Watchlist description"
              className="input"
              style={{ flex: 1, minWidth: 130 }}
              placeholder="Optional description"
              value={wlDesc}
              onChange={(e) => setWlDesc(e.target.value)}
            />
            <button type="submit" className="btn btn-sm">
              <Plus size={14} /> Watchlist
            </button>
          </form>

          {watchlists.length > 0 && (
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row" style={{ flex: 1 }}>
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
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      void api
                        .deleteWatchlist(token, selectedWlId)
                        .then(onChanged)
                        .catch((err) =>
                          onError(err instanceof ApiError ? err.message : 'Delete failed'),
                        )
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          )}

          {selectedWlId && (
            <form className="stack" onSubmit={(e) => void handleCreateRule(e)}>
              <input
                name="ruleName"
                aria-label="Rule name"
                className="input"
                placeholder="Rule name (e.g. 2027 SWE & OA)"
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
                <div className="row">
                  <select
                    name="matchMode"
                    aria-label="Match mode"
                    className="select"
                    value={matchMode}
                    onChange={(e) => setMatchMode(e.target.value as MatchMode)}
                  >
                    <option value="ANY">Match ANY term</option>
                    <option value="ALL">Match ALL terms</option>
                  </select>
                  <label className="row" style={{ fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      name="wholeWord"
                      type="checkbox"
                      checked={wholeWord}
                      onChange={(e) => setWholeWord(e.target.checked)}
                    />
                    Whole-word
                  </label>
                </div>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Plus size={14} /> Add Rule
                </button>
              </div>
            </form>
          )}

          <div className="stack">
            {rules.map((rule) => (
              <div
                key={rule.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: '0.6rem 0.75rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                    {rule.name}{' '}
                    <span className="mono-tag">
                      {rule.matchMode} · {rule.wholeWord ? 'word' : 'substr'}
                    </span>
                  </div>
                  <div className="row" style={{ gap: '0.3rem', marginTop: '0.3rem' }}>
                    {rule.includeTerms.map((t) => (
                      <span key={t} className="term-chip">
                        +{t}
                      </span>
                    ))}
                    {rule.excludeTerms.map((t) => (
                      <span
                        key={t}
                        className="term-chip"
                        style={{ background: 'var(--rose-soft)', color: 'var(--rose-ink)' }}
                      >
                        -{t}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() =>
                    void api
                      .deleteRule(token, rule.id)
                      .then(() => api.listRules(token, selectedWlId))
                      .then((res) => setRules(res.items))
                      .catch((err) =>
                        onError(err instanceof ApiError ? err.message : 'Delete failed'),
                      )
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Live Aho-Corasick Rule Tester & Stage Metrics */}
      <div className="grid-2">
        <section className="card-panel stack">
          <h3 style={{ margin: 0, fontSize: '0.96rem' }}>Live Aho-Corasick Rule Tester</h3>
          <form className="row" onSubmit={(e) => void handlePreview(e)}>
            <input
              name="sampleText"
              aria-label="Sample headline"
              className="input"
              style={{ flex: 1 }}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              placeholder="Test a sample headline against your active rules..."
            />
            <button type="submit" className="btn btn-sm">
              <Play size={13} /> Test
            </button>
          </form>
          {previewResult && (
            <div style={{ fontSize: '0.84rem' }}>
              {previewResult.matches.length === 0 ? (
                <span style={{ color: 'var(--ink-subtle)' }}>No active rules matched.</span>
              ) : (
                <div className="row">
                  {previewResult.matches.map((m) => (
                    <span key={m.ruleId} className="term-chip">
                      {m.ruleName}: {m.matchedIncludeTerms.join(', ')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="card-panel stack">
          <h3 style={{ margin: 0, fontSize: '0.96rem' }}>Pipeline Telemetry (/metrics/json)</h3>
          {!metrics || Object.keys(metrics.histograms).length === 0 ? (
            <span style={{ fontSize: '0.84rem', color: 'var(--ink-subtle)' }}>
              Poll a source to observe live stage latencies.
            </span>
          ) : (
            <div className="row" style={{ gap: '0.45rem' }}>
              {Object.entries(metrics.histograms)
                .filter(([name]) => name.startsWith('ingest_stage_'))
                .concat(
                  Object.entries(metrics.histograms).filter(
                    ([name]) => !name.startsWith('ingest_stage_'),
                  ),
                )
                .slice(0, 5)
                .map(([name, stats]) => (
                  <span key={name} className="mono-tag">
                    {name}: p95 {stats.p95Ms.toFixed(2)}ms ({stats.count}×)
                  </span>
                ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
