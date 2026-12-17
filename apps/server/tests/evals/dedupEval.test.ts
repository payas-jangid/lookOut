import { describe, expect, it } from 'vitest';
import {
  areNearDuplicateArticles,
  canonicalizeUrl,
  type ClusterableArticle,
} from '../../src/domain/index.js';

interface LabeledPair {
  readonly id: string;
  readonly expectedDuplicate: boolean;
  readonly a: {
    readonly source: string;
    readonly url: string;
    readonly title: string;
    readonly summary?: string;
  };
  readonly b: {
    readonly source: string;
    readonly url: string;
    readonly title: string;
    readonly summary?: string;
  };
}

function toArticle(
  id: string,
  input: {
    readonly source: string;
    readonly url: string;
    readonly title: string;
    readonly summary?: string;
  },
): ClusterableArticle {
  const { canonicalUrl, urlHash } = canonicalizeUrl(input.url);
  return {
    id,
    sourceId: input.source,
    canonicalUrl,
    urlHash,
    title: input.title,
    summary: input.summary,
    publishedAtMs: Date.UTC(2026, 11, 17, 0, 0, 0),
    engagementScore: 10,
  };
}

const LABELED_PAIRS: readonly LabeledPair[] = [
  // --- 20 TRUE DUPLICATE PAIRS ---
  {
    id: 'dup-01-same-url-utm',
    expectedDuplicate: true,
    a: {
      source: 'reddit',
      url: 'https://razorpay.com/jobs/intern-2027?utm_source=reddit',
      title: 'Razorpay Summer 2027 Backend Intern open',
    },
    b: {
      source: 'hn',
      url: 'https://razorpay.com/jobs/intern-2027?ref=hn',
      title: 'Razorpay hiring 2027 backend interns',
    },
  },
  {
    id: 'dup-02-stripe-paraphrase',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://stripe.com/jobs/listing/swe-intern/1',
      title: 'Stripe opens Summer 2027 Software Engineering Internship applications in Bengaluru',
    },
    b: {
      source: 'reddit-cscq',
      url: 'https://boards.greenhouse.io/stripe/1',
      title:
        'Stripe Summer 2027 Software Engineering Internship applications are now open in Bengaluru',
    },
  },
  {
    id: 'dup-03-postgres-18',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://postgresql.org/about/news/postgres-18/',
      title: 'PostgreSQL 18 Released with Asynchronous I/O and Virtual Generated Columns',
    },
    b: {
      source: 'lobsters',
      url: 'https://pgblog.example.com/pg18-notes',
      title: 'PostgreSQL 18 released featuring asynchronous I/O and virtual generated columns',
    },
  },
  {
    id: 'dup-04-atlassian-oa',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://reddit.com/r/developersIndia/1',
      title: 'Atlassian off-campus Summer 2027 SWE Intern OA links rolling out',
    },
    b: {
      source: 'reddit-internships',
      url: 'https://reddit.com/r/internships/99',
      title: 'Atlassian Summer 2027 SWE Intern off-campus OA links started rolling out',
    },
  },
  {
    id: 'dup-05-node-25',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://nodejs.org/en/blog/release/v25.0.0',
      title: 'Node.js 25.0.0 Released with built-in permission model updates',
    },
    b: {
      source: 'blog',
      url: 'https://devblog.example.org/node-25',
      title: 'Node.js 25.0.0 release brings built-in permission model updates',
    },
  },
  {
    id: 'dup-06-redis-license',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://redis.io/blog/redis-8-agpl',
      title: 'Redis 8 returns to AGPLv3 open source licensing',
    },
    b: {
      source: 'reddit-prog',
      url: 'https://arstechnica.com/tech/redis-8-agpl',
      title: 'Redis 8 adopts AGPLv3 open source licensing again',
    },
  },
  {
    id: 'dup-07-flipkart-grid',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://unstop.com/flipkart-grid-9',
      title: 'Flipkart GRiD 9.0 registrations open for 2027 and 2028 batch',
    },
    b: {
      source: 'github',
      url: 'https://github.com/india-tech/events/issues/42',
      title: 'Registrations open for Flipkart GRiD 9.0 for 2027 and 2028 batches',
    },
  },
  {
    id: 'dup-08-vite-6',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://vite.dev/blog/announcing-vite6',
      title: 'Announcing Vite 6 with Environment API support',
    },
    b: {
      source: 'lobsters',
      url: 'https://jsweekly.com/vite-6',
      title: 'Vite 6 announced with new Environment API support',
    },
  },
  {
    id: 'dup-09-uber-hacktag',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://reddit.com/r/developersIndia/200',
      title: 'Uber HackTag 2027 India SWE Intern challenge applications live',
    },
    b: {
      source: 'reddit-btech',
      url: 'https://reddit.com/r/Btechtards/200',
      title: 'Applications live for Uber HackTag 2027 India SWE Intern challenge',
    },
  },
  {
    id: 'dup-10-sqlite-concurrent',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://sqlite.org/wal2.html',
      title: 'Scaling SQLite to 100k concurrent reads in production',
    },
    b: {
      source: 'lobsters',
      url: 'https://systems.example.com/sqlite-100k',
      title: 'How we scaled SQLite to 100k concurrent reads in production',
    },
  },
  {
    id: 'dup-11-zerodha-internship',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://zerodha.tech/interns',
      title: 'Zerodha Tech opens 6-month Systems and Backend Internship applications',
    },
    b: {
      source: 'hn',
      url: 'https://news.ycombinator.com/item?id=881',
      title: 'Zerodha Tech 6-month Systems and Backend Internship applications open',
    },
  },
  {
    id: 'dup-12-prisma-orm',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://prisma.io/blog/rust-free-engine',
      title: 'Prisma ORM ships TypeScript query compiler replacing Rust binary',
    },
    b: {
      source: 'reddit-ts',
      url: 'https://reddit.com/r/typescript/77',
      title: 'Prisma ORM launches TypeScript query compiler to replace Rust binary',
    },
  },
  {
    id: 'dup-13-youtube-shortlink',
    expectedDuplicate: true,
    a: {
      source: 'reddit-music',
      url: 'https://youtu.be/abc12345?si=share1',
      title: 'Fred again.. Boiler Room London full set video',
    },
    b: {
      source: 'reddit-edm',
      url: 'https://www.youtube.com/watch?v=abc12345&feature=youtu.be',
      title: 'Watch Fred again.. full Boiler Room London set',
    },
  },
  {
    id: 'dup-14-goldman-sachs',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://goldmansachs.com/careers/2027-eng',
      title: 'Goldman Sachs 2027 Summer Analyst Engineering Campus Hiring India',
    },
    b: {
      source: 'reddit-btech',
      url: 'https://reddit.com/r/Btechtards/302',
      title: 'Goldman Sachs Summer Analyst 2027 Engineering Campus Hiring open in India',
    },
  },
  {
    id: 'dup-15-tailwind-v4',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://tailwindcss.com/blog/tailwindcss-v4',
      title: 'Tailwind CSS v4.0 released with Oxide CSS engine',
    },
    b: {
      source: 'blog',
      url: 'https://frontend.example.io/tailwind-4',
      title: 'Tailwind CSS v4.0 release introduces Oxide CSS engine',
    },
  },
  {
    id: 'dup-16-github-copilot-cli',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://github.blog/2026-12-cli',
      title: 'GitHub Releases Open-Source Terminal Diff Tool for Pull Requests',
    },
    b: {
      source: 'lobsters',
      url: 'https://technews.example.com/gh-diff-cli',
      title: 'GitHub releases open-source terminal diff tool for pull requests',
    },
  },
  {
    id: 'dup-17-linux-kernel-618',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://lkml.org/6.18',
      title: 'Linux Kernel 6.18 released with faster io_uring zero-copy sockets',
    },
    b: {
      source: 'reddit-linux',
      url: 'https://phoronix.com/news/Linux-6.18-released',
      title: 'Linux Kernel 6.18 ships with faster io_uring zero-copy socket support',
    },
  },
  {
    id: 'dup-18-cloudflare-workers',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://blog.cloudflare.com/queues-ga',
      title: 'Cloudflare Queues adds pull consumers and dead-letter replay',
    },
    b: {
      source: 'reddit-webdev',
      url: 'https://reddit.com/r/webdev/551',
      title: 'Cloudflare Queues launches pull consumers with dead-letter replay',
    },
  },
  {
    id: 'dup-19-rubrik-intern',
    expectedDuplicate: true,
    a: {
      source: 'reddit-devindia',
      url: 'https://rubrik.com/careers/interns-2027',
      title: 'Rubrik India Summer 2027 Systems SWE Intern applications open',
    },
    b: {
      source: 'reddit-cscq',
      url: 'https://reddit.com/r/cscareerquestions/901',
      title: 'Rubrik opens Summer 2027 Systems SWE Intern applications in India',
    },
  },
  {
    id: 'dup-20-docker-desktop',
    expectedDuplicate: true,
    a: {
      source: 'hn',
      url: 'https://docker.com/blog/compose-watch',
      title: 'Docker Compose adds native build caching and fast file sync',
    },
    b: {
      source: 'lobsters',
      url: 'https://devops.example.org/compose-sync',
      title: 'Docker Compose introduces native build caching with fast file sync',
    },
  },

  // --- 20 HARD NON-DUPLICATE PAIRS ---
  {
    id: 'nondup-01-google-vs-microsoft',
    expectedDuplicate: false,
    a: {
      source: 'reddit-cscq',
      url: 'https://careers.google.com/intern-2027',
      title: 'Google opens Summer 2027 SWE Intern applications today',
    },
    b: {
      source: 'reddit-cscq',
      url: 'https://careers.microsoft.com/intern-2027',
      title: 'Microsoft opens Summer 2027 SWE Intern applications today',
    },
  },
  {
    id: 'nondup-02-postgres-18-vs-17',
    expectedDuplicate: false,
    a: {
      source: 'hn',
      url: 'https://postgresql.org/news/18',
      title: 'PostgreSQL 18 Released with Asynchronous I/O',
    },
    b: {
      source: 'hn',
      url: 'https://postgresql.org/news/17.2',
      title: 'PostgreSQL 17.2 Security Patch Released',
    },
  },
  {
    id: 'nondup-03-amazon-vs-flipkart',
    expectedDuplicate: false,
    a: {
      source: 'reddit-devindia',
      url: 'https://amazon.jobs/intern-2027',
      title: 'Amazon India 6-Month SDE Intern applications are open',
    },
    b: {
      source: 'reddit-devindia',
      url: 'https://flipkart.com/careers/intern-2027',
      title: 'Flipkart India 6-Month SDE Intern applications are open',
    },
  },
  {
    id: 'nondup-04-year-2026-vs-2027',
    expectedDuplicate: false,
    a: {
      source: 'reddit-cscq',
      url: 'https://databricks.com/careers/2026',
      title: 'Databricks Summer 2026 SWE Intern results thread',
    },
    b: {
      source: 'reddit-cscq',
      url: 'https://databricks.com/careers/2027',
      title: 'Databricks Summer 2027 SWE Intern results thread',
    },
  },
  {
    id: 'nondup-05-redis-vs-valkey',
    expectedDuplicate: false,
    a: {
      source: 'hn',
      url: 'https://redis.io/benchmarks',
      title: 'Redis 8 benchmark performance analysis on multi-core clusters',
    },
    b: {
      source: 'hn',
      url: 'https://valkey.io/benchmarks',
      title: 'Valkey 8.1 benchmark performance analysis on multi-core clusters',
    },
  },
  {
    id: 'nondup-06-node-vs-bun',
    expectedDuplicate: false,
    a: {
      source: 'hn',
      url: 'https://nodejs.org/perf',
      title: 'Node.js HTTP server throughput improvements in v25',
    },
    b: {
      source: 'hn',
      url: 'https://bun.sh/perf',
      title: 'Bun HTTP server throughput improvements in v1.3',
    },
  },
  {
    id: 'nondup-07-unpaid-vs-paid-completely-different',
    expectedDuplicate: false,
    a: {
      source: 'reddit-devindia',
      url: 'https://reddit.com/r/developersIndia/11',
      title: 'Why startups offering unpaid internships hurt freshers',
    },
    b: {
      source: 'reddit-devindia',
      url: 'https://reddit.com/r/developersIndia/12',
      title: 'How to prepare DBMS and OS for campus SDE interviews',
    },
  },
  {
    id: 'nondup-08-rust-vs-go',
    expectedDuplicate: false,
    a: {
      source: 'lobsters',
      url: 'https://rust-lang.org/1.90',
      title: 'Building high-throughput network proxies in Rust',
    },
    b: {
      source: 'lobsters',
      url: 'https://go.dev/blog/proxies',
      title: 'Building high-throughput network proxies in Go',
    },
  },
  {
    id: 'nondup-09-music-vs-tech',
    expectedDuplicate: false,
    a: {
      source: 'reddit-music',
      url: 'https://pitchfork.com/album-review-1',
      title: 'Tame Impala announces 2027 world tour and new live album',
    },
    b: {
      source: 'hn',
      url: 'https://postgres.example.com/vacuum',
      title: 'Understanding PostgreSQL autovacuum freeze thresholds',
    },
  },
  {
    id: 'nondup-10-cf-round-1097-vs-1098',
    expectedDuplicate: false,
    a: {
      source: 'cf',
      url: 'https://codeforces.com/contest/1097',
      title: 'Codeforces Round 1097 (Div. 2) Editorial and Solutions',
    },
    b: {
      source: 'cf',
      url: 'https://codeforces.com/contest/1098',
      title: 'Codeforces Round 1098 (Div. 2) Editorial and Solutions',
    },
  },
  {
    id: 'nondup-11-react-vs-svelte',
    expectedDuplicate: false,
    a: {
      source: 'reddit-webdev',
      url: 'https://react.dev/compiler',
      title: 'React Compiler automatic memoization deep dive',
    },
    b: {
      source: 'reddit-webdev',
      url: 'https://svelte.dev/runes',
      title: 'Svelte 5 runes fine-grained reactivity deep dive',
    },
  },
  {
    id: 'nondup-12-leetcode-vs-system-design',
    expectedDuplicate: false,
    a: {
      source: 'reddit-cscq',
      url: 'https://reddit.com/r/cscq/501',
      title: 'Best dynamic programming patterns for coding interviews',
    },
    b: {
      source: 'reddit-cscq',
      url: 'https://reddit.com/r/cscq/502',
      title: 'Consistent hashing and sharding in distributed caches',
    },
  },
  {
    id: 'nondup-13-fastapi-vs-express',
    expectedDuplicate: false,
    a: {
      source: 'hn',
      url: 'https://fastapi.tiangolo.com/async',
      title: 'FastAPI async database pooling best practices',
    },
    b: {
      source: 'hn',
      url: 'https://expressjs.com/perf',
      title: 'Express middleware performance and pooling best practices',
    },
  },
  {
    id: 'nondup-14-razorpay-vs-phonepe',
    expectedDuplicate: false,
    a: {
      source: 'reddit-devindia',
      url: 'https://razorpay.com/eng/upi',
      title: 'How Razorpay handles 10k UPI webhook retries per second',
    },
    b: {
      source: 'reddit-devindia',
      url: 'https://phonepe.com/eng/upi',
      title: 'How PhonePe handles 10k UPI ledger settlements per second',
    },
  },
  {
    id: 'nondup-15-nvidia-vs-amd',
    expectedDuplicate: false,
    a: {
      source: 'hn',
      url: 'https://nvidia.com/cuda-13',
      title: 'NVIDIA releases CUDA 13 compiler optimizations',
    },
    b: {
      source: 'hn',
      url: 'https://amd.com/rocm-7',
      title: 'AMD releases ROCm 7 compiler optimizations',
    },
  },
  {
    id: 'nondup-16-london-vs-bengaluru',
    expectedDuplicate: false,
    a: {
      source: 'reddit-jobs',
      url: 'https://bloomberg.com/london-intern',
      title: 'Bloomberg London 2027 SWE Intern interview timeline',
    },
    b: {
      source: 'reddit-devindia',
      url: 'https://deshaw.com/hyd-intern',
      title: 'DE Shaw Hyderabad 2027 SWE Intern interview timeline',
    },
  },
  {
    id: 'nondup-17-kafka-vs-rabbitmq',
    expectedDuplicate: false,
    a: {
      source: 'lobsters',
      url: 'https://kafka.apache.org/kraft',
      title: 'Apache Kafka KRaft consensus latency under partition load',
    },
    b: {
      source: 'lobsters',
      url: 'https://rabbitmq.com/quorum',
      title: 'RabbitMQ Quorum Queues Raft latency under load',
    },
  },
  {
    id: 'nondup-18-docker-vs-podman',
    expectedDuplicate: false,
    a: {
      source: 'reddit-linux',
      url: 'https://docker.com/rootless',
      title: 'Running rootless containers safely in CI pipelines',
    },
    b: {
      source: 'reddit-linux',
      url: 'https://kubernetes.io/pods',
      title: 'Debugging CrashLoopBackOff pods with ephemeral containers',
    },
  },
  {
    id: 'nondup-19-arjit-vs-weeknd',
    expectedDuplicate: false,
    a: {
      source: 'reddit-music',
      url: 'https://music.example.com/arijit-live',
      title: 'Arijit Singh announces 2027 India stadium tour dates',
    },
    b: {
      source: 'reddit-music',
      url: 'https://music.example.com/weeknd-live',
      title: 'The Weeknd announces 2027 Europe stadium tour dates',
    },
  },
  {
    id: 'nondup-20-prisma-vs-drizzle',
    expectedDuplicate: false,
    a: {
      source: 'reddit-ts',
      url: 'https://prisma.io/migrations',
      title: 'Zero-downtime PostgreSQL migrations with Prisma Migrate',
    },
    b: {
      source: 'reddit-ts',
      url: 'https://orm.drizzle.team/migrations',
      title: 'Zero-downtime PostgreSQL migrations with Drizzle Kit',
    },
  },
];

describe('Deduplication Labeled Eval Suite (40 pairs)', () => {
  it('achieves >= 90% precision and >= 90% recall across 40 labeled pairs', () => {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;

    const failures: string[] = [];

    for (const pair of LABELED_PAIRS) {
      const a = toArticle(`${pair.id}-a`, pair.a);
      const b = toArticle(`${pair.id}-b`, pair.b);
      const decision = areNearDuplicateArticles(a, b);

      if (pair.expectedDuplicate && decision.isDuplicate) tp += 1;
      else if (!pair.expectedDuplicate && decision.isDuplicate) {
        fp += 1;
        failures.push(
          `FP ${pair.id} (reason=${decision.reason}, j=${decision.jaccardScore.toFixed(2)}, d=${decision.simhashDistance})`,
        );
      } else if (pair.expectedDuplicate && !decision.isDuplicate) {
        fn += 1;
        failures.push(
          `FN ${pair.id} (reason=${decision.reason}, j=${decision.jaccardScore.toFixed(2)}, d=${decision.simhashDistance})`,
        );
      } else {
        tn += 1;
      }
    }

    const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

    console.info(
      `[dedupEval] total=${LABELED_PAIRS.length} TP=${tp} FP=${fp} FN=${fn} TN=${tn} precision=${(precision * 100).toFixed(1)}% recall=${(recall * 100).toFixed(1)}% f1=${(f1 * 100).toFixed(1)}%`,
    );
    if (failures.length > 0) {
      console.info('[dedupEval] misclassifications:', failures);
    }

    expect(precision).toBeGreaterThanOrEqual(0.9);
    expect(recall).toBeGreaterThanOrEqual(0.9);
  });
});
