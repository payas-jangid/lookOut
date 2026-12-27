import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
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
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = alerts.filter((a) => !a.isRead).length;
  const visibleAlerts = filter === 'unread' ? alerts.filter((a) => !a.isRead) : alerts;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Keyword alerts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="overlay-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Alerts</h2>
            <span className="tabular" style={{ fontSize: '0.78rem', color: 'var(--ink-subtle)' }}>
              {unreadCount} unread
            </span>
          </div>
          <div className="row" style={{ gap: '0.25rem', flexWrap: 'nowrap' }}>
            {unreadCount > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onMarkAllRead}>
                Mark all read
              </button>
            )}
            <button
              type="button"
              className="btn-icon"
              onClick={onClose}
              aria-label="Close drawer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="overlay-body">
          {alerts.length > 0 && (
            <div style={{ padding: '0.5rem 0 0.25rem' }}>
              <div className="filter-seg" role="group" aria-label="Filter alerts">
                <button
                  type="button"
                  className={`filter-seg-btn ${filter === 'all' ? 'active' : ''}`}
                  aria-pressed={filter === 'all'}
                  onClick={() => setFilter('all')}
                >
                  All ({alerts.length})
                </button>
                <button
                  type="button"
                  className={`filter-seg-btn ${filter === 'unread' ? 'active' : ''}`}
                  aria-pressed={filter === 'unread'}
                  onClick={() => setFilter('unread')}
                >
                  Unread ({unreadCount})
                </button>
              </div>
            </div>
          )}

          {visibleAlerts.length === 0 ? (
            <div className="empty-state" style={{ padding: '3rem 1rem', fontSize: '0.88rem' }}>
              {filter === 'unread' && alerts.length > 0
                ? 'All caught up — no unread alerts.'
                : 'No keyword alerts yet.'}
            </div>
          ) : (
            <div className="list-section">
              {visibleAlerts.map((alert) => (
                <div key={alert.id} className={`alert-item ${alert.isRead ? '' : 'unread'}`}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span
                      style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', fontWeight: 500 }}
                    >
                      {alert.ruleName ?? 'Keyword rule'}
                    </span>
                    <span
                      className="tabular"
                      style={{ fontSize: '0.74rem', color: 'var(--ink-subtle)' }}
                    >
                      {formatRelativeTime(alert.createdAt)}
                    </span>
                  </div>

                  {alert.clusterUrl ? (
                    <a
                      href={alert.clusterUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="story-title"
                      style={{ fontSize: '0.9rem' }}
                    >
                      {alert.clusterTitle ?? 'View story'}
                    </a>
                  ) : (
                    <span style={{ fontWeight: 500, fontSize: '0.9rem' }}>
                      {alert.clusterTitle ?? 'Matched story'}
                    </span>
                  )}

                  <div
                    className="row"
                    style={{ justifyContent: 'space-between', marginTop: '0.15rem' }}
                  >
                    <span className="term-text">{alert.matchedTerms.join(' · ')}</span>
                    {!alert.isRead && (
                      <button
                        type="button"
                        className="cluster-trigger"
                        onClick={() => onMarkRead(alert.id)}
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
