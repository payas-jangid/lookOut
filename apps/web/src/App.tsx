import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Briefcase,
  FileText,
  LogOut,
  Newspaper,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { api, ApiError, buildWebSocketUrl } from './api/client';
import { loadStarterWorkspace } from './api/starterPreset';
import { formatPollSummary } from './utils/formatters';
import { AlertsDrawer } from './components/AlertsDrawer';
import { AuthPanel } from './components/AuthPanel';
import { CheckJdModal } from './components/CheckJdModal';
import { ClusterCard } from './components/ClusterCard';
import { ClusterDetailModal } from './components/ClusterDetailModal';
import { JobDetailModal } from './components/JobDetailModal';
import { JobsPanel } from './components/JobsPanel';
import { ManagePanel } from './components/ManagePanel';
import { ResumePanel } from './components/ResumePanel';
import type {
  AlertHitRecord,
  AuthResponse,
  ClusterDetail,
  JobMatchReport,
  JobWithFitSummary,
  SafeUser,
  SourceRecord,
  WatchlistRecord,
  WsRealtimeEvent,
} from './types';

type AppView = 'feed' | 'jobs' | 'resume' | 'manage';

const TOKEN_STORAGE_KEY = 'lookout_access_token';
const FEED_PAGE_SIZE = 20;

function readInitialWatchlistId(): string {
  try {
    return new URLSearchParams(window.location.search).get('watchlist') ?? '';
  } catch {
    return '';
  }
}

function readInitialView(): AppView {
  try {
    const raw = new URLSearchParams(window.location.search).get('view');
    if (raw === 'jobs' || raw === 'resume' || raw === 'manage') return raw;
    return 'feed';
  } catch {
    return 'feed';
  }
}

function readInitialJobId(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('job');
  } catch {
    return null;
  }
}

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState<SafeUser | null>(null);
  const [booting, setBooting] = useState<boolean>(Boolean(token));

  const [view, setView] = useState<AppView>(readInitialView);
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [activeWatchlistId, setActiveWatchlistId] = useState<string>(readInitialWatchlistId);
  const [sortBy, setSortBy] = useState<'rank' | 'recent'>('rank');
  const [searchQuery, setSearchQuery] = useState('');

  const [clusters, setClusters] = useState<ClusterDetail[]>([]);
  const [totalClusters, setTotalClusters] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedCluster, setSelectedCluster] = useState<ClusterDetail | null>(null);

  const [jobs, setJobs] = useState<JobWithFitSummary[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [extractorInfo, setExtractorInfo] = useState({ llmAvailable: false, llmProvider: 'none' });
  const [checkJdOpen, setCheckJdOpen] = useState(false);
  const [activeJobReport, setActiveJobReport] = useState<JobMatchReport | null>(null);
  const [checkingClusterId, setCheckingClusterId] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<AlertHitRecord[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Lock background scroll while a drawer or bottom-sheet modal is open
  useEffect(() => {
    const hasOverlay =
      alertsOpen || Boolean(selectedCluster) || checkJdOpen || Boolean(activeJobReport);
    if (!hasOverlay) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [alertsOpen, selectedCluster, checkJdOpen, activeJobReport]);

  // Auto-dismiss quiet status notices after 4.5s
  useEffect(() => {
    if (!noticeMsg) return;
    const timer = setTimeout(() => setNoticeMsg(null), 4500);
    return () => clearTimeout(timer);
  }, [noticeMsg]);

  // Keep active view, watchlist, and open job synced in URL query string
  useEffect(() => {
    if (!user) return;
    const url = new URL(window.location.href);
    if (view !== 'feed') {
      url.searchParams.set('view', view);
    } else {
      url.searchParams.delete('view');
    }
    if (activeWatchlistId) {
      url.searchParams.set('watchlist', activeWatchlistId);
    } else {
      url.searchParams.delete('watchlist');
    }
    if (activeJobReport?.job.id) {
      url.searchParams.set('job', activeJobReport.job.id);
    } else {
      url.searchParams.delete('job');
    }
    window.history.replaceState(null, '', url.toString());
  }, [view, activeWatchlistId, activeJobReport, user]);

  const refreshFeedOnly = useCallback(
    async (authToken: string, wlId: string, q: string, sort: 'rank' | 'recent') => {
      const feed = await api.getFeed(authToken, {
        watchlistId: wlId || undefined,
        q: q.trim() || undefined,
        sort,
        limit: FEED_PAGE_SIZE,
        offset: 0,
      });
      setClusters(feed.items);
      setTotalClusters(feed.total);
    },
    [],
  );

  const refreshJobs = useCallback(async (authToken: string) => {
    setJobsLoading(true);
    try {
      const res = await api.listJobs(authToken);
      setJobs(res.items);
      setExtractorInfo(res.extractor);
    } finally {
      setJobsLoading(false);
    }
  }, []);

  const loadWorkspaceData = useCallback(async (authToken: string) => {
    const [srcRes, wlRes, alertRes, jobsRes] = await Promise.all([
      api.listSources(authToken),
      api.listWatchlists(authToken),
      api.listAlerts(authToken),
      api.listJobs(authToken).catch(() => null),
    ]);
    setSources(srcRes.items);
    setWatchlists(wlRes.items);
    setAlerts(alertRes.items);
    if (jobsRes) {
      setJobs(jobsRes.items);
      setExtractorInfo(jobsRes.extractor);
    }
    setActiveWatchlistId((prev) => (prev && !wlRes.items.some((w) => w.id === prev) ? '' : prev));
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    const initialJobId = readInitialJobId();
    if (!initialJobId) return;
    void api
      .getJobMatch(token, initialJobId)
      .then((res) => setActiveJobReport(res.report))
      .catch(() => {});
  }, [token, user]);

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
    setJobs([]);
    setAlerts([]);
    setActiveWatchlistId('');
    setAlertsOpen(false);
    setSelectedCluster(null);
    setCheckJdOpen(false);
    setActiveJobReport(null);
    setWsConnected(false);
  };

  const handleNavigate = (nextView: AppView) => {
    setAlertsOpen(false);
    setView(nextView);
  };

  const handleCheckClusterFit = async (cluster: ClusterDetail) => {
    if (!token) return;
    setCheckingClusterId(cluster.id);
    setErrorMsg(null);
    try {
      const res = await api.analyzeJob(token, {
        clusterId: cluster.id,
        url: cluster.canonicalUrl,
        title: cluster.canonicalTitle,
      });
      setActiveJobReport(res.report);
      await refreshJobs(token);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not analyze job');
    } finally {
      setCheckingClusterId(null);
    }
  };

  const handleOpenSavedJob = async (jobId: string) => {
    if (!token) return;
    setErrorMsg(null);
    try {
      const res = await api.getJobMatch(token, jobId);
      setActiveJobReport(res.report);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not load job analysis');
    }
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
    const activeSources = sources.filter((s) => s.isActive);
    if (activeSources.length === 0) {
      setNoticeMsg('All feeds are paused — resume one in Sources.');
      return;
    }

    setBusyAction('poll');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const settled = await Promise.allSettled(
        activeSources.map((s) => api.pollSource(token, s.id)),
      );
      let totalNew = 0;
      let totalMerged = 0;
      let totalAlerts = 0;
      const failedNames: string[] = [];

      settled.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          const ingest = res.value.outcome.ingestResult;
          if (!res.value.outcome.notModified && ingest) {
            totalNew += ingest.ingestedCount;
            totalMerged += ingest.mergedClusterCount;
            totalAlerts += ingest.alertHitsCreated;
          }
        } else {
          failedNames.push(activeSources[idx]?.name ?? 'feed');
        }
      });

      const summary = formatPollSummary({
        notModified: totalNew === 0 && totalAlerts === 0 && failedNames.length === 0,
        fetchedCount: totalNew,
        ingestResult: {
          ingestedCount: totalNew,
          skippedDuplicateUrlCount: 0,
          createdClusterCount: 0,
          mergedClusterCount: totalMerged,
          alertHitsCreated: totalAlerts,
        },
      });

      if (failedNames.length > 0) {
        const failedText = `${failedNames.length} failed (${failedNames.join(', ')})`;
        setNoticeMsg(totalNew > 0 || totalAlerts > 0 ? `${summary} · ${failedText}` : failedText);
      } else {
        setNoticeMsg(summary === 'up to date' ? 'All feeds up to date.' : `Refreshed: ${summary}`);
      }

      await loadWorkspaceData(token);
      await refreshFeedOnly(token, activeWatchlistId, searchQuery, sortBy);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Refresh failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadMore = async () => {
    if (!token || loadingMore || clusters.length >= totalClusters) return;
    setLoadingMore(true);
    setErrorMsg(null);
    try {
      const page = await api.getFeed(token, {
        watchlistId: activeWatchlistId || undefined,
        q: searchQuery.trim() || undefined,
        sort: sortBy,
        limit: FEED_PAGE_SIZE,
        offset: clusters.length,
      });
      setClusters((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const next = page.items.filter((c) => !seen.has(c.id));
        return [...prev, ...next];
      });
      setTotalClusters(page.total);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not load more stories');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleError = useCallback((msg: string) => setErrorMsg(msg), []);
  const handleNotice = useCallback((msg: string) => {
    setErrorMsg(null);
    setNoticeMsg(msg);
  }, []);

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
                className={`nav-link ${view === 'jobs' ? 'active' : ''}`}
                onClick={() => handleNavigate('jobs')}
              >
                Jobs
              </button>
              <button
                type="button"
                className={`nav-link ${view === 'resume' ? 'active' : ''}`}
                onClick={() => handleNavigate('resume')}
              >
                Resume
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

        {noticeMsg && !errorMsg && (
          <div className="notice-banner" role="status" aria-live="polite">
            <span>{noticeMsg}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setNoticeMsg(null)}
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
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setCheckJdOpen(true)}
                    title="Paste any job link or JD text"
                  >
                    <Plus size={13} />
                    Check JD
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
                      ? 'Load starter feeds across Lobsters, Hacker News, and GitHub, or paste any job description to check fit.'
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
                    onClick={() => setCheckJdOpen(true)}
                  >
                    Check a JD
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
              <>
                <div className="story-list">
                  {clusters.map((cluster) => (
                    <ClusterCard
                      key={cluster.id}
                      cluster={cluster}
                      onInspect={(c) => setSelectedCluster(c)}
                      onCheckFit={(c) => void handleCheckClusterFit(c)}
                      checkingFit={checkingClusterId === cluster.id}
                    />
                  ))}
                </div>
                {clusters.length < totalClusters && (
                  <div className="load-more-wrap">
                    <button
                      type="button"
                      className="btn"
                      disabled={loadingMore}
                      onClick={() => void handleLoadMore()}
                    >
                      {loadingMore
                        ? 'Loading...'
                        : `Load more (${totalClusters - clusters.length} remaining)`}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : view === 'jobs' ? (
          <JobsPanel
            token={token}
            jobs={jobs}
            loading={jobsLoading}
            onOpenCheckJd={() => setCheckJdOpen(true)}
            onOpenJob={(id) => void handleOpenSavedJob(id)}
            onChanged={() => refreshJobs(token)}
            onError={handleError}
            onNotice={handleNotice}
          />
        ) : view === 'resume' ? (
          <ResumePanel
            token={token}
            onChanged={() => refreshJobs(token)}
            onError={handleError}
            onNotice={handleNotice}
          />
        ) : (
          <ManagePanel
            token={token}
            username={user.username}
            sources={sources}
            watchlists={watchlists}
            onChanged={handleManageChanged}
            onError={handleError}
            onNotice={handleNotice}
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
          className={`mobile-nav-item ${view === 'jobs' && !alertsOpen ? 'active' : ''}`}
          aria-current={view === 'jobs' && !alertsOpen ? 'page' : undefined}
          onClick={() => handleNavigate('jobs')}
        >
          <Briefcase size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Jobs</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${view === 'resume' && !alertsOpen ? 'active' : ''}`}
          aria-current={view === 'resume' && !alertsOpen ? 'page' : undefined}
          onClick={() => handleNavigate('resume')}
        >
          <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Resume</span>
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

      <CheckJdModal
        open={checkJdOpen}
        token={token}
        llmAvailable={extractorInfo.llmAvailable}
        llmProvider={extractorInfo.llmProvider}
        onClose={() => setCheckJdOpen(false)}
        onAnalyzed={(report) => {
          setCheckJdOpen(false);
          setActiveJobReport(report);
          void refreshJobs(token);
        }}
        onError={handleError}
      />

      <JobDetailModal
        token={token}
        report={activeJobReport}
        onClose={() => setActiveJobReport(null)}
        onUpdated={(next) => {
          setActiveJobReport(next);
          void refreshJobs(token);
        }}
        onDeleted={() => {
          setActiveJobReport(null);
          void refreshJobs(token);
        }}
        onOpenResume={() => {
          setActiveJobReport(null);
          handleNavigate('resume');
        }}
        onError={handleError}
        onNotice={handleNotice}
      />
    </div>
  );
}
