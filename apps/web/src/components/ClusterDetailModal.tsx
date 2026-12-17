import { ExternalLink, X } from 'lucide-react';
import type { ClusterDetail } from '../types';
import { formatRelativeTime } from './ClusterCard';

interface ClusterDetailModalProps {
  cluster: ClusterDetail | null;
  onClose: () => void;
}

export function ClusterDetailModal({ cluster, onClose }: ClusterDetailModalProps) {
  if (!cluster) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card stack">
        <div
          className="row"
          style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="mono-tag" style={{ display: 'inline-block', marginBottom: '0.4rem' }}>
              Clustered via MinHash/LSH + Union-Find ({cluster.articleCount} merged posts)
            </div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{cluster.canonicalTitle}</h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ flexShrink: 0 }}
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="stack">
          {cluster.articles.map((article) => (
            <div
              key={article.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '0.75rem',
                background: 'var(--bg)',
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="mono-tag">{article.sourceName ?? article.sourceId}</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--ink-subtle)' }}>
                  {article.engagementScore} pts · {formatRelativeTime(article.publishedAt)}
                </span>
              </div>
              <div style={{ marginTop: '0.35rem', fontWeight: 600, fontSize: '0.92rem' }}>
                <a href={article.canonicalUrl} target="_blank" rel="noopener noreferrer">
                  {article.title} <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                </a>
              </div>
              {article.summary && (
                <p
                  style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}
                >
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
