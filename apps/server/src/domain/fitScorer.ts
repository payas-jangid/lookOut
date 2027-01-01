import type { StructuredJobDetails } from './jdExtractor.js';
import type { ParsedLatexResume } from './latexParser.js';
import { findTargetSkillsInText } from './skillCatalog.js';

export type FitVerdict = 'GOOD_FIT' | 'PARTIAL_FIT' | 'NOT_ELIGIBLE' | 'NEEDS_PROFILE';
export type FitCheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface UserProfileFacts {
  readonly gradYear: number | null;
  readonly degree: string | null;
  readonly branch: string | null;
  readonly cgpa: number | null;
  readonly cgpaScale: number | null;
  readonly preferredLocations: readonly string[];
  readonly targetRoles: readonly string[];
  readonly openToUnpaid: boolean;
}

export interface FitCheckItem {
  readonly field: string;
  readonly status: FitCheckStatus;
  readonly message: string;
}

export interface MatchedKeyword {
  readonly keyword: string;
  readonly importance: 'required' | 'preferred';
  readonly sections: readonly string[];
}

export interface MissingKeyword {
  readonly keyword: string;
  readonly importance: 'required' | 'preferred';
  readonly suggestedSection: string;
  readonly suggestion: string;
}

export interface ResumeFitAnalysis {
  readonly coveragePct: number;
  readonly matchedRequiredCount: number;
  readonly totalRequiredCount: number;
  readonly matchedPreferredCount: number;
  readonly totalPreferredCount: number;
  readonly matchedKeywords: readonly MatchedKeyword[];
  readonly missingKeywords: readonly MissingKeyword[];
  readonly suggestedLatexSnippet: string | null;
  readonly parseWarnings: readonly string[];
}

export interface JobFitEvaluation {
  readonly fitVerdict: FitVerdict;
  readonly fitChecks: readonly FitCheckItem[];
  readonly resumeAnalysis: ResumeFitAnalysis | null;
}

function evaluateProfileFit(
  job: StructuredJobDetails,
  profile: UserProfileFacts | null,
): { verdict: FitVerdict; checks: FitCheckItem[] } {
  const checks: FitCheckItem[] = [];

  if (
    !profile ||
    (profile.gradYear === null && !profile.degree && profile.preferredLocations.length === 0)
  ) {
    checks.push({
      field: 'profile',
      status: 'info',
      message:
        'Add your graduation batch and preferences in Resume → Profile to check eligibility.',
    });
    return { verdict: 'NEEDS_PROFILE', checks };
  }

  let hasFail = false;
  let hasWarn = false;

  // Graduation batch
  if (job.eligibleBatches.length > 0) {
    if (profile.gradYear === null) {
      hasWarn = true;
      checks.push({
        field: 'batch',
        status: 'warn',
        message: `JD specifies batch ${job.eligibleBatches.join(', ')}, but your graduation year is unset.`,
      });
    } else if (job.eligibleBatches.includes(profile.gradYear)) {
      checks.push({
        field: 'batch',
        status: 'pass',
        message: `Batch matches (${profile.gradYear} eligible).`,
      });
    } else {
      hasFail = true;
      checks.push({
        field: 'batch',
        status: 'fail',
        message: `Batch mismatch: JD asks for ${job.eligibleBatches.join(', ')}, your profile is ${profile.gradYear}.`,
      });
    }
  } else {
    checks.push({
      field: 'batch',
      status: 'info',
      message: 'No graduation batch explicitly stated in the JD.',
    });
  }

  // Degree / branch hints
  if (job.degreeHints.length > 0 && (profile.degree || profile.branch)) {
    const userText = `${profile.degree ?? ''} ${profile.branch ?? ''}`.toLowerCase();
    const matched = job.degreeHints.some((hint) => {
      const h = hint.toLowerCase();
      if (userText.includes(h)) return true;
      if (h === 'cs' && /computer|cs|software/.test(userText)) return true;
      if (h === 'b.s./bachelor' && /b\.?\s*tech|b\.?\s*e|bachelor|b\.?\s*s/.test(userText)) {
        return true;
      }
      if (h === 'm.s./master' && /m\.?\s*tech|master|m\.?\s*s|mca/.test(userText)) return true;
      if (h === 'ece/eee' && /ece|eee|electronic|electrical/.test(userText)) return true;
      return false;
    });
    checks.push({
      field: 'degree',
      status: matched ? 'pass' : 'warn',
      message: matched
        ? `Degree/branch fits (${job.degreeHints.slice(0, 4).join(', ')}).`
        : `Verify degree requirement: JD mentions ${job.degreeHints.slice(0, 4).join(', ')}.`,
    });
    if (!matched) hasWarn = true;
  }

  // CGPA threshold
  if (job.minCgpa !== null && job.cgpaScale !== null) {
    if (profile.cgpa === null || profile.cgpaScale === null) {
      hasWarn = true;
      checks.push({
        field: 'cgpa',
        status: 'warn',
        message: `JD mentions min CGPA ${job.minCgpa}/${job.cgpaScale} (not set in your profile).`,
      });
    } else if (profile.cgpaScale === job.cgpaScale) {
      if (profile.cgpa >= job.minCgpa) {
        checks.push({
          field: 'cgpa',
          status: 'pass',
          message: `CGPA ${profile.cgpa}/${profile.cgpaScale} meets minimum ${job.minCgpa}/${job.cgpaScale}.`,
        });
      } else {
        hasFail = true;
        checks.push({
          field: 'cgpa',
          status: 'fail',
          message: `CGPA ${profile.cgpa}/${profile.cgpaScale} is below stated minimum ${job.minCgpa}/${job.cgpaScale}.`,
        });
      }
    } else {
      hasWarn = true;
      checks.push({
        field: 'cgpa',
        status: 'warn',
        message: `JD requires ${job.minCgpa}/${job.cgpaScale} (your profile uses /${profile.cgpaScale} scale).`,
      });
    }
  }

  // Compensation / unpaid check
  if (job.isUnpaid && !profile.openToUnpaid) {
    hasFail = true;
    checks.push({
      field: 'compensation',
      status: 'fail',
      message: 'JD indicates unpaid role, and your profile excludes unpaid roles.',
    });
  } else if (job.compensation) {
    checks.push({
      field: 'compensation',
      status: 'info',
      message: `Compensation: ${job.compensation}`,
    });
  }

  // Location / work mode check
  if (profile.preferredLocations.length > 0 && job.location) {
    const jobLocLower = job.location.toLowerCase();
    const isRemote = job.workMode === 'REMOTE' || jobLocLower.includes('remote');
    const locMatch =
      isRemote && profile.preferredLocations.some((l) => l.toLowerCase() === 'remote')
        ? true
        : profile.preferredLocations.some((l) => jobLocLower.includes(l.toLowerCase()));
    if (locMatch) {
      checks.push({
        field: 'location',
        status: 'pass',
        message: `Location matches preference (${job.location}).`,
      });
    } else {
      hasWarn = true;
      checks.push({
        field: 'location',
        status: 'warn',
        message: `Location (${job.location}) isn't in your preferred list (${profile.preferredLocations.join(', ')}).`,
      });
    }
  }

  // Target roles check
  if (profile.targetRoles.length > 0) {
    const titleLower = job.roleTitle.toLowerCase();
    const roleMatch = profile.targetRoles.some((r) => titleLower.includes(r.toLowerCase()));
    if (roleMatch) {
      checks.push({
        field: 'role',
        status: 'pass',
        message: 'Role title aligns with your target roles.',
      });
    }
  }

  if (hasFail) return { verdict: 'NOT_ELIGIBLE', checks };
  if (hasWarn) return { verdict: 'PARTIAL_FIT', checks };
  return { verdict: 'GOOD_FIT', checks };
}

function escapeLatexText(text: string): string {
  return text.replace(/#/g, '\\#').replace(/&/g, '\\&').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function pickSuggestedSection(resume: ParsedLatexResume): string {
  const skillsSec = resume.sections.find((s) => s.kind === 'SKILLS');
  if (skillsSec) return skillsSec.heading;
  const expSec = resume.sections.find((s) => s.kind === 'EXPERIENCE');
  if (expSec) return expSec.heading;
  const projSec = resume.sections.find((s) => s.kind === 'PROJECTS');
  if (projSec) return projSec.heading;
  return 'Skills';
}

export function analyzeResumeAgainstJob(
  job: StructuredJobDetails,
  resume: ParsedLatexResume,
): ResumeFitAnalysis {
  const required = job.requiredSkills;
  const preferred = job.preferredSkills;
  const allTargets = [...required, ...preferred];

  const matchedOverall = findTargetSkillsInText(allTargets, resume.plainText);
  const sectionHits = new Map<string, string[]>();

  for (const section of resume.sections) {
    const hitsInSec = findTargetSkillsInText(allTargets, `${section.heading}\n${section.text}`);
    for (const kw of hitsInSec) {
      const list = sectionHits.get(kw) ?? [];
      if (!list.includes(section.heading)) list.push(section.heading);
      sectionHits.set(kw, list);
    }
  }

  const suggestedSection = pickSuggestedSection(resume);
  const matchedKeywords: MatchedKeyword[] = [];
  const missingKeywords: MissingKeyword[] = [];

  for (const kw of required) {
    if (matchedOverall.has(kw)) {
      matchedKeywords.push({
        keyword: kw,
        importance: 'required',
        sections: sectionHits.get(kw) ?? [],
      });
    } else {
      missingKeywords.push({
        keyword: kw,
        importance: 'required',
        suggestedSection,
        suggestion: `If you have hands-on experience with ${kw}, add it under "${suggestedSection}" (or a relevant project bullet).`,
      });
    }
  }

  for (const kw of preferred) {
    if (matchedOverall.has(kw)) {
      matchedKeywords.push({
        keyword: kw,
        importance: 'preferred',
        sections: sectionHits.get(kw) ?? [],
      });
    } else {
      missingKeywords.push({
        keyword: kw,
        importance: 'preferred',
        suggestedSection,
        suggestion: `Nice-to-have skill: mention ${kw} only if you genuinely know it.`,
      });
    }
  }

  const matchedRequiredCount = matchedKeywords.filter((k) => k.importance === 'required').length;
  const matchedPreferredCount = matchedKeywords.filter((k) => k.importance === 'preferred').length;
  const totalCount = required.length + preferred.length;

  // Weight required skills higher (80%) when both required and preferred exist
  let coveragePct = 100;
  if (totalCount > 0) {
    if (required.length > 0 && preferred.length > 0) {
      const reqRatio = matchedRequiredCount / required.length;
      const prefRatio = matchedPreferredCount / preferred.length;
      coveragePct = Math.round((reqRatio * 0.8 + prefRatio * 0.2) * 100);
    } else {
      coveragePct = Math.round(((matchedRequiredCount + matchedPreferredCount) / totalCount) * 100);
    }
  }

  const missingRequired = missingKeywords.filter((m) => m.importance === 'required');
  const snippetKeywords = (missingRequired.length > 0 ? missingRequired : missingKeywords).map(
    (m) => escapeLatexText(m.keyword),
  );
  const suggestedLatexSnippet =
    snippetKeywords.length > 0
      ? `% Add only skills you actually know under \\section{${suggestedSection}}\n\\textbf{Additional Skills}{: ${snippetKeywords.join(', ')}}`
      : null;

  return {
    coveragePct,
    matchedRequiredCount,
    totalRequiredCount: required.length,
    matchedPreferredCount,
    totalPreferredCount: preferred.length,
    matchedKeywords,
    missingKeywords,
    suggestedLatexSnippet,
    parseWarnings: resume.warnings,
  };
}

export function evaluateJobFit(
  job: StructuredJobDetails,
  profile: UserProfileFacts | null,
  resume: ParsedLatexResume | null,
): JobFitEvaluation {
  const { verdict, checks } = evaluateProfileFit(job, profile);
  const resumeAnalysis = resume ? analyzeResumeAgainstJob(job, resume) : null;
  return {
    fitVerdict: verdict,
    fitChecks: checks,
    resumeAnalysis,
  };
}
