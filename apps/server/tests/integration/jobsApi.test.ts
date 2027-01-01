import { randomUUID } from 'node:crypto';
import inject, { type DispatchFunc } from 'light-my-request';
import { describe, expect, it } from 'vitest';
import type { JobPageFetcherPort, LlmJdExtractorPort } from '../../src/application/ports/index.js';
import { AlertRuleService } from '../../src/application/useCases/alertRuleService.js';
import { AuthService } from '../../src/application/useCases/authService.js';
import { FeedService } from '../../src/application/useCases/feedService.js';
import { IngestService } from '../../src/application/useCases/ingestService.js';
import { JobService } from '../../src/application/useCases/jobService.js';
import { ProfileService } from '../../src/application/useCases/profileService.js';
import { ResumeService } from '../../src/application/useCases/resumeService.js';
import { SourceService } from '../../src/application/useCases/sourceService.js';
import { WatchlistService } from '../../src/application/useCases/watchlistService.js';
import { JwtTokenService } from '../../src/infrastructure/auth/jwtTokenService.js';
import { ScryptPasswordHasher } from '../../src/infrastructure/auth/scryptHasher.js';
import { InMemoryCacheAdapter } from '../../src/infrastructure/cache/inMemoryCache.js';
import { InMemoryDependencyProbe } from '../../src/infrastructure/health/inMemoryProbe.js';
import {
  SafeJobPageFetcher,
  assertSafePublicHttpUrl,
} from '../../src/infrastructure/jobs/jobPageFetcher.js';
import { NoopLogger } from '../../src/infrastructure/logger/pinoLogger.js';
import {
  InMemoryJobOpeningRepository,
  InMemoryLatexResumeRepository,
  InMemoryUserProfileRepository,
} from '../../src/infrastructure/persistence/inMemory/inMemoryJobRepositories.js';
import {
  InMemoryAlertHitRepository,
  InMemoryAlertRuleRepository,
  InMemoryClusterRepository,
  InMemorySourceRepository,
  InMemoryState,
  InMemoryUserRepository,
  InMemoryWatchlistRepository,
} from '../../src/infrastructure/persistence/inMemory/inMemoryRepositories.js';
import { createApp } from '../../src/transport/http/app.js';

function buildTestApp(options?: { fetcher?: JobPageFetcherPort; llm?: LlmJdExtractorPort }) {
  const state = new InMemoryState();
  const cache = new InMemoryCacheAdapter();
  const logger = new NoopLogger();
  const userRepo = new InMemoryUserRepository(state);
  const sourceRepo = new InMemorySourceRepository(state);
  const watchlistRepo = new InMemoryWatchlistRepository(state);
  const ruleRepo = new InMemoryAlertRuleRepository(state);
  const clusterRepo = new InMemoryClusterRepository(state);
  const alertHitRepo = new InMemoryAlertHitRepository(state);
  const profileRepo = new InMemoryUserProfileRepository(state);
  const resumeRepo = new InMemoryLatexResumeRepository(state);
  const jobRepo = new InMemoryJobOpeningRepository(state);
  const hasher = new ScryptPasswordHasher();
  const tokens = new JwtTokenService('test-jwt-secret-at-least-32-chars-long');

  const stubFetcher: JobPageFetcherPort = options?.fetcher ?? {
    async fetchPage(url: string) {
      return {
        finalUrl: url,
        title: 'SWE Intern - Backend',
        company: 'Acme',
        location: 'Bengaluru',
        applyUrl: 'https://boards.greenhouse.io/acme/jobs/1234',
        text: '2027 batch B.Tech CS eligible. Requirements: Go, PostgreSQL, Redis, Docker.',
        warning: null,
      };
    },
  };

  const stubLlm: LlmJdExtractorPort = options?.llm ?? {
    providerName: 'none',
    isConfigured: () => false,
    async extract() {
      return null;
    },
  };

  const app = createApp({
    logger,
    readinessProbes: [new InMemoryDependencyProbe('memory', 'up')],
    api: {
      tokens,
      authService: new AuthService(userRepo, hasher, tokens, randomUUID),
      sourceService: new SourceService(sourceRepo),
      watchlistService: new WatchlistService(watchlistRepo, sourceRepo, cache),
      alertRuleService: new AlertRuleService(ruleRepo, watchlistRepo),
      ingestService: new IngestService(
        sourceRepo,
        watchlistRepo,
        ruleRepo,
        clusterRepo,
        alertHitRepo,
        cache,
      ),
      feedService: new FeedService(clusterRepo, watchlistRepo, alertHitRepo, cache),
      profileService: new ProfileService(profileRepo),
      resumeService: new ResumeService(resumeRepo),
      jobService: new JobService(
        jobRepo,
        profileRepo,
        resumeRepo,
        clusterRepo,
        stubFetcher,
        stubLlm,
        logger,
      ),
    },
  });

  return app as unknown as DispatchFunc;
}

describe('Jobs, profile, and multi-resume LaTeX API', () => {
  it('supports profile upsert, multiple LaTeX resumes, JD analysis, resume switching, and status updates', async () => {
    const app = buildTestApp();
    const guestRes = await inject(app, { method: 'POST', url: '/api/v1/auth/guest' });
    const { accessToken } = guestRes.json() as { accessToken: string };
    const auth = { authorization: `Bearer ${accessToken}` };

    // 1. Save eligibility profile
    const profRes = await inject(app, {
      method: 'PUT',
      url: '/api/v1/profile',
      headers: auth,
      payload: {
        gradYear: 2027,
        degree: 'B.Tech',
        branch: 'Computer Science',
        cgpa: 8.6,
        cgpaScale: 10,
        preferredLocations: ['Bengaluru', 'Remote'],
        targetRoles: ['Backend', 'SWE Intern'],
        openToUnpaid: false,
      },
    });
    expect(profRes.statusCode).toBe(200);
    expect(profRes.json().profile.gradYear).toBe(2027);

    // 2. Preview LaTeX parsing
    const previewRes = await inject(app, {
      method: 'POST',
      url: '/api/v1/resumes/preview',
      headers: auth,
      payload: {
        contentTex:
          '\\begin{document}\\section{Skills}Go, PostgreSQL, Redis, Docker\\end{document}',
      },
    });
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.json().parsed.sections[0].heading).toBe('Skills');

    // 3. Create two LaTeX resumes (Backend vs Frontend)
    const backendRes = await inject(app, {
      method: 'POST',
      url: '/api/v1/resumes',
      headers: auth,
      payload: {
        name: 'Backend SWE',
        contentTex:
          '\\begin{document}\\section{Skills}Go, PostgreSQL, Redis, Docker\\end{document}',
      },
    });
    expect(backendRes.statusCode).toBe(201);
    const backendId = backendRes.json().resume.id as string;
    expect(backendRes.json().resume.isDefault).toBe(true);

    const frontendRes = await inject(app, {
      method: 'POST',
      url: '/api/v1/resumes',
      headers: auth,
      payload: {
        name: 'Frontend SWE',
        contentTex:
          '\\begin{document}\\section{Skills}React, TypeScript, CSS, Next.js\\end{document}',
      },
    });
    expect(frontendRes.statusCode).toBe(201);
    const frontendId = frontendRes.json().resume.id as string;
    expect(frontendRes.json().resume.isDefault).toBe(false);

    // 4. Analyze job via URL (uses mocked fetcher)
    const analyzeRes = await inject(app, {
      method: 'POST',
      url: '/api/v1/jobs/analyze',
      headers: auth,
      payload: {
        url: 'https://boards.greenhouse.io/acme/jobs/1234',
      },
    });
    expect(analyzeRes.statusCode).toBe(201);
    const report = analyzeRes.json().report;
    expect(report.fitVerdict).toBe('GOOD_FIT');
    expect(report.selectedResume.id).toBe(backendId);
    expect(report.resumeAnalysis.coveragePct).toBe(100);
    expect(report.resumeScores).toHaveLength(2);
    expect(report.resumeScores[0].resumeId).toBe(backendId);
    expect(report.resumeScores[1].resumeId).toBe(frontendId);
    const jobId = report.job.id as string;

    // 5. Switch to Frontend resume and verify lower keyword score
    const switchRes = await inject(app, {
      method: 'GET',
      url: `/api/v1/jobs/${jobId}/match?resumeId=${frontendId}`,
      headers: auth,
    });
    expect(switchRes.statusCode).toBe(200);
    expect(switchRes.json().report.selectedResume.id).toBe(frontendId);
    expect(switchRes.json().report.resumeAnalysis.coveragePct).toBe(0);
    expect(switchRes.json().report.resumeAnalysis.missingKeywords.length).toBeGreaterThanOrEqual(4);

    // 6. Update status to APPLIED & add notes
    const patchRes = await inject(app, {
      method: 'PATCH',
      url: `/api/v1/jobs/${jobId}`,
      headers: auth,
      payload: { status: 'APPLIED', notes: 'Applied via referral' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().report.job.status).toBe('APPLIED');
    expect(patchRes.json().report.job.notes).toBe('Applied via referral');

    // 7. Filter jobs list
    const appliedList = await inject(app, {
      method: 'GET',
      url: '/api/v1/jobs?status=APPLIED',
      headers: auth,
    });
    expect(appliedList.statusCode).toBe(200);
    expect(appliedList.json().items).toHaveLength(1);
    expect(appliedList.json().items[0].bestResume.name).toBe('Backend SWE');

    // 8. Delete default resume -> promotes remaining resume to default
    const delRes = await inject(app, {
      method: 'DELETE',
      url: `/api/v1/resumes/${backendId}`,
      headers: auth,
    });
    expect(delRes.statusCode).toBe(204);
    const listAfter = await inject(app, {
      method: 'GET',
      url: '/api/v1/resumes',
      headers: auth,
    });
    expect(listAfter.json().items).toHaveLength(1);
    expect(listAfter.json().items[0].isDefault).toBe(true);
  });

  it('merges optional LLM output and falls back cleanly when LLM throws', async () => {
    let shouldFail = false;
    const mockLlm: LlmJdExtractorPort = {
      providerName: 'openai_compatible',
      isConfigured: () => true,
      async extract() {
        if (shouldFail) throw new Error('upstream timeout');
        return {
          company: 'Databricks',
          summaryBullets: ['Work on distributed SQL execution engines.'],
          requiredSkills: ['Scala', 'Spark'],
        };
      },
    };
    const app = buildTestApp({ llm: mockLlm });
    const guestRes = await inject(app, { method: 'POST', url: '/api/v1/auth/guest' });
    const auth = { authorization: `Bearer ${guestRes.json().accessToken}` };

    const okRes = await inject(app, {
      method: 'POST',
      url: '/api/v1/jobs/analyze',
      headers: auth,
      payload: {
        rawText: 'Intern opening for 2027 batch. Required: Python, SQL.',
      },
    });
    expect(okRes.statusCode).toBe(201);
    expect(okRes.json().report.job.extractorSource).toBe('HYBRID');
    expect(okRes.json().report.job.company).toBe('Databricks');
    expect(okRes.json().report.job.requiredSkills).toEqual(
      expect.arrayContaining(['Scala', 'Spark', 'Python', 'SQL']),
    );

    shouldFail = true;
    const fallbackRes = await inject(app, {
      method: 'POST',
      url: '/api/v1/jobs/analyze',
      headers: auth,
      payload: {
        rawText: 'Backend Intern for 2028 batch. Required: Go, Docker.',
      },
    });
    expect(fallbackRes.statusCode).toBe(201);
    expect(fallbackRes.json().report.job.extractorSource).toBe('HEURISTIC');
    expect(fallbackRes.json().report.job.eligibleBatches).toEqual([2028]);
  });

  it('blocks SSRF targets and supports Greenhouse API and JSON-LD extraction', async () => {
    await expect(assertSafePublicHttpUrl('http://127.0.0.1:4000/health')).rejects.toThrow();
    await expect(assertSafePublicHttpUrl('http://localhost/admin')).rejects.toThrow();
    await expect(
      assertSafePublicHttpUrl('http://169.254.169.254/latest/meta-data'),
    ).rejects.toThrow();
    await expect(assertSafePublicHttpUrl('file:///etc/passwd')).rejects.toThrow();

    const ghFetcher = new SafeJobPageFetcher(
      async () =>
        new Response(
          JSON.stringify({
            title: 'Software Engineer Intern',
            location: { name: 'Bengaluru' },
            absolute_url: 'https://boards.greenhouse.io/stripe/jobs/99',
            content: '&lt;p&gt;2027 batch eligible. Required: Go, PostgreSQL.&lt;/p&gt;',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      5000,
      true,
    );
    const ghPage = await ghFetcher.fetchPage('https://boards.greenhouse.io/stripe/jobs/99');
    expect(ghPage.title).toBe('Software Engineer Intern');
    expect(ghPage.location).toBe('Bengaluru');
    expect(ghPage.text).toContain('PostgreSQL');

    const ldFetcher = new SafeJobPageFetcher(
      async () =>
        new Response(
          `<html><head><script type="application/ld+json">${JSON.stringify({
            '@type': 'JobPosting',
            title: 'Systems Intern',
            hiringOrganization: { name: 'Cloudflare' },
            description: '<p>2027 batch. Rust and Linux required.</p>',
          })}</script></head></html>`,
          { status: 200, headers: { 'content-type': 'text/html' } },
        ),
      5000,
      true,
    );
    const ldPage = await ldFetcher.fetchPage('https://example.com/careers/systems-intern');
    expect(ldPage.company).toBe('Cloudflare');
    expect(ldPage.text).toContain('Rust and Linux');
  });
});
