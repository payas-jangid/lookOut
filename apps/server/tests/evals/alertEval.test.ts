import { describe, expect, it } from 'vitest';
import { AlertRuleEngine, type AlertRuleSpec } from '../../src/domain/index.js';

interface AlertEvalCase {
  readonly id: string;
  readonly text: string;
  readonly expectedRuleIds: readonly string[];
}

const RULES: readonly AlertRuleSpec[] = [
  {
    id: 'internships-india',
    watchlistId: 'wl-internships',
    name: 'India Internships & OAs',
    includeTerms: ['intern', 'internship', 'internships', 'oa', 'off-campus', 'summer 2027'],
    excludeTerms: ['unpaid', 'us only', 'us citizens only'],
    matchMode: 'any',
  },
  {
    id: 'backend-systems',
    watchlistId: 'wl-backend',
    name: 'Backend & Databases',
    includeTerms: ['postgresql', 'redis', 'node.js', 'bullmq', 'distributed systems'],
    excludeTerms: ['wordpress'],
    matchMode: 'any',
  },
  {
    id: 'pg-performance-strict',
    watchlistId: 'wl-backend',
    name: 'Postgres Query Tuning',
    includeTerms: ['postgresql', 'index'],
    matchMode: 'all',
  },
  {
    id: 'music-tours',
    watchlistId: 'wl-music',
    name: 'Concerts & Album Drops',
    includeTerms: ['album', 'tour', 'vinyl'],
    excludeTerms: ['cancelled'],
    matchMode: 'any',
  },
];

const EVAL_CASES: readonly AlertEvalCase[] = [
  {
    id: '01',
    text: 'Stripe Summer 2027 SWE Intern applications open in Bengaluru',
    expectedRuleIds: ['internships-india'],
  },
  {
    id: '02',
    text: 'Atlassian off-campus OA invites sent out today',
    expectedRuleIds: ['internships-india'],
  },
  {
    id: '03',
    text: 'Uber Summer 2027 internship portal is live',
    expectedRuleIds: ['internships-india'],
  },
  { id: '04', text: 'Startup hiring backend intern (unpaid, remote)', expectedRuleIds: [] },
  { id: '05', text: 'Palantir Summer 2027 SWE Intern (US citizens only)', expectedRuleIds: [] },
  { id: '06', text: 'Jane Street Summer 2027 Trading Intern (US only)', expectedRuleIds: [] },
  { id: '07', text: 'I need to load a golang binary for our microservice', expectedRuleIds: [] }, // "oa" inside "load" must NOT trigger!
  { id: '08', text: 'Internal tooling refactor for frontend dashboards', expectedRuleIds: [] }, // "intern" inside "internal" must NOT trigger!
  {
    id: '09',
    text: 'PostgreSQL 18 adds async I/O subsystem',
    expectedRuleIds: ['backend-systems'],
  },
  {
    id: '10',
    text: 'Tuning PostgreSQL partial index scans for multi-tenant tables',
    expectedRuleIds: ['backend-systems', 'pg-performance-strict'],
  },
  {
    id: '11',
    text: 'Scaling Redis Pub/Sub across Node.js worker clusters',
    expectedRuleIds: ['backend-systems'],
  },
  { id: '12', text: 'Migrating WordPress Redis plugin cache', expectedRuleIds: [] }, // excluded "wordpress"
  {
    id: '13',
    text: 'Designing fault-tolerant BullMQ queues in TypeScript',
    expectedRuleIds: ['backend-systems'],
  },
  {
    id: '14',
    text: 'Introduction to distributed systems consensus with Raft',
    expectedRuleIds: ['backend-systems'],
  },
  { id: '15', text: 'Daft Punk vinyl reissue drops Friday', expectedRuleIds: ['music-tours'] },
  {
    id: '16',
    text: 'Arijit Singh announces India arena tour dates',
    expectedRuleIds: ['music-tours'],
  },
  {
    id: '17',
    text: 'Coldplay Mumbai tour extra show cancelled due to weather',
    expectedRuleIds: [],
  }, // excluded "cancelled"
  {
    id: '18',
    text: 'New Kendrick Lamar album tracks leak ahead of release',
    expectedRuleIds: ['music-tours'],
  },
  { id: '19', text: 'How to center a div in CSS Grid', expectedRuleIds: [] },
  { id: '20', text: 'Google Code Jam archive problems and solutions', expectedRuleIds: [] },
  {
    id: '21',
    text: 'Zerodha hiring intern for Node.js & Redis backend team',
    expectedRuleIds: ['backend-systems', 'internships-india'],
  },
  { id: '22', text: 'How B-tree index compaction works in SQLite', expectedRuleIds: [] }, // matchMode 'all' needs postgresql too
  {
    id: '23',
    text: 'Off-campus OA preparation guide for 2028 grads',
    expectedRuleIds: ['internships-india'],
  },
  {
    id: '24',
    text: 'Razorpay internships open for backend engineers',
    expectedRuleIds: ['internships-india'],
  },
  { id: '25', text: 'Debugging Docker networking on Windows', expectedRuleIds: [] },
];

describe('AlertRuleEngine Labeled Eval Suite (25 cases)', () => {
  it('achieves 100% precision and recall across 25 multi-watchlist alert scenarios', () => {
    const engine = new AlertRuleEngine(RULES);
    let exactMatches = 0;

    for (const testCase of EVAL_CASES) {
      const hits = engine.evaluate(testCase.text).map((h) => h.ruleId);
      const expectedSorted = [...testCase.expectedRuleIds].sort();
      expect(hits, `Case ${testCase.id}: "${testCase.text}"`).toEqual(expectedSorted);
      exactMatches += 1;
    }

    console.info(
      `[alertEval] passed=${exactMatches}/${EVAL_CASES.length} (100.0% exact rule match)`,
    );
  });

  it('evaluates 500 rules against 1,000 articles in a single linear pass cleanly', () => {
    const manyRules: AlertRuleSpec[] = Array.from({ length: 500 }, (_, i) => ({
      id: `bulk-rule-${i}`,
      watchlistId: 'wl-bulk',
      name: `Bulk Rule ${i}`,
      includeTerms: [`kw_${i}_alpha`, `kw_${i}_beta`],
    }));

    const engine = new AlertRuleEngine(manyRules);
    const start = performance.now();
    let totalHits = 0;

    for (let i = 0; i < 1000; i++) {
      const text =
        i % 50 === 0
          ? `Breaking release mentions kw_${i % 500}_alpha in production`
          : 'Routine status update with no special keywords present';
      totalHits += engine.evaluate(text).length;
    }

    const elapsedMs = performance.now() - start;
    console.info(
      `[alertEval] 500 rules x 1000 docs evaluated in ${elapsedMs.toFixed(1)}ms (hits=${totalHits})`,
    );

    expect(totalHits).toBe(20);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
