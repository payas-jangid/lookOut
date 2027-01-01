import { useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { JobStatus, JobWithFitSummary } from '../types';
import { formatRelativeTime } from './ClusterCard';
import { formatFitLabel } from './JobDetailModal';

interface JobsPanelProps {
  token: string;
  jobs: readonly JobWithFitSummary[];
  loading: boolean;
  onOpenCheckJd: () => void;
  onOpenJob: (jobId: string) => void;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

type StatusFilter = 'ALL' | JobStatus;

function verdictClass(verdict: JobWithFitSummary['fitVerdict']): string {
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

export function JobsPanel({
  token,
  jobs,
  loading,
  onOpenCheckJd,
  onOpenJob,
  onChanged,
  onError,
  onNotice,
}: JobsPanelProps) {
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const visibleJobs = filter === 'ALL' ? jobs : jobs.filter((j) => j.status === filter);

  const counts = {
    ALL: jobs.length,
    SAVED: jobs.filter((j) => j.status === 'SAVED').length,
    APPLIED: jobs.filter((j) => j.status === 'APPLIED').length,
    SKIPPED: jobs.filter((j) => j.status === 'SKIPPED').length,
  };

  const handleStatusChange = async (job: JobWithFitSummary, status: JobStatus) => {
    setBusyId(job.id);
    try {
      await api.updateJob(token, job.id, { status });
      onNotice(`${job.roleTitle}: ${status.toLowerCase()}`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not update status');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (job: JobWithFitSummary) => {
    setBusyId(job.id);
    try {
      await api.deleteJob(token, job.id);
      onNotice(`Removed ${job.roleTitle}`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not remove job');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div className="tabs-bar">
        <div className="tabs-list" role="tablist" aria-label="Saved jobs filter">
          {(['ALL', 'SAVED', 'APPLIED', 'SKIPPED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={filter === status}
              className={`tab-btn ${filter === status ? 'active' : ''}`}
              onClick={() => setFilter(status)}
            >
              {status === 'ALL'
                ? `All (${counts.ALL})`
                : status === 'SAVED'
                  ? `Saved (${counts.SAVED})`
                  : status === 'APPLIED'
                    ? `Applied (${counts.APPLIED})`
                    : `Skipped (${counts.SKIPPED})`}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCheckJd}>
          <Plus size={14} />
          Check JD
        </button>
      </div>

      {loading ? (
        <div className="empty-state" style={{ padding: '2.5rem 1rem', fontSize: '0.88rem' }}>
          Loading saved jobs...
        </div>
      ) : visibleJobs.length === 0 ? (
        <div className="empty-state stack" style={{ alignItems: 'center' }}>
          <div className="stack" style={{ gap: '0.35rem', maxWidth: 420 }}>
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: 'var(--ink)' }}>
              {jobs.length === 0 ? 'No saved jobs yet' : `No ${filter.toLowerCase()} jobs`}
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              {jobs.length === 0
                ? 'Paste any internship URL or JD text, or click "Check fit" on a story in your feed.'
                : 'Switch filter tabs or check another opening.'}
            </p>
          </div>
          {jobs.length === 0 && (
            <button type="button" className="btn btn-primary" onClick={onOpenCheckJd}>
              <Plus size={14} />
              Check your first JD
            </button>
          )}
        </div>
      ) : (
        <div className="story-list">
          {visibleJobs.map((job) => (
            <article key={job.id} className="story-row">
              <div
                className="row"
                style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}
              >
                <button type="button" className="job-title-btn" onClick={() => onOpenJob(job.id)}>
                  {job.roleTitle}
                </button>
                <span className={verdictClass(job.fitVerdict)}>
                  {formatFitLabel(job.fitVerdict)}
                </span>
              </div>

              <div
                className="meta-inline"
                style={{ fontSize: '0.8rem', color: 'var(--ink-subtle)' }}
              >
                <span>{job.company ?? 'Company unspecified'}</span>
                {job.eligibleBatches.length > 0 && (
                  <>
                    <span className="meta-sep">·</span>
                    <span>Batch {job.eligibleBatches.join('/')}</span>
                  </>
                )}
                {job.location && (
                  <>
                    <span className="meta-sep">·</span>
                    <span>{job.location}</span>
                  </>
                )}
                {job.bestResume && (
                  <>
                    <span className="meta-sep">·</span>
                    <span className="tabular">
                      Resume {job.bestResume.coveragePct}% ({job.bestResume.name})
                    </span>
                  </>
                )}
                <span className="meta-sep">·</span>
                <span>{formatRelativeTime(job.updatedAt)}</span>
              </div>

              <div className="story-meta" style={{ marginTop: '0.25rem' }}>
                <div className="row" style={{ gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="cluster-trigger"
                    onClick={() => onOpenJob(job.id)}
                  >
                    Open analysis
                  </button>
                  {job.applyUrl && (
                    <a
                      href={job.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cluster-trigger"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                    >
                      Apply
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                <div className="row" style={{ gap: '0.35rem', flexWrap: 'nowrap' }}>
                  <select
                    aria-label={`Status for ${job.roleTitle}`}
                    className="select select-compact"
                    disabled={busyId === job.id}
                    value={job.status}
                    onChange={(e) => void handleStatusChange(job, e.target.value as JobStatus)}
                  >
                    <option value="SAVED">Saved</option>
                    <option value="APPLIED">Applied</option>
                    <option value="SKIPPED">Skipped</option>
                  </select>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={busyId === job.id}
                    aria-label={`Delete ${job.roleTitle}`}
                    title="Delete saved job"
                    onClick={() => void handleDelete(job)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
