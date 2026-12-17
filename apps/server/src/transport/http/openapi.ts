export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'lookOut API',
    version: '0.2.0',
    description:
      'High-throughput, zero-LLM feed deduplication, story clustering, and real-time keyword alert backend.',
  },
  servers: [{ url: '/', description: 'Current server' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Liveness probe',
        responses: { '200': { description: 'Server is alive' } },
      },
    },
    '/ready': {
      get: {
        tags: ['System'],
        summary: 'Dependency readiness probe (PostgreSQL & Redis)',
        responses: {
          '200': { description: 'Dependencies ready' },
          '503': { description: 'One or more dependencies unavailable or shutting down' },
        },
      },
    },
    '/metrics': {
      get: {
        tags: ['System'],
        summary: 'Prometheus text metrics for HTTP requests and DSA ingestion stages',
        responses: { '200': { description: 'Prometheus metrics exposition' } },
      },
    },
    '/metrics/json': {
      get: {
        tags: ['System'],
        summary: 'JSON metrics snapshot with p50/p95/p99 latency summaries',
        responses: { '200': { description: 'Metrics JSON snapshot' } },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user account',
        responses: {
          '201': { description: 'Registered user + JWT' },
          '409': { description: 'Conflict' },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login with email and password',
        responses: { '200': { description: 'User + JWT' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/api/v1/auth/guest': {
      post: {
        tags: ['Auth'],
        summary: 'Create an instant guest session',
        responses: { '201': { description: 'Guest user + JWT' } },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        security: [{ bearerAuth: [] }],
        summary: 'Get authenticated user profile',
        responses: {
          '200': { description: 'Current user' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/v1/sources': {
      get: {
        tags: ['Sources'],
        security: [{ bearerAuth: [] }],
        summary: 'List configured feed sources',
        responses: { '200': { description: 'List of sources' } },
      },
      post: {
        tags: ['Sources'],
        security: [{ bearerAuth: [] }],
        summary: 'Register a new RSS, Reddit RSS, GitHub Atom, Hacker News, or Mock feed source',
        responses: {
          '201': { description: 'Source created' },
          '409': { description: 'Duplicate URL' },
        },
      },
    },
    '/api/v1/sources/{id}': {
      patch: {
        tags: ['Sources'],
        security: [{ bearerAuth: [] }],
        summary: 'Update source settings',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Updated source' },
          '404': { description: 'Not found' },
        },
      },
      delete: {
        tags: ['Sources'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete source',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '204': { description: 'Deleted' }, '404': { description: 'Not found' } },
      },
    },
    '/api/v1/sources/{id}/poll': {
      post: {
        tags: ['Sources'],
        security: [{ bearerAuth: [] }],
        summary: 'Trigger an immediate feed poll and DSA ingestion for a source',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Poll outcome' }, '404': { description: 'Not found' } },
      },
    },
    '/api/v1/watchlists': {
      get: {
        tags: ['Watchlists'],
        security: [{ bearerAuth: [] }],
        summary: 'List topic watchlists',
        responses: { '200': { description: 'List of watchlists' } },
      },
      post: {
        tags: ['Watchlists'],
        security: [{ bearerAuth: [] }],
        summary: 'Create a watchlist (e.g. Internships, Backend, Music)',
        responses: { '201': { description: 'Watchlist created' } },
      },
    },
    '/api/v1/watchlists/{id}': {
      patch: {
        tags: ['Watchlists'],
        security: [{ bearerAuth: [] }],
        summary: 'Update watchlist metadata',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated watchlist' } },
      },
      delete: {
        tags: ['Watchlists'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete watchlist',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '204': { description: 'Deleted' } },
      },
    },
    '/api/v1/watchlists/{id}/sources': {
      put: {
        tags: ['Watchlists'],
        security: [{ bearerAuth: [] }],
        summary: 'Attach specific sources to a watchlist (empty = all user sources)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated source bindings' } },
      },
    },
    '/api/v1/watchlists/{watchlistId}/rules': {
      get: {
        tags: ['Alert Rules'],
        security: [{ bearerAuth: [] }],
        summary: 'List alert rules in a watchlist',
        parameters: [
          { name: 'watchlistId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'List of rules' } },
      },
      post: {
        tags: ['Alert Rules'],
        security: [{ bearerAuth: [] }],
        summary: 'Create a keyword include/exclude alert rule',
        parameters: [
          { name: 'watchlistId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '201': { description: 'Rule created' } },
      },
    },
    '/api/v1/rules/{id}': {
      patch: {
        tags: ['Alert Rules'],
        security: [{ bearerAuth: [] }],
        summary: 'Update alert rule',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated rule' } },
      },
      delete: {
        tags: ['Alert Rules'],
        security: [{ bearerAuth: [] }],
        summary: 'Delete alert rule',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '204': { description: 'Deleted' } },
      },
    },
    '/api/v1/rules/preview': {
      post: {
        tags: ['Alert Rules'],
        security: [{ bearerAuth: [] }],
        summary: 'Test active Aho-Corasick alert rules against sample headlines',
        responses: { '200': { description: 'Matched rules per sample text' } },
      },
    },
    '/api/v1/feed': {
      get: {
        tags: ['Feed & Clusters'],
        security: [{ bearerAuth: [] }],
        summary: 'Query deduplicated story clusters ranked by cross-source velocity or recency',
        parameters: [
          { name: 'watchlistId', in: 'query', schema: { type: 'string' } },
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['rank', 'recent'] } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
          { name: 'offset', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { '200': { description: 'Paginated story clusters' } },
      },
    },
    '/api/v1/clusters/{id}': {
      get: {
        tags: ['Feed & Clusters'],
        security: [{ bearerAuth: [] }],
        summary: 'Inspect a story cluster and all merged member articles',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Cluster detail' },
          '404': { description: 'Not found' },
        },
      },
    },
    '/api/v1/ingest/batch': {
      post: {
        tags: ['Ingestion'],
        security: [{ bearerAuth: [] }],
        summary:
          'Ingest a batch of articles through canonicalization, MinHash/LSH clustering, and Aho-Corasick alerting',
        responses: { '201': { description: 'Batch ingestion summary' } },
      },
    },
    '/api/v1/alerts': {
      get: {
        tags: ['Alerts'],
        security: [{ bearerAuth: [] }],
        summary: 'List deduplicated alert hits',
        responses: { '200': { description: 'Paginated alerts' } },
      },
    },
    '/api/v1/alerts/{id}/read': {
      patch: {
        tags: ['Alerts'],
        security: [{ bearerAuth: [] }],
        summary: 'Mark an alert hit as read',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Updated alert' } },
      },
    },
    '/api/v1/alerts/read-all': {
      post: {
        tags: ['Alerts'],
        security: [{ bearerAuth: [] }],
        summary: 'Mark all alerts (or one watchlist) as read',
        responses: { '200': { description: 'Count of alerts marked read' } },
      },
    },
  },
} as const;
