import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { ClusterDetail } from '../types';
import { formatRelativeTime } from './ClusterCard';

interface ClusterDetailModalProps {
  cluster: ClusterDetail | null;
  onClose: () => void;
}

export function ClusterDetailModal({ cluster, onClose }: ClusterDetailModalProps) {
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
      <div className="modal-card stack" style={{ gap: '1rem' }}>
        <div
          className="row"
          style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontSize: '0.78rem', color: 'var(--ink-subtle)', marginBottom: '0.3rem' }}
            >
              {cluster.articleCount} merged {cluster.articleCount === 1 ? 'post' : 'posts'} ·{' '}
              {cluster.sourceCount} {cluster.sourceCount === 1 ? 'source' : 'sources'}
            </div>
            <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 600, lineHeight: 1.4 }}>
              {cluster.canonicalTitle}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            style={{ flexShrink: 0 }}
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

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
                style={{ fontSize: '0.92rem' }}
              >
                {article.title}
              </a>
              {article.summary && (
                <p className="story-summary" style={{ fontSize: '0.82rem' }}>
                  {article.summary}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
