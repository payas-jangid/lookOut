import { describe, expect, it } from 'vitest';
import { AhoCorasick, AlertRuleEngine } from '../../src/domain/index.js';

describe('AhoCorasick', () => {
  it('finds overlapping patterns in a single linear pass via failure links', () => {
    const ac = new AhoCorasick(['he', 'she', 'hers', 'his']);
    const matches = ac.search('ushers', { wholeWord: false });

    const matchedPatterns = matches.map((m) => m.pattern).sort();
    expect(matchedPatterns).toEqual(['he', 'hers', 'she']);
  });

  it('respects wholeWord boundaries for short tokens and symbols', () => {
    const ac = new AhoCorasick(['oa', 'go', 'c++', 'node.js']);

    const noisy = ac.search('I need to load a golang binary later');
    expect(noisy).toEqual([]);

    const real = ac.search('Passed Uber OA using C++ and Node.js, ready to go!');
    expect(real.map((m) => m.pattern)).toEqual(['oa', 'c++', 'node.js', 'go']);
  });
});

describe('AlertRuleEngine', () => {
  it('evaluates include any/all modes and exclusion overrides across multiple watchlists', () => {
    const engine = new AlertRuleEngine([
      {
        id: 'rule-intern-india',
        watchlistId: 'wl-internships',
        name: 'India SWE Internships',
        includeTerms: ['intern', 'internship', 'oa', 'off-campus'],
        excludeTerms: ['unpaid', 'us only'],
        matchMode: 'any',
      },
      {
        id: 'rule-pg-perf',
        watchlistId: 'wl-backend',
        name: 'Postgres Performance',
        includeTerms: ['postgresql', 'indexing'],
        matchMode: 'all',
      },
    ]);

    const hit1 = engine.evaluate('Atlassian off-campus OA invite for 2027 SWE');
    expect(hit1).toHaveLength(1);
    expect(hit1[0]?.ruleId).toBe('rule-intern-india');
    expect(hit1[0]?.matchedIncludeTerms).toEqual(['oa', 'off-campus']);

    const excluded = engine.evaluate('Startup hiring SWE intern (unpaid, US only)');
    expect(excluded).toEqual([]);

    const partialAll = engine.evaluate('PostgreSQL 18 adds async I/O');
    expect(partialAll).toEqual([]);

    const fullAll = engine.evaluate('PostgreSQL partial indexing deep dive');
    expect(fullAll.map((m) => m.ruleId)).toEqual(['rule-pg-perf']);
  });
});
