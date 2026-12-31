import { useEffect } from 'react';
import { Bookmark, X } from 'lucide-react';
import type { ClusterDetail } from '../types';
import { formatRelativeTime } from './ClusterCard';

interface ClusterDetailModalProps {
  cluster: ClusterDetail | null;
  onClose: () => void;
  onToggleBookmark: (cluster: ClusterDetail) => void;
  bookmarkBusy?: boolean;
}

export function ClusterDetailModal({
  cluster,
  onClose,
  onToggleBookmark,
  bookmarkBusy,
}: ClusterDetailModalProps) {
  useEffect(() => {
    if (!cluster) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cluster, onClose]);

  if (!cluster) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Merged story posts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="sheet-handle" aria-hidden="true" />
        <div className="overlay-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontSize: '0.78rem', color: 'var(--ink-subtle)', marginBottom: '0.25rem' }}
            >
              {cluster.articleCount} merged {cluster.articleCount === 1 ? 'post' : 'posts'} ·{' '}
              {cluster.sourceCount} {cluster.sourceCount === 1 ? 'source' : 'sources'}
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: '1.05rem',
                fontWeight: 600,
                lineHeight: 1.4,
                overflowWrap: 'anywhere',
              }}
            >
              {cluster.canonicalTitle}
            </h2>
          </div>
          <div className="modal-header-actions">
            <button
              type="button"
              className={`btn-icon bookmark-btn ${cluster.isBookmarked ? 'active' : ''}`}
              disabled={bookmarkBusy}
              onClick={() => onToggleBookmark(cluster)}
              aria-label={cluster.isBookmarked ? 'Remove bookmark' : 'Save story'}
              aria-pressed={Boolean(cluster.isBookmarked)}
              title={cluster.isBookmarked ? 'Remove bookmark' : 'Save for later'}
            >
              <Bookmark size={16} fill={cluster.isBookmarked ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className="btn-icon"
              style={{ flexShrink: 0 }}
              onClick={onClose}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="overlay-body">
          <div className="list-section">
            {cluster.articles.map((article) => (
              <div key={article.id} className="alert-item">
                <div
                  className="meta-inline"
                  style={{ fontSize: '0.76rem', color: 'var(--ink-subtle)' }}
                >
                  <span>{article.sourceName ?? article.sourceId}</span>
                  <span className="meta-sep">·</span>
                  <span>{formatRelativeTime(article.publishedAt)}</span>
                  {article.engagementScore > 0 && (
                    <>
                      <span className="meta-sep">·</span>
                      <span>{article.engagementScore} pts</span>
                    </>
                  )}
                </div>
                <a
                  href={article.canonicalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="story-title"
                  style={{ fontSize: '0.94rem' }}
                >
                  {article.title}
                </a>
                {article.summary && (
                  <p className="story-summary" style={{ fontSize: '0.84rem' }}>
                    {article.summary}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
