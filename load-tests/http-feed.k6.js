import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:4000';

export const options = {
  stages: [
    { duration: '15s', target: 15 },
    { duration: '30s', target: 50 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<150', 'p(99)<300'],
  },
};

export function setup() {
  const guestRes = http.post(`${BASE_URL}/api/v1/auth/guest`);
  check(guestRes, { 'guest session created': (r) => r.status === 201 });
  const { accessToken } = guestRes.json();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
  };

  const srcRes = http.post(
    `${BASE_URL}/api/v1/sources`,
    JSON.stringify({
      name: 'k6-reddit-mock',
      kind: 'REDDIT_RSS',
      url: 'https://reddit.com/r/developersIndia/new/.rss',
    }),
    { headers },
  );
  const sourceId = srcRes.json().source.id;

  const wlRes = http.post(
    `${BASE_URL}/api/v1/watchlists`,
    JSON.stringify({ name: 'k6-internships', sourceIds: [sourceId] }),
    { headers },
  );
  const watchlistId = wlRes.json().watchlist.id;

  http.post(
    `${BASE_URL}/api/v1/watchlists/${watchlistId}/rules`,
    JSON.stringify({
      name: 'k6-rule',
      includeTerms: ['intern', 'oa', 'postgresql'],
      excludeTerms: ['unpaid'],
    }),
    { headers },
  );

  // Seed initial articles so /feed serves real clusters
  http.post(
    `${BASE_URL}/api/v1/ingest/batch`,
    JSON.stringify({
      sourceId,
      items: [
        {
          rawUrl: 'https://stripe.com/jobs/2027-swe',
          title: 'Stripe Summer 2027 SWE Intern applications open',
          engagementScore: 140,
        },
        {
          rawUrl: 'https://postgresql.org/about/news/postgres-18',
          title: 'PostgreSQL 18 Released with Async IO',
          engagementScore: 310,
        },
      ],
    }),
    { headers },
  );

  return { accessToken, sourceId, watchlistId };
}

export default function (data) {
  const headers = {
    Authorization: `Bearer ${data.accessToken}`,
  };

  const feedRes = http.get(`${BASE_URL}/api/v1/feed?watchlistId=${data.watchlistId}&limit=20`, {
    headers,
  });
  check(feedRes, { 'feed 200': (r) => r.status === 200 });

  const alertsRes = http.get(`${BASE_URL}/api/v1/alerts?limit=20`, { headers });
  check(alertsRes, { 'alerts 200': (r) => r.status === 200 });

  sleep(0.1);
}
