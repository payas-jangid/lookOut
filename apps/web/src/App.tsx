import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, LogOut, Newspaper, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { api, ApiError, buildWebSocketUrl } from './api/client';
import { loadStarterWorkspace } from './api/starterPreset';
import { AlertsDrawer } from './components/AlertsDrawer';
import { AuthPanel } from './components/AuthPanel';
import { ClusterCard } from './components/ClusterCard';
import { ClusterDetailModal } from './components/ClusterDetailModal';
import { ManagePanel } from './components/ManagePanel';
import type {
  AlertHitRecord,
  AuthResponse,
  ClusterDetail,
  SafeUser,
  SourceRecord,
  WatchlistRecord,
  WsRealtimeEvent,
} from './types';

const TOKEN_STORAGE_KEY = 'lookout_access_token';

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState<SafeUser | null>(null);
  const [booting, setBooting] = useState<boolean>(Boolean(token));

  const [view, setView] = useState<'feed' | 'manage'>('feed');
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [activeWatchlistId, setActiveWatchlistId] = useState<string>('');
  const [sortBy, setSortBy] = useState<'rank' | 'recent'>('rank');
  const [searchQuery, setSearchQuery] = useState('');

  const [clusters, setClusters] = useState<ClusterDetail[]>([]);
  const [totalClusters, setTotalClusters] = useState(0);
  const [selectedCluster, setSelectedCluster] = useState<ClusterDetail | null>(null);

  const [alerts, setAlerts] = useState<AlertHitRecord[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Lock background scroll while a drawer or bottom-sheet modal is open
  useEffect(() => {
    const hasOverlay = alertsOpen || Boolean(selectedCluster);
    if (!hasOverlay) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [alertsOpen, selectedCluster]);

  const refreshFeedOnly = useCallback(
    async (authToken: string, wlId: string, q: string, sort: 'rank' | 'recent') => {
      const feed = await api.getFeed(authToken, {
        watchlistId: wlId || undefined,
        q: q.trim() || undefined,
        sort,
      });
      setClusters(feed.items);
      setTotalClusters(feed.total);
    },
    [],
  );

  const loadWorkspaceData = useCallback(async (authToken: string) => {
    const [srcRes, wlRes, alertRes] = await Promise.all([
      api.listSources(authToken),
      api.listWatchlists(authToken),
      api.listAlerts(authToken),
    ]);
    setSources(srcRes.items);
    setWatchlists(wlRes.items);
    setAlerts(alertRes.items);
  }, []);

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }
    let cancelled = false;
    setBooting(true);
    api
      .me(token)
      .then(async (res) => {
        if (cancelled) return;
        setUser(res.user);
        await loadWorkspaceData(token);
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, loadWorkspaceData]);

  useEffect(() => {
    if (!token || !user) return;
    const timer = setTimeout(() => {
      void refreshFeedOnly(token, activeWatchlistId, searchQuery, sortBy).catch((err) => {
        setErrorMsg(err instanceof ApiError ? err.message : 'Failed to load feed');
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [token, user, activeWatchlistId, searchQuery, sortBy, refreshFeedOnly]);

  // Keep latest query params in a ref so WS event handlers avoid stale closures
  const latestQueryRef = useRef({ activeWatchlistId, searchQuery, sortBy });
  latestQueryRef.current = { activeWatchlistId, searchQuery, sortBy };

  useEffect(() => {
    if (!token || !user) return;

    let closedIntentionally = false;
    let socket: WebSocket | null = null;
    let connectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closedIntentionally) return;
      socket = new WebSocket(buildWebSocketUrl(token));
      socket.onopen = () => {
        if (closedIntentionally) {
          socket?.close();
          return;
        }
        setWsConnected(true);
      };
      socket.onclose = () => {
        setWsConnected(false);
        if (!closedIntentionally) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
      socket.onerror = () => {
        setWsConnected(false);
      };
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WsRealtimeEvent;
          if (msg.type === 'alert.created') {
            setAlerts((prev) =>
              prev.some((a) => a.id === msg.alert.id) ? prev : [msg.alert, ...prev],
            );
          } else if (msg.type === 'cluster.updated') {
            const q = latestQueryRef.current;
            void refreshFeedOnly(token, q.activeWatchlistId, q.searchQuery, q.sortBy).catch(
              () => {},
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };
    };

    // Defer 50ms so transient unmounts / StrictMode double-mounts do not abort a handshake
    connectTimer = setTimeout(connect, 50);

    return () => {
      closedIntentionally = true;
      if (connectTimer) clearTimeout(connectTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [token, user, refreshFeedOnly]);

  const handleAuthenticated = (auth: AuthResponse) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, auth.accessToken);
    setToken(auth.accessToken);
    setUser(auth.user);
    setErrorMsg(null);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setSources([]);
    setWatchlists([]);
    setClusters([]);
    setAlerts([]);
    setActiveWatchlistId('');
    setAlertsOpen(false);
    setSelectedCluster(null);
    setWsConnected(false);
  };

  const handleNavigate = (nextView: 'feed' | 'manage') => {
    setAlertsOpen(false);
    setView(nextView);
  };

  const handleLoadStarter = async () => {
    if (!token) return;
    setBusyAction('starter');
    setErrorMsg(null);
    try {
      await loadStarterWorkspace(token);
      await loadWorkspaceData(token);
      await refreshFeedOnly(token, activeWatchlistId, searchQuery, sortBy);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not load starter feeds');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePollAll = async () => {
    if (!token || sources.length === 0) return;
    setBusyAction('poll');
    setErrorMsg(null);
    try {
      await Promise.all(sources.filter((s) => s.isActive).map((s) => api.pollSource(token, s.id)));
      await loadWorkspaceData(token);
      await refreshFeedOnly(token, activeWatchlistId, searchQuery, sortBy);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Refresh failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleError = useCallback((msg: string) => setErrorMsg(msg), []);

  const handleManageChanged = useCallback(async () => {
    if (!token) return;
    await loadWorkspaceData(token);
    const q = latestQueryRef.current;
    await refreshFeedOnly(token, q.activeWatchlistId, q.searchQuery, q.sortBy);
  }, [token, loadWorkspaceData, refreshFeedOnly]);

  const unreadAlertsCount = useMemo(() => alerts.filter((a) => !a.isRead).length, [alerts]);

  if (booting) {
    return (
      <div className="auth-wrapper">
        <span className="loading-label">Loading lookOut...</span>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthPanel onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-group">
            <div className="brand-mark">
              <span className="brand-dot" />
              <span>lookOut</span>
            </div>

            <nav className="nav-links desktop-nav" aria-label="Primary navigation">
              <button
                type="button"
                className={`nav-link ${view === 'feed' ? 'active' : ''}`}
                onClick={() => handleNavigate('feed')}
              >
                Feed
              </button>
              <button
                type="button"
                className={`nav-link ${view === 'manage' ? 'active' : ''}`}
                onClick={() => handleNavigate('manage')}
              >
                Sources
              </button>
            </nav>
          </div>

          <div className="topbar-actions">
            <span
              className="conn-indicator"
              title={
                wsConnected
                  ? 'Live keyword alert stream connected'
                  : 'Reconnecting to live alert stream'
              }
            >
              <span className={`conn-dot ${wsConnected ? 'live' : ''}`} />
              <span>{wsConnected ? 'Live' : 'Offline'}</span>
            </span>

            <button
              type="button"
              className="btn btn-ghost btn-sm desktop-alerts-btn"
              onClick={() => setAlertsOpen(true)}
            >
              Alerts
              {unreadAlertsCount > 0 && <span className="alert-count">{unreadAlertsCount}</span>}
            </button>

            <button
              type="button"
              className="btn-icon"
              onClick={handleLogout}
              title={`Sign out (${user.username})`}
              aria-label="Sign out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {errorMsg && (
          <div className="error-banner" role="alert">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setErrorMsg(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {view === 'feed' ? (
          <>
            <div className="tabs-bar">
              <div className="tabs-list" role="tablist" aria-label="Watchlists">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeWatchlistId === ''}
                  className={`tab-btn ${activeWatchlistId === '' ? 'active' : ''}`}
                  onClick={() => setActiveWatchlistId('')}
                >
                  All
                </button>
                {watchlists.map((wl) => (
                  <button
                    key={wl.id}
                    type="button"
                    role="tab"
                    aria-selected={activeWatchlistId === wl.id}
                    className={`tab-btn ${activeWatchlistId === wl.id ? 'active' : ''}`}
                    onClick={() => setActiveWatchlistId(wl.id)}
                  >
                    {wl.name}
                  </button>
                ))}
              </div>
              <span className="count-label">{totalClusters} stories</span>
            </div>

            {sources.length > 0 && (
              <div className="controls-row">
                <input
                  className="input search-input"
                  name="cluster-search"
                  aria-label="Search stories"
                  type="search"
                  placeholder="Search stories..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <div className="controls-actions">
                  <select
                    className="select"
                    name="sortOrder"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'rank' | 'recent')}
                    aria-label="Sort order"
                  >
                    <option value="rank">Top</option>
                    <option value="recent">Recent</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void handlePollAll()}
                    title="Refresh all active feeds"
                  >
                    <RefreshCw size={13} />
                    {busyAction === 'poll' ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
              </div>
            )}

            {clusters.length === 0 ? (
              <div className="empty-state stack" style={{ alignItems: 'center' }}>
                <div className="stack" style={{ gap: '0.35rem', maxWidth: 420 }}>
                  <h2
                    style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: 'var(--ink)' }}
                  >
                    {sources.length === 0 ? 'No feeds yet' : 'No matching stories'}
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.88rem' }}>
                    {sources.length === 0
                      ? 'Load starter feeds across Lobsters, Hacker News, and GitHub, or add your own.'
                      : 'Try clearing your search or refreshing your feeds.'}
                  </p>
                </div>
                <div className="row" style={{ marginTop: '0.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyAction !== null}
                    onClick={() => void handleLoadStarter()}
                  >
                    {busyAction === 'starter' ? 'Loading feeds...' : 'Load starter feeds'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => handleNavigate('manage')}
                  >
                    Add manually
                  </button>
                </div>
              </div>
            ) : (
              <div className="story-list">
                {clusters.map((cluster) => (
                  <ClusterCard
                    key={cluster.id}
                    cluster={cluster}
                    onInspect={(c) => setSelectedCluster(c)}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <ManagePanel
            token={token}
            username={user.username}
            sources={sources}
            watchlists={watchlists}
            onChanged={handleManageChanged}
            onError={handleError}
          />
        )}
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-nav-item ${view === 'feed' && !alertsOpen ? 'active' : ''}`}
          aria-current={view === 'feed' && !alertsOpen ? 'page' : undefined}
          onClick={() => handleNavigate('feed')}
        >
          <Newspaper size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Feed</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${alertsOpen ? 'active' : ''}`}
          onClick={() => setAlertsOpen((prev) => !prev)}
        >
          <span className="mobile-nav-icon-wrap">
            <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
            {unreadAlertsCount > 0 && (
              <span className="mobile-nav-badge">
                {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
              </span>
            )}
          </span>
          <span>Alerts</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${view === 'manage' && !alertsOpen ? 'active' : ''}`}
          aria-current={view === 'manage' && !alertsOpen ? 'page' : undefined}
          onClick={() => handleNavigate('manage')}
        >
          <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Sources</span>
        </button>
      </nav>

      <AlertsDrawer
        open={alertsOpen}
        alerts={alerts}
        onClose={() => setAlertsOpen(false)}
        onMarkRead={(id) =>
          void api
            .markAlertRead(token, id)
            .then((res) => setAlerts((prev) => prev.map((a) => (a.id === id ? res.alert : a))))
            .catch((err) => setErrorMsg(err instanceof ApiError ? err.message : 'Update failed'))
        }
        onMarkAllRead={() =>
          void api
            .markAllAlertsRead(token)
            .then(() => setAlerts((prev) => prev.map((a) => ({ ...a, isRead: true }))))
            .catch((err) => setErrorMsg(err instanceof ApiError ? err.message : 'Update failed'))
        }
      />

      <ClusterDetailModal cluster={selectedCluster} onClose={() => setSelectedCluster(null)} />
    </div>
  );
}
