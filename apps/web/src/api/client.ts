import type {
  AlertHitRecord,
  AlertRuleRecord,
  AuthResponse,
  ClusterDetail,
  MatchMode,
  MetricsSnapshot,
  RulePreviewResult,
  SafeNotificationChannel,
  SafeUser,
  SourceKind,
  SourceRecord,
  WatchlistRecord,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  };
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error?.code ?? 'HTTP_ERROR',
      data.error?.message ?? `Request failed (${res.status})`,
    );
  }

  return data as T;
}

export function buildWebSocketUrl(token: string): string {
  const explicitWs = (import.meta.env.VITE_WS_URL as string | undefined)?.replace(/\/+$/, '');
  if (explicitWs) {
    return `${explicitWs}/ws?token=${encodeURIComponent(token)}`;
  }
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
    return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}

export const api = {
  createGuestSession: () => request<AuthResponse>('/api/v1/auth/guest', { method: 'POST' }),

  register: (body: { email: string; username: string; password: string }) =>
    request<AuthResponse>('/api/v1/auth/register', { method: 'POST', body }),

  login: (body: { email: string; password: string }) =>
    request<AuthResponse>('/api/v1/auth/login', { method: 'POST', body }),

  me: (token: string) => request<{ user: SafeUser }>('/api/v1/auth/me', { token }),

  listSources: (token: string) => request<{ items: SourceRecord[] }>('/api/v1/sources', { token }),

  createSource: (
    token: string,
    body: { name: string; kind: SourceKind; url: string; pollIntervalSec?: number },
  ) => request<{ source: SourceRecord }>('/api/v1/sources', { method: 'POST', token, body }),

  updateSource: (
    token: string,
    id: string,
    body: { name?: string; isActive?: boolean; pollIntervalSec?: number },
  ) =>
    request<{ source: SourceRecord }>(`/api/v1/sources/${id}`, {
      method: 'PATCH',
      token,
      body,
    }),

  deleteSource: (token: string, id: string) =>
    request<void>(`/api/v1/sources/${id}`, { method: 'DELETE', token }),

  pollSource: (token: string, id: string) =>
    request<{
      outcome: {
        sourceId: string;
        notModified: boolean;
        fetchedCount: number;
        ingestResult: {
          ingestedCount: number;
          skippedDuplicateUrlCount: number;
          createdClusterCount: number;
          mergedClusterCount: number;
          alertHitsCreated: number;
        } | null;
      };
    }>(`/api/v1/sources/${id}/poll`, { method: 'POST', token }),

  listWatchlists: (token: string) =>
    request<{ items: WatchlistRecord[] }>('/api/v1/watchlists', { token }),

  createWatchlist: (
    token: string,
    body: { name: string; description?: string; sourceIds?: string[] },
  ) =>
    request<{ watchlist: WatchlistRecord }>('/api/v1/watchlists', { method: 'POST', token, body }),

  updateWatchlist: (
    token: string,
    id: string,
    body: { name?: string; description?: string | null },
  ) =>
    request<{ watchlist: WatchlistRecord }>(`/api/v1/watchlists/${id}`, {
      method: 'PATCH',
      token,
      body,
    }),

  setWatchlistSources: (token: string, id: string, sourceIds: readonly string[]) =>
    request<{ watchlist: WatchlistRecord }>(`/api/v1/watchlists/${id}/sources`, {
      method: 'PUT',
      token,
      body: { sourceIds },
    }),

  deleteWatchlist: (token: string, id: string) =>
    request<void>(`/api/v1/watchlists/${id}`, { method: 'DELETE', token }),

  listRules: (token: string, watchlistId: string) =>
    request<{ items: AlertRuleRecord[] }>(`/api/v1/watchlists/${watchlistId}/rules`, { token }),

  createRule: (
    token: string,
    watchlistId: string,
    body: {
      name: string;
      includeTerms: string[];
      excludeTerms: string[];
      matchMode: MatchMode;
      wholeWord: boolean;
    },
  ) =>
    request<{ rule: AlertRuleRecord }>(`/api/v1/watchlists/${watchlistId}/rules`, {
      method: 'POST',
      token,
      body,
    }),

  updateRule: (
    token: string,
    ruleId: string,
    body: {
      name?: string;
      includeTerms?: string[];
      excludeTerms?: string[];
      matchMode?: MatchMode;
      wholeWord?: boolean;
      isActive?: boolean;
    },
  ) =>
    request<{ rule: AlertRuleRecord }>(`/api/v1/rules/${ruleId}`, {
      method: 'PATCH',
      token,
      body,
    }),

  deleteRule: (token: string, ruleId: string) =>
    request<void>(`/api/v1/rules/${ruleId}`, { method: 'DELETE', token }),

  previewRules: (token: string, texts: string[]) =>
    request<{ results: RulePreviewResult[] }>('/api/v1/rules/preview', {
      method: 'POST',
      token,
      body: { texts },
    }),

  getFeed: (
    token: string,
    params: {
      watchlistId?: string;
      q?: string;
      sort?: 'rank' | 'recent';
      limit?: number;
      offset?: number;
    },
  ) => {
    const qs = new URLSearchParams();
    if (params.watchlistId) qs.set('watchlistId', params.watchlistId);
    if (params.q) qs.set('q', params.q);
    if (params.sort) qs.set('sort', params.sort);
    qs.set('limit', String(params.limit ?? 20));
    if (params.offset && params.offset > 0) qs.set('offset', String(params.offset));
    return request<{ items: ClusterDetail[]; total: number }>(`/api/v1/feed?${qs.toString()}`, {
      token,
    });
  },

  listAlerts: (token: string, params: { watchlistId?: string; unreadOnly?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.watchlistId) qs.set('watchlistId', params.watchlistId);
    if (params.unreadOnly) qs.set('unreadOnly', 'true');
    qs.set('limit', '50');
    return request<{ items: AlertHitRecord[]; total: number }>(`/api/v1/alerts?${qs.toString()}`, {
      token,
    });
  },

  markAlertRead: (token: string, id: string) =>
    request<{ alert: AlertHitRecord }>(`/api/v1/alerts/${id}/read`, { method: 'PATCH', token }),

  markAllAlertsRead: (token: string, watchlistId?: string) =>
    request<{ updatedCount: number }>('/api/v1/alerts/read-all', {
      method: 'POST',
      token,
      body: watchlistId ? { watchlistId } : {},
    }),

  listBookmarks: (token: string, params: { limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    qs.set('limit', String(params.limit ?? 20));
    if (params.offset && params.offset > 0) qs.set('offset', String(params.offset));
    return request<{ items: ClusterDetail[]; total: number }>(
      `/api/v1/bookmarks?${qs.toString()}`,
      { token },
    );
  },

  addBookmark: (token: string, clusterId: string) =>
    request<{ clusterId: string; bookmarked: true }>(`/api/v1/clusters/${clusterId}/bookmark`, {
      method: 'POST',
      token,
    }),

  removeBookmark: (token: string, clusterId: string) =>
    request<void>(`/api/v1/clusters/${clusterId}/bookmark`, { method: 'DELETE', token }),

  listNotificationChannels: (token: string) =>
    request<{ items: SafeNotificationChannel[] }>('/api/v1/notifications/channels', { token }),

  createNotificationChannel: (
    token: string,
    body:
      | { kind: 'DISCORD'; label: string; webhookUrl: string }
      | { kind: 'TELEGRAM'; label: string; telegramToken: string; telegramChatId: string },
  ) =>
    request<{ channel: SafeNotificationChannel }>('/api/v1/notifications/channels', {
      method: 'POST',
      token,
      body,
    }),

  updateNotificationChannel: (
    token: string,
    id: string,
    body: { label?: string; isActive?: boolean },
  ) =>
    request<{ channel: SafeNotificationChannel }>(`/api/v1/notifications/channels/${id}`, {
      method: 'PATCH',
      token,
      body,
    }),

  deleteNotificationChannel: (token: string, id: string) =>
    request<void>(`/api/v1/notifications/channels/${id}`, { method: 'DELETE', token }),

  testNotificationChannel: (token: string, id: string) =>
    request<{ ok: boolean; error?: string; channel: SafeNotificationChannel }>(
      `/api/v1/notifications/channels/${id}/test`,
      { method: 'POST', token },
    ),

  getMetrics: () => request<MetricsSnapshot>('/metrics/json'),
};
