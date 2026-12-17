import { Check, CheckCheck, ExternalLink, X } from 'lucide-react';
import type { AlertHitRecord } from '../types';
import { formatRelativeTime } from './ClusterCard';

interface AlertsDrawerProps {
  open: boolean;
  alerts: readonly AlertHitRecord[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export function AlertsDrawer({
  open,
  alerts,
  onClose,
  onMarkRead,
  onMarkAllRead,
}: AlertsDrawerProps) {
  if (!open) return null;

  const unreadCount = alerts.filter((a) => !a.isRead).length;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Live Keyword Alerts</h2>
            <span style={{ fontSize: '0.8rem', color: 'var(--ink-subtle)' }}>
              {unreadCount} unread · 1 alert per rule per cluster
            </span>
          </div>
          <div className="row">
            {unreadCount > 0 && (
              <button type="button" className="btn btn-sm" onClick={onMarkAllRead}>
                <CheckCheck size={14} /> Mark all
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              aria-label="Close drawer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {alerts.length === 0 ? (
          <div className="empty-state" style={{ padding: '1.75rem 1rem' }}>
            No alert hits yet. Poll your sources or match a keyword rule to see live alerts here.
          </div>
        ) : (
          <div className="stack">
            {alerts.map((alert) => (
              <div key={alert.id} className={`alert-item ${alert.isRead ? '' : 'unread'}`}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span
                    style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent-ink)' }}
                  >
                    {alert.ruleName ?? 'Matched Rule'}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--ink-subtle)' }}>
                    {formatRelativeTime(alert.createdAt)}
                  </span>
                </div>

                {alert.clusterUrl ? (
                  <a
                    href={alert.clusterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontWeight: 600, fontSize: '0.9rem', textDecoration: 'none' }}
                  >
                    {alert.clusterTitle ?? 'View cluster'}{' '}
                    <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                  </a>
                ) : (
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                    {alert.clusterTitle ?? 'Matched story cluster'}
                  </span>
                )}

                <div
                  className="row"
                  style={{ justifyContent: 'space-between', marginTop: '0.2rem' }}
                >
                  <div className="row" style={{ gap: '0.3rem' }}>
                    {alert.matchedTerms.map((term) => (
                      <span key={term} className="term-chip">
                        {term}
                      </span>
                    ))}
                  </div>

                  {!alert.isRead && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onMarkRead(alert.id)}
                    >
                      <Check size={12} /> Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
