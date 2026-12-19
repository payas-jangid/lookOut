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
  const sourceLabel = uniqueSourceNames.join(', ');
  const isMerged = cluster.articleCount > 1;

  return (
    <article className="story-row">
      <a
        className="story-title"
        href={cluster.canonicalUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {cluster.canonicalTitle}
      </a>

      {cluster.representativeSummary && (
        <p className="story-summary">{cluster.representativeSummary}</p>
      )}

      <div className="story-meta">
        <div className="meta-inline">
          <span>{sourceLabel}</span>
          <span className="meta-sep">·</span>
          <span>{formatRelativeTime(cluster.latestPublishedAt)}</span>
          {cluster.totalEngagement > 0 && (
            <>
              <span className="meta-sep">·</span>
              <span>{cluster.totalEngagement} pts</span>
            </>
          )}
        </div>

        {isMerged && (
          <button
            type="button"
            className="cluster-trigger"
            onClick={() => onInspect(cluster)}
            title="View merged posts in this cluster"
          >
            {cluster.articleCount} merged
            {cluster.sourceCount > 1 ? ` · ${cluster.sourceCount} sources` : ''}
          </button>
        )}
      </div>
    </article>
  );
}
