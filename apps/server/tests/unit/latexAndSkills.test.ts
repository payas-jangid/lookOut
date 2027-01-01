import { describe, expect, it } from 'vitest';
import {
  extractSkillsFromText,
  findTargetSkillsInText,
  parseLatexResume,
} from '../../src/domain/index.js';

describe('parseLatexResume', () => {
  it('strips preamble, comments, formatting macros, and keeps escaped literals and sections', () => {
    const tex = `
\\documentclass[letterpaper,11pt]{article}
\\usepackage{hyperref}
% Full-line comment should disappear: Ruby on Rails
\\begin{document}
\\begin{center}
  \\textbf{\\Huge Ada Lovelace} \\\\
  \\href{https://github.com/ada}{GitHub} $|$ \\href{mailto:ada@example.com}{ada@example.com}
\\end{center}

\\section{Technical Skills}
\\textbf{Languages}{: TypeScript, C++, C\\#, Go, SQL} \\\\
\\textbf{Backend}{: Node.js, PostgreSQL, Redis, Docker} % inline comment: Kafka

\\section{Experience}
\\resumeSubheading
  {Acme Corp}{Bengaluru}
  {Backend Intern}{May 2026 -- Jul 2026}
  \\resumeItem{Improved p95 latency by 35\\% using Redis caching and \\textbf{PostgreSQL} indexes.}
  \\resumeItem{Built \\href{https://example.com}{REST API} endpoints in .NET and Express.js.}

\\section{Education}
B.Tech in Computer Science (2027)
\\end{document}
`;

    const parsed = parseLatexResume(tex);
    expect(parsed.hasDocumentEnv).toBe(true);
    expect(parsed.sections.map((s) => s.kind)).toEqual([
      'SUMMARY',
      'SKILLS',
      'EXPERIENCE',
      'EDUCATION',
    ]);
    expect(parsed.plainText).toContain('C++');
    expect(parsed.plainText).toContain('C#');
    expect(parsed.plainText).toContain('Node.js');
    expect(parsed.plainText).toContain('35%');
    expect(parsed.plainText).toContain('.NET');
    expect(parsed.plainText).not.toContain('Ruby on Rails');
    expect(parsed.plainText).not.toContain('Kafka');
    expect(parsed.plainText).not.toContain('\\textbf');
    expect(parsed.plainText).not.toContain('\\href');
    expect(parsed.warnings).toEqual([]);
  });

  it('flags ATS warnings for missing document env, includegraphics, and unbalanced braces', () => {
    const parsed = parseLatexResume('\\section{Skills}\n\\includegraphics{photo.png} Python {');
    expect(parsed.hasDocumentEnv).toBe(false);
    expect(parsed.warnings.some((w) => w.includes('includegraphics'))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes('Unbalanced curly braces'))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes('\\begin{document}'))).toBe(true);
  });
});

describe('skillCatalog boundary-safe matching', () => {
  it('handles symbol-bearing skills without false matches', () => {
    const extracted = extractSkillsFromText(
      'Experience with C++, C#, .NET, Node.js, React, and CI/CD pipelines.',
    );
    expect(extracted).toContain('C++');
    expect(extracted).toContain('C#');
    expect(extracted).toContain('.NET');
    expect(extracted).toContain('Node.js');
    expect(extracted).toContain('React');
    expect(extracted).toContain('CI/CD');
    expect(extracted).not.toContain('C');
  });

  it('avoids false positives on ambiguous English prose and resolves aliases', () => {
    const prose =
      'Go to our careers page to work with the rest of the team for Spring 2027 Intern roles in R&D.';
    const proseSkills = extractSkillsFromText(prose);
    expect(proseSkills).not.toContain('Go');
    expect(proseSkills).not.toContain('REST API');
    expect(proseSkills).not.toContain('Spring Boot');
    expect(proseSkills).not.toContain('R');

    const realTech = extractSkillsFromText(
      'Stack: golang, k8s, postgres, ts, nodejs, cpp, reactjs.',
    );
    expect(realTech).toEqual(
      expect.arrayContaining([
        'Go',
        'Kubernetes',
        'PostgreSQL',
        'TypeScript',
        'Node.js',
        'C++',
        'React',
      ]),
    );

    const matched = findTargetSkillsInText(
      ['Kubernetes', 'PostgreSQL', 'C++', 'C'],
      'Built backend services in cpp with postgres deployed on k8s.',
    );
    expect(matched.has('Kubernetes')).toBe(true);
    expect(matched.has('PostgreSQL')).toBe(true);
    expect(matched.has('C++')).toBe(true);
    expect(matched.has('C')).toBe(false);
  });
});
