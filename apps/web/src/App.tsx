import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, LogOut, RefreshCw, Sparkles, Wifi, WifiOff } from 'lucide-react';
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
    setWsConnected(false);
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
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not load starter preset');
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
      setErrorMsg(err instanceof ApiError ? err.message : 'Polling failed');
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
        <div className="mono-tag">Connecting to lookOut...</div>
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

            <nav className="nav-pills" aria-label="Primary navigation">
              <button
                type="button"
                className={`nav-pill ${view === 'feed' ? 'active' : ''}`}
                onClick={() => setView('feed')}
              >
                Feed
              </button>
              <button
                type="button"
                className={`nav-pill ${view === 'manage' ? 'active' : ''}`}
                onClick={() => setView('manage')}
              >
                Sources & Rules
              </button>
            </nav>
          </div>

          <div className="topbar-actions">
            <span
              className={`status-pill ${wsConnected ? 'live' : 'offline'}`}
              title="WebSocket real-time alert stream"
            >
              {wsConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {wsConnected ? 'WS Live' : 'Reconnecting'}
            </span>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setAlertsOpen(true)}
              aria-label="Open keyword alerts drawer"
            >
              <Bell size={14} />
              Alerts
              {unreadAlertsCount > 0 && <span className="badge-count">{unreadAlertsCount}</span>}
            </button>

            <span className="mono-tag">{user.username}</span>

            <button type="button" className="btn btn-sm" onClick={handleLogout} title="Sign out">
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {errorMsg && (
          <div className="error-banner" role="alert">
            <span>{errorMsg}</span>
            <button type="button" className="btn btn-sm" onClick={() => setErrorMsg(null)}>
              Dismiss
            </button>
          </div>
        )}

        {view === 'feed' ? (
          <>
            <div className="toolbar">
              <div className="watchlist-tabs" role="tablist" aria-label="Watchlists">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeWatchlistId === ''}
                  className={`tab-chip ${activeWatchlistId === '' ? 'active' : ''}`}
                  onClick={() => setActiveWatchlistId('')}
                >
                  All Stories
                </button>
                {watchlists.map((wl) => (
                  <button
                    key={wl.id}
                    type="button"
                    role="tab"
                    aria-selected={activeWatchlistId === wl.id}
                    className={`tab-chip ${activeWatchlistId === wl.id ? 'active' : ''}`}
                    onClick={() => setActiveWatchlistId(wl.id)}
                  >
                    {wl.name}
                  </button>
                ))}
              </div>

              <div className="search-controls">
                <span className="mono-tag">{totalClusters} stories</span>
                <input
                  className="input"
                  name="cluster-search"
                  type="search"
                  placeholder="Search clusters..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <select
                  className="select"
                  name="sortOrder"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'rank' | 'recent')}
                  aria-label="Sort order"
                >
                  <option value="rank">Top Velocity</option>
                  <option value="recent">Most Recent</option>
                </select>
                {sources.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void handlePollAll()}
                  >
                    <RefreshCw size={14} />
                    {busyAction === 'poll' ? 'Polling...' : 'Poll Sources'}
                  </button>
                )}
              </div>
            </div>

            {clusters.length === 0 ? (
              <div className="empty-state stack" style={{ alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--ink)' }}>
                    {sources.length === 0
                      ? 'Your feed radar is empty'
                      : 'No matching story clusters yet'}
                  </h2>
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>
                    {sources.length === 0
                      ? 'Load a sample Internships + Backend setup across Reddit RSS, Hacker News, and GitHub Atom—or add your own feeds.'
                      : 'Poll your sources or adjust your search query.'}
                  </p>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyAction !== null}
                    onClick={() => void handleLoadStarter()}
                  >
                    <Sparkles size={15} />
                    {busyAction === 'starter'
                      ? 'Seeding & polling...'
                      : 'Load Starter Watchlists & Poll'}
                  </button>
                  <button type="button" className="btn" onClick={() => setView('manage')}>
                    Configure Sources Manually
                  </button>
                </div>
              </div>
            ) : (
              <div className="cluster-list">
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
            sources={sources}
            watchlists={watchlists}
            onChanged={handleManageChanged}
            onError={handleError}
          />
        )}
      </main>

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
