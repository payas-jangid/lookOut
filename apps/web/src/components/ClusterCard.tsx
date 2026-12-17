import { ExternalLink, Layers } from 'lucide-react';
import type { ClusterDetail } from '../types';

interface ClusterCardProps {
  cluster: ClusterDetail;
  onInspect: (cluster: ClusterDetail) => void;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function ClusterCard({ cluster, onInspect }: ClusterCardProps) {
  const uniqueSourceNames = Array.from(
    new Set(cluster.articles.map((a) => a.sourceName ?? 'Source')),
  );

  return (
    <article className="cluster-card">
      <div className="cluster-header">
        <a
          className="cluster-title"
          href={cluster.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {cluster.canonicalTitle} <ExternalLink size={13} style={{ verticalAlign: 'middle' }} />
        </a>
        <button
          type="button"
          className="merge-btn"
          onClick={() => onInspect(cluster)}
          title="Inspect merged articles in this cluster"
        >
          <Layers size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
          {cluster.sourceCount} {cluster.sourceCount === 1 ? 'source' : 'sources'} ·{' '}
          {cluster.articleCount} {cluster.articleCount === 1 ? 'post' : 'posts'}
        </button>
      </div>

      {cluster.representativeSummary && (
        <p className="cluster-summary">{cluster.representativeSummary}</p>
      )}

      <div className="cluster-meta">
        <div className="source-tags">
          {uniqueSourceNames.map((name) => (
            <span key={name} className="mono-tag">
              {name}
            </span>
          ))}
        </div>
        <div className="row" style={{ gap: '0.65rem' }}>
          <span className="mono-tag">score {cluster.rankScore.toFixed(2)}</span>
          <span className="mono-tag">{cluster.totalEngagement} pts</span>
          <span>{formatRelativeTime(cluster.latestPublishedAt)}</span>
        </div>
      </div>
    </article>
  );
}
