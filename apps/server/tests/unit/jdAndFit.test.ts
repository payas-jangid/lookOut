import { describe, expect, it } from 'vitest';
import {
  evaluateJobFit,
  extractJobDetailsHeuristic,
  mergeJobDetails,
  parseLatexResume,
} from '../../src/domain/index.js';

describe('extractJobDetailsHeuristic', () => {
  it('extracts structured details, eligible batches, apply link, and splits required vs preferred skills', () => {
    const jd = `
Stripe opens Summer 2027 SWE Intern applications in Bengaluru
Location: Bengaluru (Hybrid)
Stipend: ₹1,00,000/month
Duration: 10-12 weeks
Deadline: 15 Feb 2027
Apply here: https://boards.greenhouse.io/stripe/jobs/778899

Eligibility:
Open to 2027 and 2028 batch B.Tech/M.Tech CS/IT students with minimum CGPA 7.5/10.

Requirements:
- Strong fundamentals in Data Structures and Algorithms
- Experience with Go, PostgreSQL, Redis, and Docker
- Familiarity with REST APIs and Git

Preferred:
- Exposure to Kubernetes and Kafka
- Knowledge of TypeScript and React
`;

    const details = extractJobDetailsHeuristic({
      title: 'Stripe opens Summer 2027 SWE Intern applications',
      url: 'https://github.com/SimplifyJobs/Summer2027-Internships/commit/abcdef123',
      text: jd,
    });

    expect(details.company).toBe('Stripe');
    expect(details.jobType).toBe('INTERNSHIP');
    expect(details.workMode).toBe('HYBRID');
    expect(details.location).toContain('Bengaluru');
    expect(details.eligibleBatches).toEqual([2027, 2028]);
    expect(details.minCgpa).toBe(7.5);
    expect(details.cgpaScale).toBe(10);
    expect(details.isUnpaid).toBe(false);
    expect(details.compensation).toContain('1,00,000');
    expect(details.duration).toContain('10-12 weeks');
    expect(details.deadline).toContain('15 Feb 2027');
    expect(details.applyUrl).toBe('https://boards.greenhouse.io/stripe/jobs/778899');
    expect(details.requiredSkills).toEqual(
      expect.arrayContaining([
        'Data Structures & Algorithms',
        'Go',
        'PostgreSQL',
        'Redis',
        'Docker',
      ]),
    );
    expect(details.preferredSkills).toEqual(
      expect.arrayContaining(['Kubernetes', 'Kafka', 'TypeScript', 'React']),
    );
    expect(details.summaryBullets.length).toBeGreaterThanOrEqual(3);
  });

  it('does not guess graduation batch solely from Summer 2027 internship title', () => {
    const details = extractJobDetailsHeuristic({
      title: 'Summer 2027 Software Engineering Intern',
      text: 'Build scalable APIs using Python and AWS.',
    });
    expect(details.eligibleBatches).toEqual([]);
  });

  it('preserves inline skills after Required:/Preferred:/Tech stack: headings', () => {
    const details = extractJobDetailsHeuristic({
      title: 'Backend Intern',
      text: 'Required: Go, C#, Kubernetes\nPreferred: Kafka, GraphQL\nTech stack: PostgreSQL, Redis',
    });
    expect(details.requiredSkills).toEqual(
      expect.arrayContaining(['Go', 'C#', 'Kubernetes', 'PostgreSQL', 'Redis']),
    );
    expect(details.preferredSkills).toEqual(expect.arrayContaining(['Kafka', 'GraphQL']));
  });

  it('splits single-paragraph Required: and Preferred: headings cleanly', () => {
    const details = extractJobDetailsHeuristic({
      title: 'Backend Engineering Intern',
      text: 'Summer 2028 Backend Intern - Remote. Batch: 2028. Required: TypeScript, Node.js, PostgreSQL, Redis. Preferred: Kubernetes, Go.',
    });
    expect(details.requiredSkills).toEqual(
      expect.arrayContaining(['TypeScript', 'Node.js', 'PostgreSQL', 'Redis']),
    );
    expect(details.requiredSkills).not.toEqual(expect.arrayContaining(['Kubernetes']));
    expect(details.preferredSkills).toEqual(expect.arrayContaining(['Kubernetes', 'Go']));
  });

  it('merges optional LLM fields without dropping valid heuristic details', () => {
    const heuristic = extractJobDetailsHeuristic({
      title: 'Backend Intern',
      text: '2027 batch eligible. Required: PostgreSQL, Docker.',
    });
    const merged = mergeJobDetails(heuristic, {
      company: 'Rubrik',
      requiredSkills: ['Distributed Systems', 'PostgreSQL'],
      eligibleBatches: [2028, 1999], // 1999 invalid and filtered out
      summaryBullets: ['Build distributed backup services at Rubrik.'],
    });
    expect(merged.company).toBe('Rubrik');
    expect(merged.eligibleBatches).toEqual([2027, 2028]);
    expect(merged.requiredSkills).toEqual(
      expect.arrayContaining(['System Design', 'PostgreSQL', 'Docker']),
    );
    expect(merged.summaryBullets).toEqual(['Build distributed backup services at Rubrik.']);
  });
});

describe('evaluateJobFit', () => {
  const sampleResume = parseLatexResume(`
\\begin{document}
\\section{Skills}
Languages: TypeScript, Go, C++
Databases: PostgreSQL, Redis
Tools: Docker, Git
\\section{Projects}
Built distributed job queue with Redis and PostgreSQL.
\\end{document}
`);

  it('reports GOOD_FIT and keyword coverage with section attribution and escaped LaTeX snippet', () => {
    const job = extractJobDetailsHeuristic({
      title: 'Backend Intern',
      text: `
Eligibility: 2027 batch B.Tech CS, min CGPA 7.5/10
Location: Bengaluru (Hybrid)
Requirements:
- Go, PostgreSQL, Redis, C#, Kubernetes
Preferred:
- Docker, TypeScript
`,
    });

    const evalRes = evaluateJobFit(
      job,
      {
        gradYear: 2027,
        degree: 'B.Tech',
        branch: 'Computer Science',
        cgpa: 8.4,
        cgpaScale: 10,
        preferredLocations: ['Bengaluru', 'Remote'],
        targetRoles: ['Backend', 'Intern'],
        openToUnpaid: false,
      },
      sampleResume,
    );

    expect(evalRes.fitVerdict).toBe('GOOD_FIT');
    expect(evalRes.resumeAnalysis).not.toBeNull();
    expect(
      evalRes.resumeAnalysis!.matchedKeywords.some(
        (k) => k.keyword === 'Redis' && k.sections.includes('Skills'),
      ),
    ).toBe(true);
    expect(evalRes.resumeAnalysis!.missingKeywords.map((k) => k.keyword)).toEqual(
      expect.arrayContaining(['C#', 'Kubernetes']),
    );
    // Required 3/5 (60%) * 0.8 + Preferred 2/2 (100%) * 0.2 = 68%
    expect(evalRes.resumeAnalysis!.coveragePct).toBe(68);
    expect(evalRes.resumeAnalysis!.suggestedLatexSnippet).toContain('C\\#');
    expect(evalRes.resumeAnalysis!.suggestedLatexSnippet).toContain('Kubernetes');
  });

  it('flags NOT_ELIGIBLE on batch mismatch and unpaid role when excluded', () => {
    const job = extractJobDetailsHeuristic({
      title: 'Unpaid Backend Intern',
      text: '2026 batch only. Unpaid internship (no stipend). Required: Python.',
    });

    const evalRes = evaluateJobFit(
      job,
      {
        gradYear: 2027,
        degree: 'B.Tech',
        branch: 'CS',
        cgpa: null,
        cgpaScale: null,
        preferredLocations: [],
        targetRoles: [],
        openToUnpaid: false,
      },
      null,
    );

    expect(evalRes.fitVerdict).toBe('NOT_ELIGIBLE');
    expect(evalRes.fitChecks.some((c) => c.field === 'batch' && c.status === 'fail')).toBe(true);
    expect(evalRes.fitChecks.some((c) => c.field === 'compensation' && c.status === 'fail')).toBe(
      true,
    );
  });
});
