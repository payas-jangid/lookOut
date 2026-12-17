import { AhoCorasick } from './ahoCorasick.js';

export interface AlertRuleSpec {
  readonly id: string;
  readonly watchlistId: string;
  readonly name: string;
  readonly includeTerms: readonly string[];
  readonly excludeTerms?: readonly string[];
  readonly matchMode?: 'any' | 'all';
  readonly wholeWord?: boolean;
}

export interface AlertRuleMatch {
  readonly ruleId: string;
  readonly watchlistId: string;
  readonly ruleName: string;
  readonly matchedIncludeTerms: readonly string[];
}

interface CompiledRule {
  readonly spec: AlertRuleSpec;
  readonly includeSet: readonly string[];
  readonly excludeSet: readonly string[];
  readonly matchMode: 'any' | 'all';
  readonly wholeWord: boolean;
}

function normalizeTerms(terms: readonly string[] | undefined): string[] {
  if (!terms) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const term of terms) {
    const clean = term.trim().toLowerCase();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Compiles all active alert rules (including positive and negative terms) into
 * shared Aho-Corasick automatons so incoming articles are evaluated in linear time.
 */
export class AlertRuleEngine {
  private readonly wholeWordAutomaton: AhoCorasick;
  private readonly substringAutomaton: AhoCorasick;
  private readonly wholeWordTermToRules = new Map<string, number[]>();
  private readonly substringTermToRules = new Map<string, number[]>();
  private readonly rules: CompiledRule[] = [];

  constructor(rules: readonly AlertRuleSpec[]) {
    const wholeWordTerms: string[] = [];
    const substringTerms: string[] = [];

    for (const rawRule of rules) {
      const includeSet = normalizeTerms(rawRule.includeTerms);
      if (includeSet.length === 0) continue;

      const excludeSet = normalizeTerms(rawRule.excludeTerms);
      const matchMode = rawRule.matchMode ?? 'any';
      const wholeWord = rawRule.wholeWord ?? true;
      const ruleIndex = this.rules.length;

      this.rules.push({
        spec: rawRule,
        includeSet,
        excludeSet,
        matchMode,
        wholeWord,
      });

      const targetList = wholeWord ? wholeWordTerms : substringTerms;
      const targetIndex = wholeWord ? this.wholeWordTermToRules : this.substringTermToRules;

      for (const term of [...includeSet, ...excludeSet]) {
        targetList.push(term);
        let mapped = targetIndex.get(term);
        if (!mapped) {
          mapped = [];
          targetIndex.set(term, mapped);
        }
        if (!mapped.includes(ruleIndex)) {
          mapped.push(ruleIndex);
        }
      }
    }

    this.wholeWordAutomaton = new AhoCorasick(wholeWordTerms);
    this.substringAutomaton = new AhoCorasick(substringTerms);
  }

  evaluate(text: string): AlertRuleMatch[] {
    if (this.rules.length === 0 || text.trim().length === 0) return [];

    const matchedWholeTerms = new Set(
      this.wholeWordAutomaton.search(text, { wholeWord: true }).map((m) => m.pattern),
    );
    const matchedSubTerms = new Set(
      this.substringAutomaton.search(text, { wholeWord: false }).map((m) => m.pattern),
    );

    const candidateRuleIndices = new Set<number>();
    for (const term of matchedWholeTerms) {
      for (const idx of this.wholeWordTermToRules.get(term) ?? []) {
        candidateRuleIndices.add(idx);
      }
    }
    for (const term of matchedSubTerms) {
      for (const idx of this.substringTermToRules.get(term) ?? []) {
        candidateRuleIndices.add(idx);
      }
    }

    const alerts: AlertRuleMatch[] = [];
    for (const ruleIdx of candidateRuleIndices) {
      const rule = this.rules[ruleIdx]!;
      const termHits = rule.wholeWord ? matchedWholeTerms : matchedSubTerms;

      const excluded = rule.excludeSet.some((term) => termHits.has(term));
      if (excluded) continue;

      const matchedIncludes = rule.includeSet.filter((term) => termHits.has(term));
      const passes =
        rule.matchMode === 'all'
          ? matchedIncludes.length === rule.includeSet.length
          : matchedIncludes.length > 0;

      if (!passes) continue;

      alerts.push({
        ruleId: rule.spec.id,
        watchlistId: rule.spec.watchlistId,
        ruleName: rule.spec.name,
        matchedIncludeTerms: matchedIncludes,
      });
    }

    return alerts.sort((a, b) => a.ruleId.localeCompare(b.ruleId));
  }
}
