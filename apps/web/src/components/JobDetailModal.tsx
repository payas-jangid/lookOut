import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Pencil,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { FitCheckStatus, FitVerdict, JobMatchReport, JobStatus } from '../types';

interface JobDetailModalProps {
  token: string;
  report: JobMatchReport | null;
  onClose: () => void;
  onUpdated: (next: JobMatchReport) => void;
  onDeleted: (jobId: string) => void;
  onOpenResume: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function formatFitLabel(verdict: FitVerdict): string {
  switch (verdict) {
    case 'GOOD_FIT':
      return 'Good fit';
    case 'PARTIAL_FIT':
      return 'Partial fit';
    case 'NOT_ELIGIBLE':
      return 'Not eligible';
    case 'NEEDS_PROFILE':
      return 'Set profile';
  }
}

function fitBadgeClass(verdict: FitVerdict): string {
  switch (verdict) {
    case 'GOOD_FIT':
      return 'status-pill status-pass';
    case 'PARTIAL_FIT':
      return 'status-pill status-warn';
    case 'NOT_ELIGIBLE':
      return 'status-pill status-fail';
    case 'NEEDS_PROFILE':
      return 'status-pill status-info';
  }
}

function CheckIcon({ status }: { status: FitCheckStatus }) {
  if (status === 'pass') return <CheckCircle2 size={14} className="icon-pass" />;
  if (status === 'warn') return <AlertTriangle size={14} className="icon-warn" />;
  if (status === 'fail') return <XCircle size={14} className="icon-fail" />;
  return <Info size={14} className="icon-info" />;
}

export function JobDetailModal({
  token,
  report,
  onClose,
  onUpdated,
  onDeleted,
  onOpenResume,
  onError,
  onNotice,
}: JobDetailModalProps) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editApplyUrl, setEditApplyUrl] = useState('');
  const [editBatches, setEditBatches] = useState('');
  const [editRequired, setEditRequired] = useState('');
  const [editNotes, setEditNotes] = useState('');

  useEffect(() => {
    if (!report) return;
    setEditing(false);
    setEditApplyUrl(report.job.applyUrl ?? '');
    setEditBatches(report.job.eligibleBatches.join(', '));
    setEditRequired(report.job.requiredSkills.join(', '));
    setEditNotes(report.job.notes ?? '');
  }, [report]);

  useEffect(() => {
    if (!report) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [report, onClose]);

  if (!report) return null;

  const { job, fitVerdict, fitChecks, resumeAnalysis, resumeScores, selectedResume } = report;

  const handleStatusChange = async (status: JobStatus) => {
    setBusy(true);
    try {
      const res = await api.updateJob(token, job.id, { status });
      onUpdated(res.report);
      onNotice(`Marked as ${status.toLowerCase()}`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update status');
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchResume = async (resumeId: string) => {
    setBusy(true);
    try {
      const res = await api.getJobMatch(token, job.id, resumeId);
      onUpdated(res.report);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not score resume');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDetails = async (e: FormEvent) => {
    e.preventDefault();
    const eligibleBatches = editBatches
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 2020 && n <= 2035);
    const requiredSkills = editRequired
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setBusy(true);
    try {
      const res = await api.updateJob(token, job.id, {
        applyUrl: editApplyUrl.trim() || null,
        eligibleBatches,
        requiredSkills,
        notes: editNotes.trim() || null,
      });
      setEditing(false);
      onUpdated(res.report);
      onNotice('Updated job details');
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not save job changes');
    } finally {
      setBusy(false);
    }
  };

  const handleCopySnippet = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onError('Could not copy snippet');
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await api.deleteJob(token, job.id);
      onDeleted(job.id);
      onNotice('Removed saved job');
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not delete job');
    } finally {
      setBusy(false);
    }
  };

  const jobTypeLabel =
    job.jobType === 'INTERNSHIP'
      ? 'Internship'
      : job.jobType === 'FULL_TIME'
        ? 'Full-time'
        : job.jobType === 'PART_TIME'
          ? 'Part-time'
          : job.jobType === 'CONTRACT'
            ? 'Contract'
            : 'Not specified';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Job details and resume match"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-card-wide">
        <div className="sheet-handle" aria-hidden="true" />
        <div className="overlay-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              className="meta-inline"
              style={{ fontSize: '0.76rem', color: 'var(--ink-subtle)', marginBottom: '0.2rem' }}
            >
              <span>{job.company ?? 'Company unspecified'}</span>
              <span className="meta-sep">·</span>
              <span>{job.extractorSource === 'HYBRID' ? 'AI + Heuristic' : 'Zero-LLM'}</span>
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: '1.06rem',
                fontWeight: 600,
                lineHeight: 1.35,
                overflowWrap: 'anywhere',
              }}
            >
              {job.roleTitle}
            </h2>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="overlay-body stack" style={{ gap: '1.15rem', paddingTop: '0.9rem' }}>
          {/* Primary action bar */}
          <div className="job-action-bar">
            <span className={fitBadgeClass(fitVerdict)}>{formatFitLabel(fitVerdict)}</span>
            <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
              <select
                aria-label="Job status"
                className="select select-compact"
                disabled={busy}
                value={job.status}
                onChange={(e) => void handleStatusChange(e.target.value as JobStatus)}
              >
                <option value="SAVED">Saved</option>
                <option value="APPLIED">Applied</option>
                <option value="SKIPPED">Skipped</option>
              </select>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setEditing((v) => !v)}
                aria-label="Edit job details"
                title="Edit extracted details"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                className="btn-icon"
                disabled={busy}
                onClick={() => void handleDelete()}
                aria-label="Delete saved job"
                title="Delete saved job"
              >
                <Trash2 size={14} />
              </button>
              {job.applyUrl && (
                <a
                  href={job.applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  Apply
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
          </div>

          {job.fetchWarning && (
            <div className="notice-banner" style={{ margin: 0, fontSize: '0.82rem' }}>
              <span>{job.fetchWarning}</span>
            </div>
          )}

          {editing && (
            <form className="form-card stack" onSubmit={(e) => void handleSaveDetails(e)}>
              <input
                aria-label="Application link"
                className="input"
                type="url"
                placeholder="Application URL"
                value={editApplyUrl}
                onChange={(e) => setEditApplyUrl(e.target.value)}
              />
              <div className="form-row">
                <input
                  aria-label="Eligible batches"
                  className="input form-grow"
                  placeholder="Batches (e.g. 2027, 2028)"
                  value={editBatches}
                  onChange={(e) => setEditBatches(e.target.value)}
                />
                <input
                  aria-label="Required skills"
                  className="input form-grow"
                  placeholder="Skills CSV (e.g. Go, PostgreSQL, Docker)"
                  value={editRequired}
                  onChange={(e) => setEditRequired(e.target.value)}
                />
              </div>
              <input
                aria-label="Notes"
                className="input"
                placeholder="Personal notes (e.g. referral pending, OA on Sunday)"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
              <div className="row" style={{ justifyContent: 'flex-end', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                  Save
                </button>
              </div>
            </form>
          )}

          {/* Snapshot Grid */}
          <section className="jd-snapshot-grid">
            <div className="jd-snap-item">
              <span className="jd-snap-label">Batch</span>
              <span className="jd-snap-value">
                {job.eligibleBatches.length > 0 ? job.eligibleBatches.join(', ') : 'Not specified'}
              </span>
            </div>
            <div className="jd-snap-item">
              <span className="jd-snap-label">Type</span>
              <span className="jd-snap-value">
                {jobTypeLabel}
                {job.workMode !== 'UNKNOWN' ? ` · ${job.workMode.toLowerCase()}` : ''}
              </span>
            </div>
            <div className="jd-snap-item">
              <span className="jd-snap-label">Location</span>
              <span className="jd-snap-value">{job.location ?? 'Not specified'}</span>
            </div>
            <div className="jd-snap-item">
              <span className="jd-snap-label">Pay</span>
              <span className="jd-snap-value">
                {job.compensation ?? (job.isUnpaid ? 'Unpaid' : 'Not specified')}
              </span>
            </div>
            <div className="jd-snap-item">
              <span className="jd-snap-label">Duration</span>
              <span className="jd-snap-value">{job.duration ?? 'Not specified'}</span>
            </div>
            <div className="jd-snap-item">
              <span className="jd-snap-label">Deadline</span>
              <span className="jd-snap-value">{job.deadline ?? 'Not specified'}</span>
            </div>
          </section>

          {/* Fit Check */}
          <section className="jd-section">
            <div className="jd-section-header">
              <h3>Is it for you?</h3>
              {fitVerdict === 'NEEDS_PROFILE' && (
                <button type="button" className="cluster-trigger" onClick={onOpenResume}>
                  Set up profile
                </button>
              )}
            </div>
            <div className="fit-checks-list">
              {fitChecks.map((check, i) => (
                <div key={`${check.field}-${i}`} className="fit-check-row">
                  <CheckIcon status={check.status} />
                  <span>{check.message}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Resume Keyword Check */}
          <section className="jd-section">
            <div className="jd-section-header">
              <h3>Resume keyword check (LaTeX)</h3>
              {resumeScores.length > 0 && (
                <select
                  aria-label="Choose LaTeX resume version"
                  className="select select-compact"
                  disabled={busy}
                  value={selectedResume?.id ?? ''}
                  onChange={(e) => void handleSwitchResume(e.target.value)}
                >
                  {resumeScores.map((s) => (
                    <option key={s.resumeId} value={s.resumeId}>
                      {s.name} ({s.coveragePct}%)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!resumeAnalysis ? (
              <div className="empty-inline">
                <span>Upload or paste a LaTeX (.tex) resume to check keyword coverage.</span>
                <button type="button" className="btn btn-sm" onClick={onOpenResume}>
                  Add LaTeX resume
                </button>
              </div>
            ) : (
              <div className="stack" style={{ gap: '0.75rem' }}>
                <div className="coverage-row">
                  <div className="coverage-bar-track" aria-hidden="true">
                    <div
                      className="coverage-bar-fill"
                      style={{ width: `${resumeAnalysis.coveragePct}%` }}
                    />
                  </div>
                  <span className="tabular coverage-score">{resumeAnalysis.coveragePct}%</span>
                </div>
                <div className="term-text">
                  Required: {resumeAnalysis.matchedRequiredCount}/
                  {resumeAnalysis.totalRequiredCount}
                  {resumeAnalysis.totalPreferredCount > 0
                    ? ` · Preferred: ${resumeAnalysis.matchedPreferredCount}/${resumeAnalysis.totalPreferredCount}`
                    : ''}
                </div>

                {resumeAnalysis.matchedKeywords.length > 0 && (
                  <div>
                    <div className="jd-snap-label" style={{ marginBottom: '0.35rem' }}>
                      Matched ({resumeAnalysis.matchedKeywords.length})
                    </div>
                    <div className="chip-list">
                      {resumeAnalysis.matchedKeywords.map((m) => (
                        <span
                          key={`${m.importance}-${m.keyword}`}
                          className="kw-chip kw-matched"
                          title={
                            m.sections.length > 0
                              ? `Found in: ${m.sections.join(', ')}`
                              : 'Matched in resume'
                          }
                        >
                          {m.keyword}
                          {m.sections[0] ? ` · ${m.sections[0]}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {resumeAnalysis.missingKeywords.length > 0 && (
                  <div>
                    <div className="jd-snap-label" style={{ marginBottom: '0.35rem' }}>
                      Missing ({resumeAnalysis.missingKeywords.length})
                    </div>
                    <div className="chip-list">
                      {resumeAnalysis.missingKeywords.map((m) => (
                        <span
                          key={`${m.importance}-${m.keyword}`}
                          className={`kw-chip ${m.importance === 'required' ? 'kw-missing' : 'kw-pref-missing'}`}
                          title={m.suggestion}
                        >
                          {m.keyword}
                          {m.importance === 'preferred' ? ' (nice to have)' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {resumeAnalysis.suggestedLatexSnippet && (
                  <div className="latex-snippet-box">
                    <div
                      className="row"
                      style={{ justifyContent: 'space-between', marginBottom: '0.35rem' }}
                    >
                      <span className="jd-snap-label">
                        Suggested LaTeX snippet (only add real skills)
                      </span>
                      <button
                        type="button"
                        className="cluster-trigger"
                        onClick={() =>
                          void handleCopySnippet(resumeAnalysis.suggestedLatexSnippet!)
                        }
                      >
                        {copied ? <Check size={12} /> : <Copy size={12} />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="latex-pre">{resumeAnalysis.suggestedLatexSnippet}</pre>
                  </div>
                )}

                {resumeAnalysis.parseWarnings.length > 0 && (
                  <div className="term-text" style={{ color: '#e5b869' }}>
                    {resumeAnalysis.parseWarnings.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Summary Bullets */}
          {job.summaryBullets.length > 0 && (
            <section className="jd-section">
              <h3 style={{ margin: '0 0 0.45rem' }}>Summary</h3>
              <ul className="jd-bullets">
                {job.summaryBullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </section>
          )}

          {job.notes && (
            <section className="jd-section">
              <h3 style={{ margin: '0 0 0.3rem' }}>Notes</h3>
              <p className="story-summary" style={{ fontSize: '0.86rem' }}>
                {job.notes}
              </p>
            </section>
          )}

          <details className="subtle-disclosure" style={{ marginTop: 0 }}>
            <summary>View extracted JD text</summary>
            <pre className="raw-jd-pre">{job.rawText}</pre>
          </details>
        </div>
      </div>
    </div>
  );
}
