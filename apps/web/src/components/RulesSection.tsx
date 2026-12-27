import { useEffect, useState, type FormEvent } from 'react';
import { Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type {
  AlertRuleRecord,
  MatchMode,
  RulePreviewResult,
  SourceRecord,
  WatchlistRecord,
} from '../types';

interface RulesSectionProps {
  token: string;
  sources: readonly SourceRecord[];
  watchlists: readonly WatchlistRecord[];
  onChanged: () => Promise<void>;
  onRulesCountChange: (count: number) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function RulesSection({
  token,
  sources,
  watchlists,
  onChanged,
  onRulesCountChange,
  onError,
  onNotice,
}: RulesSectionProps) {
  const [wlName, setWlName] = useState('');
  const [selectedWlId, setSelectedWlId] = useState<string>('');
  const [rules, setRules] = useState<AlertRuleRecord[]>([]);
  const [savingLinks, setSavingLinks] = useState(false);

  const [ruleName, setRuleName] = useState('');
  const [includeCsv, setIncludeCsv] = useState('');
  const [excludeCsv, setExcludeCsv] = useState('');
  const [matchMode, setMatchMode] = useState<MatchMode>('ANY');
  const [wholeWord, setWholeWord] = useState(true);

  const [sampleText, setSampleText] = useState('');
  const [previewResult, setPreviewResult] = useState<RulePreviewResult | null>(null);

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editIncludeCsv, setEditIncludeCsv] = useState('');
  const [editExcludeCsv, setEditExcludeCsv] = useState('');
  const [editMatchMode, setEditMatchMode] = useState<MatchMode>('ANY');
  const [editWholeWord, setEditWholeWord] = useState(true);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);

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
      onRulesCountChange(0);
      return;
    }
    void api
      .listRules(token, selectedWlId)
      .then((res) => {
        setRules(res.items);
        onRulesCountChange(res.items.length);
      })
      .catch((err) => onError(err instanceof ApiError ? err.message : 'Failed to load rules'));
  }, [token, selectedWlId, onError, onRulesCountChange]);

  const selectedWatchlist = watchlists.find((w) => w.id === selectedWlId) ?? null;

  const handleCreateWatchlist = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.createWatchlist(token, {
        name: wlName,
        sourceIds: sources.map((s) => s.id),
      });
      setWlName('');
      setSelectedWlId(res.watchlist.id);
      onNotice(`Created watchlist ${res.watchlist.name}`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not create watchlist');
    }
  };

  const handleToggleLinkedFeed = async (sourceId: string) => {
    if (!selectedWatchlist) return;
    const current = new Set(selectedWatchlist.sourceIds);
    if (current.has(sourceId)) {
      current.delete(sourceId);
    } else {
      current.add(sourceId);
    }
    setSavingLinks(true);
    try {
      await api.setWatchlistSources(token, selectedWatchlist.id, Array.from(current));
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update linked feeds');
    } finally {
      setSavingLinks(false);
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
      onRulesCountChange(refreshed.items.length);
      onNotice('Added keyword rule');
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not create rule');
    }
  };

  const startEditRule = (rule: AlertRuleRecord) => {
    setEditingRuleId(rule.id);
    setEditName(rule.name);
    setEditIncludeCsv(rule.includeTerms.join(', '));
    setEditExcludeCsv(rule.excludeTerms.join(', '));
    setEditMatchMode(rule.matchMode);
    setEditWholeWord(rule.wholeWord);
  };

  const handleSaveRuleEdit = async (e: FormEvent, ruleId: string) => {
    e.preventDefault();
    const includeTerms = editIncludeCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const excludeTerms = editExcludeCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (includeTerms.length === 0) {
      onError('Add at least one include keyword');
      return;
    }
    setBusyRuleId(ruleId);
    try {
      const res = await api.updateRule(token, ruleId, {
        name: editName,
        includeTerms,
        excludeTerms,
        matchMode: editMatchMode,
        wholeWord: editWholeWord,
      });
      setRules((prev) => prev.map((r) => (r.id === ruleId ? res.rule : r)));
      setEditingRuleId(null);
      onNotice(`Updated ${res.rule.name}`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update rule');
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleToggleRuleActive = async (rule: AlertRuleRecord) => {
    setBusyRuleId(rule.id);
    try {
      const res = await api.updateRule(token, rule.id, { isActive: !rule.isActive });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? res.rule : r)));
      onNotice(`${rule.name} ${rule.isActive ? 'paused' : 'resumed'}`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not toggle rule');
    } finally {
      setBusyRuleId(null);
    }
  };

  const handlePreview = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = sampleText.trim();
    if (!trimmed) return;
    try {
      const res = await api.previewRules(token, [trimmed]);
      setPreviewResult(res.results[0] ?? null);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Rule test failed');
    }
  };

  return (
    <div>
      <form
        className="form-row"
        style={{ marginBottom: '1rem' }}
        onSubmit={(e) => void handleCreateWatchlist(e)}
      >
        <input
          name="watchlistName"
          aria-label="New watchlist name"
          className="input form-grow"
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
        <div className="watchlist-picker">
          <select
            name="selectedWatchlist"
            aria-label="Select watchlist"
            className="select form-grow"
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
                  .then(async () => {
                    onNotice(`Deleted watchlist ${selectedWatchlist?.name ?? ''}`.trim());
                    await onChanged();
                  })
                  .catch((err) => onError(err instanceof ApiError ? err.message : 'Delete failed'))
              }
              aria-label="Delete selected watchlist"
              title="Delete watchlist"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      )}

      {selectedWatchlist ? (
        <>
          {sources.length > 0 && (
            <details className="watchlist-sources-box">
              <summary className="tabular">
                Linked feeds ({selectedWatchlist.sourceIds.length}/{sources.length})
              </summary>
              <div className="linked-feeds-list">
                {sources.map((src) => {
                  const checked = selectedWatchlist.sourceIds.includes(src.id);
                  return (
                    <label key={src.id} className="linked-feed-row">
                      <span className="linked-feed-left">
                        <input
                          type="checkbox"
                          name={`linkFeed-${src.id}`}
                          disabled={savingLinks}
                          checked={checked}
                          onChange={() => void handleToggleLinkedFeed(src.id)}
                        />
                        <span className="linked-feed-name">{src.name}</span>
                      </span>
                      <span className="term-text">{src.isActive ? src.kind : 'Paused'}</span>
                    </label>
                  );
                })}
              </div>
            </details>
          )}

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
              placeholder="Include: intern, oa, off-campus"
              required
              value={includeCsv}
              onChange={(e) => setIncludeCsv(e.target.value)}
            />
            <input
              name="excludeTerms"
              aria-label="Exclude keywords"
              className="input"
              placeholder="Exclude (optional): unpaid, us only"
              value={excludeCsv}
              onChange={(e) => setExcludeCsv(e.target.value)}
            />
            <div className="rule-actions">
              <div className="rule-options">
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
                <label className="checkbox-label">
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
              {rules.map((rule) =>
                editingRuleId === rule.id ? (
                  <form
                    key={rule.id}
                    className="rule-row-edit stack"
                    onSubmit={(e) => void handleSaveRuleEdit(e, rule.id)}
                  >
                    <input
                      name={`editRuleName-${rule.id}`}
                      aria-label="Edit rule name"
                      className="input"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                    <input
                      name={`editInclude-${rule.id}`}
                      aria-label="Edit include keywords"
                      className="input"
                      placeholder="Include: intern, oa, off-campus"
                      required
                      value={editIncludeCsv}
                      onChange={(e) => setEditIncludeCsv(e.target.value)}
                    />
                    <input
                      name={`editExclude-${rule.id}`}
                      aria-label="Edit exclude keywords"
                      className="input"
                      placeholder="Exclude (optional): unpaid, us only"
                      value={editExcludeCsv}
                      onChange={(e) => setEditExcludeCsv(e.target.value)}
                    />
                    <div className="rule-actions">
                      <div className="rule-options">
                        <select
                          name={`editMatchMode-${rule.id}`}
                          aria-label="Edit match mode"
                          className="select"
                          value={editMatchMode}
                          onChange={(e) => setEditMatchMode(e.target.value as MatchMode)}
                        >
                          <option value="ANY">Match any</option>
                          <option value="ALL">Match all</option>
                        </select>
                        <label className="checkbox-label">
                          <input
                            name={`editWholeWord-${rule.id}`}
                            type="checkbox"
                            checked={editWholeWord}
                            onChange={(e) => setEditWholeWord(e.target.checked)}
                          />
                          Whole word
                        </label>
                      </div>
                      <div className="row" style={{ gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setEditingRuleId(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={busyRuleId === rule.id}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div
                    key={rule.id}
                    className={`list-row list-row-source ${rule.isActive ? '' : 'is-paused'}`}
                  >
                    <div className="list-row-content">
                      <div className="list-row-title">{rule.name}</div>
                      <div className="term-text" style={{ marginTop: '0.2rem' }}>
                        {rule.isActive ? '' : 'Paused · '}
                        {rule.includeTerms.map((t) => `+${t}`).join('  ')}
                        {rule.excludeTerms.length > 0
                          ? `  ${rule.excludeTerms.map((t) => `-${t}`).join('  ')}`
                          : ''}
                        {' · '}
                        {rule.matchMode === 'ALL' ? 'all' : 'any'}
                      </div>
                    </div>
                    <div className="list-row-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyRuleId === rule.id}
                        onClick={() => void handleToggleRuleActive(rule)}
                        aria-label={rule.isActive ? `Pause ${rule.name}` : `Resume ${rule.name}`}
                        title={rule.isActive ? 'Pause rule' : 'Resume rule'}
                      >
                        {rule.isActive ? <Pause size={13} /> : <Play size={13} />}
                        {rule.isActive ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={busyRuleId === rule.id}
                        onClick={() => startEditRule(rule)}
                        aria-label={`Edit ${rule.name}`}
                        title="Edit rule"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={busyRuleId === rule.id}
                        onClick={() =>
                          void api
                            .deleteRule(token, rule.id)
                            .then(() => api.listRules(token, selectedWlId))
                            .then((res) => {
                              setRules(res.items);
                              onRulesCountChange(res.items.length);
                              onNotice(`Deleted ${rule.name}`);
                            })
                            .catch((err) =>
                              onError(err instanceof ApiError ? err.message : 'Delete failed'),
                            )
                        }
                        aria-label={`Delete ${rule.name}`}
                        title="Delete rule"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ),
              )}
            </div>
          )}

          <details className="subtle-disclosure">
            <summary>Test a sample headline against your rules</summary>
            <form
              className="form-row"
              style={{ marginTop: '0.75rem' }}
              onSubmit={(e) => void handlePreview(e)}
            >
              <input
                name="sampleText"
                aria-label="Sample headline"
                className="input form-grow"
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                placeholder="e.g. Stripe Summer 2027 SWE Intern OA invites"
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
  );
}
