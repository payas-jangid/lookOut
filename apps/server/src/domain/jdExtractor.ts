import { extractSkillsFromText, normalizeSkillName } from './skillCatalog.js';

export type JobType = 'INTERNSHIP' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'UNKNOWN';
export type WorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE' | 'UNKNOWN';

export interface StructuredJobDetails {
  readonly roleTitle: string;
  readonly company: string | null;
  readonly jobType: JobType;
  readonly workMode: WorkMode;
  readonly location: string | null;
  readonly eligibleBatches: readonly number[];
  readonly degreeHints: readonly string[];
  readonly minCgpa: number | null;
  readonly cgpaScale: number | null;
  readonly compensation: string | null;
  readonly isUnpaid: boolean;
  readonly duration: string | null;
  readonly deadline: string | null;
  readonly applyUrl: string | null;
  readonly requiredSkills: readonly string[];
  readonly preferredSkills: readonly string[];
  readonly summaryBullets: readonly string[];
}

export interface ExtractJobInput {
  readonly title?: string | null;
  readonly company?: string | null;
  readonly url?: string | null;
  readonly applyUrl?: string | null;
  readonly location?: string | null;
  readonly text: string;
}

const ATS_HOST_REGEX =
  /(?:greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|jobvite\.com|icims\.com|workable\.com|recruitee\.com|breezy\.hr|bamboohr\.com|applytojob\.com|careers\.|jobs\.)/i;

const KNOWN_LOCATIONS = [
  'Bengaluru',
  'Bangalore',
  'Hyderabad',
  'Pune',
  'Mumbai',
  'Chennai',
  'Gurugram',
  'Gurgaon',
  'Noida',
  'Delhi NCR',
  'New Delhi',
  'India',
  'San Francisco',
  'New York',
  'Seattle',
  'Austin',
  'Boston',
  'London',
  'Dublin',
  'Berlin',
  'Singapore',
  'Toronto',
  'Amsterdam',
  'United States',
  'Europe',
];

const DEGREE_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bb\.?\s*tech\b/i, 'B.Tech'],
  [/\bb\.?\s*e\.?(?![a-z])/i, 'B.E.'],
  [/\bb\.?\s*s\.?(?![a-z])|\bbachelor(?:'s|s)?\b/i, 'B.S./Bachelor'],
  [/\bb\.?\s*sc\b/i, 'B.Sc'],
  [/\bbca\b/i, 'BCA'],
  [/\bm\.?\s*tech\b/i, 'M.Tech'],
  [/\bm\.?\s*s\.?(?![a-z])|\bmaster(?:'s|s)?\b/i, 'M.S./Master'],
  [/\bmca\b/i, 'MCA'],
  [/\bph\.?\s*d\b/i, 'PhD'],
  [/\bcomputer science\b|\bcse\b|\bcs\/it\b/i, 'CS'],
  [/\binformation technology\b|\bit\b(?=\s*[,/&)]|\s+branch|\s+student|\s+grad)/i, 'IT'],
  [/\belectronics\b|\bece\b|\beee\b/i, 'ECE/EEE'],
  [/\bsoftware engineering\b/i, 'Software Engineering'],
  [/\bdata science\b/i, 'Data Science'],
];

function extractEligibleBatches(text: string): number[] {
  const batches = new Set<number>();

  // Explicit graduation/batch/cohort phrases containing one or more 4-digit years
  const contextualPatterns = [
    /(?:batch(?:es)?|class\s+of|graduat(?:e|es|ing|ion)|pass(?:ing)?\s*out|cohort|eligible(?:\s+for)?)\s*(?:of|:|-|in|years?|batches?)?\s*((?:202\d|203\d)(?:\s*(?:,|\/|&|and|or|-|–|to)\s*(?:202\d|203\d))*)/gi,
    /((?:202\d|203\d)(?:\s*(?:,|\/|&|and|or|-|–|to)\s*(?:202\d|203\d))*)\s*(?:batch(?:es)?|graduat(?:e|es|ing)|pass(?:ing)?\s*out|grads?)/gi,
    /pursuing[^.\n]{0,80}?((?:202\d|203\d)(?:\s*(?:,|\/|&|and|or|-|–|to)\s*(?:202\d|203\d))*)/gi,
  ];

  for (const regex of contextualPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const span = match[1];
      if (!span) continue;
      const years = span.match(/20(?:2\d|3\d)/g);
      if (!years) continue;
      for (const y of years) {
        const num = Number(y);
        if (num >= 2023 && num <= 2035) batches.add(num);
      }
      // Handle explicit ranges like "2026-2028"
      const range = span.match(/(20(?:2\d|3\d))\s*(?:-|–|to)\s*(20(?:2\d|3\d))/i);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (end >= start && end - start <= 4) {
          for (let y = start; y <= end; y++) batches.add(y);
        }
      }
    }
  }

  return Array.from(batches).sort((a, b) => a - b);
}

function extractJobType(title: string, text: string): JobType {
  const combined = `${title}\n${text.slice(0, 1200)}`;
  if (/\b(?:intern|internship|co-op|coop|industrial trainee)\b/i.test(combined)) {
    return 'INTERNSHIP';
  }
  if (/\b(?:contract|freelance|fixed[- ]term)\b/i.test(combined)) {
    return 'CONTRACT';
  }
  if (/\bpart[- ]time\b/i.test(combined)) {
    return 'PART_TIME';
  }
  if (
    /\b(?:full[- ]time|fte|new grad|sde[\s-]?[1i]|software engineer|developer)\b/i.test(combined)
  ) {
    return 'FULL_TIME';
  }
  return 'UNKNOWN';
}

function extractWorkMode(location: string | null, text: string): WorkMode {
  const combined = `${location ?? ''}\n${text.slice(0, 1500)}`;
  if (/\bhybrid\b/i.test(combined)) return 'HYBRID';
  if (/\b(?:remote|work from home|wfh)\b/i.test(combined)) return 'REMOTE';
  if (/\b(?:on[- ]?site|in[- ]?office|in[- ]?person)\b/i.test(combined)) return 'ONSITE';
  return 'UNKNOWN';
}

function extractLocation(hint: string | null | undefined, text: string): string | null {
  if (hint?.trim()) {
    return hint.trim().slice(0, 120);
  }
  const headerMatch = text.match(/(?:^|\n)\s*location\s*[:-]\s*([^\n|]{2,80})/i);
  if (headerMatch?.[1]) {
    return headerMatch[1].trim();
  }

  const hits: string[] = [];
  for (const city of KNOWN_LOCATIONS) {
    const regex = new RegExp(`\\b${city.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (regex.test(text)) {
      const normalized = city === 'Bangalore' ? 'Bengaluru' : city;
      if (!hits.includes(normalized)) hits.push(normalized);
      if (hits.length >= 3) break;
    }
  }
  if (hits.length > 0) return hits.join(', ');
  if (/\bremote\b/i.test(text)) return 'Remote';
  return null;
}

function extractCompensation(text: string): { compensation: string | null; isUnpaid: boolean } {
  const isUnpaid = /\b(?:unpaid|no stipend|without stipend|no pay|volunteer)\b/i.test(text);
  const labeled = text.match(/(?:stipend|salary|compensation|pay|ctc)\s*[:-]\s*([^\n.]{2,60})/i);
  if (labeled?.[1]) {
    return { compensation: labeled[1].trim(), isUnpaid };
  }

  const currency = text.match(
    /(?:₹|rs\.?|inr)\s*[\d,]+(?:\s*(?:k|lpa|lakhs?|\/\s*(?:mo(?:nth)?|yr|year)))?(?:\s*[-–to]+\s*(?:₹|rs\.?|inr)?\s*[\d,]+(?:\s*(?:k|lpa|lakhs?|\/\s*(?:mo(?:nth)?|yr|year)))?)?|\$\s*[\d,]+(?:\s*(?:k|\/\s*(?:hr|hour|mo(?:nth)?|yr|year)))?(?:\s*[-–to]+\s*\$?\s*[\d,]+(?:\s*(?:k|\/\s*(?:hr|hour|mo(?:nth)?|yr|year)))?)?/i,
  );
  if (currency?.[0]) {
    return { compensation: currency[0].trim(), isUnpaid: false };
  }

  return { compensation: isUnpaid ? 'Unpaid' : null, isUnpaid };
}

function extractDuration(text: string): string | null {
  const labeled = text.match(/duration\s*[:-]\s*([^\n.]{2,40})/i);
  if (labeled?.[1]) return labeled[1].trim();

  const match = text.match(/\b(\d{1,2}\s*(?:[-–to]+\s*\d{1,2}\s*)?(?:months?|weeks?))\b/i);
  if (match?.[1]) return match[1].trim();

  const season = text.match(/\b((?:summer|winter|spring|fall)\s+20(?:2\d|3\d))\b/i);
  return season?.[1] ?? null;
}

function extractDeadline(text: string): string | null {
  const match = text.match(
    /(?:deadline|apply\s+by|last\s+date(?:\s+to\s+apply)?|closes?\s+on|closing\s+date)\s*[:-]?\s*([^\n.]{3,40})/i,
  );
  return match?.[1]?.trim() ?? null;
}

function extractCgpa(text: string): { minCgpa: number | null; cgpaScale: number | null } {
  const scaleMatch = text.match(
    /(?:cgpa|gpa)[^0-9\n]{0,20}(\d(?:\.\d{1,2})?)\s*(?:\/|out\s+of)\s*(10|4(?:\.0)?)/i,
  );
  if (scaleMatch) {
    const val = Number(scaleMatch[1]);
    const scale = Number(scaleMatch[2]);
    if (Number.isFinite(val) && val > 0 && val <= scale) {
      return { minCgpa: val, cgpaScale: scale };
    }
  }

  const plainMatch = text.match(
    /(?:min(?:imum)?\s+)?(?:cgpa|gpa)\s*(?:of|:|>=|>|above)?\s*(\d(?:\.\d{1,2})?)/i,
  );
  if (plainMatch) {
    const val = Number(plainMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10) {
      return { minCgpa: val, cgpaScale: val > 4.2 ? 10 : 4 };
    }
  }
  return { minCgpa: null, cgpaScale: null };
}

function extractDegrees(text: string): string[] {
  const found: string[] = [];
  for (const [regex, label] of DEGREE_PATTERNS) {
    if (regex.test(text) && !found.includes(label)) {
      found.push(label);
    }
  }
  return found;
}

function extractCompanyFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathParts = parsed.pathname.split('/').filter(Boolean);

    if (host.includes('greenhouse.io') && pathParts[0]) {
      return toTitleWord(pathParts[0]);
    }
    if (host.includes('lever.co') && pathParts[0]) {
      return toTitleWord(pathParts[0]);
    }
    if (host.includes('ashbyhq.com') && pathParts[0]) {
      return toTitleWord(pathParts[0]);
    }
    if (host.includes('myworkdayjobs.com')) {
      const sub = host.split('.')[0];
      if (sub) return toTitleWord(sub);
    }
    if (
      !host.includes('github.com') &&
      !host.includes('reddit.com') &&
      !host.includes('ycombinator.com') &&
      !host.includes('lobste.rs') &&
      !host.includes('linkedin.com')
    ) {
      const stripped = host.replace(/^(?:careers|jobs)\./, '').split('.')[0];
      if (stripped && stripped.length >= 2) return toTitleWord(stripped);
    }
  } catch {
    return null;
  }
  return null;
}

function toTitleWord(raw: string): string {
  return raw
    .replace(/[-_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function extractCompanyFromTitle(title: string): string | null {
  const openMatch = title.match(
    /^([A-Z][A-Za-z0-9&.'-]{1,28})\s+(?:opens|is hiring|hiring|announces|releases|off[- ]campus)/i,
  );
  if (openMatch?.[1]) return openMatch[1].trim();

  const atMatch = title.match(/\bat\s+([A-Z][A-Za-z0-9&.'-]{1,28})\b/);
  if (atMatch?.[1]) return atMatch[1].trim();

  const dashMatch = title.match(
    /^([A-Z][A-Za-z0-9&.' -]{1,28})\s*[|—–-]\s*(?:software|swe|sde|backend|frontend|intern|engineer)/i,
  );
  if (dashMatch?.[1]) return dashMatch[1].trim();

  return null;
}

function extractApplyUrl(input: ExtractJobInput): string | null {
  if (input.applyUrl?.trim()) return input.applyUrl.trim();

  const urlsInText = Array.from(input.text.matchAll(/https?:\/\/[^\s)>"',]+/gi)).map((m) =>
    m[0].replace(/[.;:!?]+$/, ''),
  );
  const labeled = input.text.match(
    /(?:apply(?:\s+link|\s+here|\s+now)?|application\s+link)\s*[:-]?\s*(https?:\/\/[^\s)>"',]+)/i,
  );
  if (labeled?.[1]) return labeled[1].replace(/[.;:!?]+$/, '');

  const atsInText = urlsInText.find((u) => ATS_HOST_REGEX.test(u));
  if (atsInText) return atsInText;

  if (input.url?.trim()) {
    const cleanUrl = input.url.trim();
    const isAggregatorCommit = /github\.com\/[^/]+\/[^/]+\/commit\//i.test(cleanUrl);
    if (!isAggregatorCommit) return cleanUrl;
  }

  return urlsInText[0] ?? null;
}

function splitRequiredVsPreferred(text: string): { requiredText: string; preferredText: string } {
  const normalized = text.replace(
    /([.;!])\s+(?=(?:preferred|nice[\s-]?to[\s-]?have|bonus|good[\s-]?to[\s-]?have|plus|desirable|optional|required|requirements|must[\s-]?have|qualifications|minimum qualifications|basic qualifications|what you(?:'ll)? bring|skills required|eligibility|tech stack)\s*:)/gi,
    '$1\n',
  );
  const lines = normalized.split(/\r?\n/);
  const requiredLines: string[] = [];
  const preferredLines: string[] = [];

  let mode: 'neutral' | 'required' | 'preferred' = 'neutral';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const prefMatch = line.match(
      /^(?:preferred|nice[\s-]?to[\s-]?have|bonus|good[\s-]?to[\s-]?have|plus|desirable|optional)\b([^:\n]*)(?::\s*(.*))?$/i,
    );
    if (prefMatch) {
      const hasColon = line.includes(':');
      const tailAfterColon = prefMatch[2]?.trim() ?? '';
      const isPureHeading =
        line.length < 70 && !hasColon && !/[,.]/.test(line) && line.split(/\s+/).length <= 4;
      if (hasColon && (prefMatch[1]?.trim().length ?? 0) < 40) {
        mode = 'preferred';
        if (tailAfterColon) preferredLines.push(tailAfterColon);
        continue;
      }
      if (isPureHeading) {
        mode = 'preferred';
        continue;
      }
    }
    const reqMatch = line.match(
      /^(?:required|requirements|must[\s-]?have|qualifications|minimum qualifications|basic qualifications|what you(?:'ll)? bring|skills required|eligibility|tech stack)\b([^:\n]*)(?::\s*(.*))?$/i,
    );
    if (reqMatch) {
      const hasColon = line.includes(':');
      const tailAfterColon = reqMatch[2]?.trim() ?? '';
      const isPureHeading =
        line.length < 70 && !hasColon && !/[,.]/.test(line) && line.split(/\s+/).length <= 4;
      if (hasColon && (reqMatch[1]?.trim().length ?? 0) < 40) {
        mode = 'required';
        if (tailAfterColon) requiredLines.push(tailAfterColon);
        continue;
      }
      if (isPureHeading) {
        mode = 'required';
        continue;
      }
    }
    if (
      line.length < 70 &&
      /^(?:about\s+us|about\s+the\s+company|benefits|perks|equal opportunity|why join)\s*:?\s*$/i.test(
        line,
      )
    ) {
      mode = 'neutral';
      continue;
    }

    if (mode === 'preferred') preferredLines.push(line);
    else requiredLines.push(line);
  }

  return {
    requiredText: requiredLines.join('\n'),
    preferredText: preferredLines.join('\n'),
  };
}

function buildSummaryBullets(
  details: Omit<StructuredJobDetails, 'summaryBullets'>,
  text: string,
): string[] {
  const bullets: string[] = [];

  const introParts: string[] = [details.roleTitle];
  if (details.company) introParts.push(`at ${details.company}`);
  if (details.location) introParts.push(`(${details.location})`);
  bullets.push(introParts.join(' '));

  if (details.eligibleBatches.length > 0 || details.degreeHints.length > 0) {
    const elig: string[] = [];
    if (details.eligibleBatches.length > 0)
      elig.push(`Batch: ${details.eligibleBatches.join(', ')}`);
    if (details.degreeHints.length > 0)
      elig.push(`Degree: ${details.degreeHints.slice(0, 4).join(', ')}`);
    if (details.minCgpa !== null && details.cgpaScale !== null) {
      elig.push(`Min CGPA: ${details.minCgpa}/${details.cgpaScale}`);
    }
    bullets.push(elig.join(' · '));
  }

  if (details.requiredSkills.length > 0) {
    bullets.push(`Core skills: ${details.requiredSkills.slice(0, 8).join(', ')}`);
  }
  if (details.preferredSkills.length > 0) {
    bullets.push(`Nice to have: ${details.preferredSkills.slice(0, 6).join(', ')}`);
  }
  if (details.compensation || details.duration || details.deadline) {
    const logistics: string[] = [];
    if (details.compensation) logistics.push(`Pay: ${details.compensation}`);
    if (details.duration) logistics.push(`Duration: ${details.duration}`);
    if (details.deadline) logistics.push(`Deadline: ${details.deadline}`);
    bullets.push(logistics.join(' · '));
  }

  // Pull up to 2 short informative lines from the JD if bullets are still sparse
  if (bullets.length < 4) {
    const candidateLines = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
      .filter(
        (l) =>
          l.length >= 30 &&
          l.length <= 160 &&
          !/^(?:equal opportunity|we are an equal|privacy policy|copyright|http)/i.test(l),
      );
    for (const line of candidateLines) {
      if (bullets.length >= 5) break;
      if (!bullets.some((b) => b.toLowerCase().includes(line.slice(0, 20).toLowerCase()))) {
        bullets.push(line);
      }
    }
  }

  return bullets.slice(0, 6);
}

/**
 * Deterministically extracts structured internship/job details from raw JD text (zero-LLM).
 */
export function extractJobDetailsHeuristic(input: ExtractJobInput): StructuredJobDetails {
  const cleanText = input.text.trim();
  const firstNonEmptyLine =
    cleanText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 3 && l.length <= 140) ?? 'Untitled Opening';

  const roleTitle = (input.title?.trim() || firstNonEmptyLine).slice(0, 160);
  const company =
    input.company?.trim() ||
    extractCompanyFromTitle(roleTitle) ||
    extractCompanyFromUrl(input.applyUrl ?? input.url) ||
    null;

  const jobType = extractJobType(roleTitle, cleanText);
  const location = extractLocation(input.location, cleanText);
  const workMode = extractWorkMode(location, cleanText);
  const eligibleBatches = extractEligibleBatches(`${roleTitle}\n${cleanText}`);
  const degreeHints = extractDegrees(cleanText);
  const { minCgpa, cgpaScale } = extractCgpa(cleanText);
  const { compensation, isUnpaid } = extractCompensation(cleanText);
  const duration = extractDuration(cleanText);
  const deadline = extractDeadline(cleanText);
  const applyUrl = extractApplyUrl(input);

  const { requiredText, preferredText } = splitRequiredVsPreferred(cleanText);
  const rawRequired = extractSkillsFromText(`${roleTitle}\n${requiredText}`);
  const rawPreferred = extractSkillsFromText(preferredText);
  const reqSet = new Set(rawRequired.map((s) => s.toLowerCase()));
  const preferredSkills = rawPreferred.filter((s) => !reqSet.has(s.toLowerCase()));

  const base: Omit<StructuredJobDetails, 'summaryBullets'> = {
    roleTitle,
    company,
    jobType,
    workMode,
    location,
    eligibleBatches,
    degreeHints,
    minCgpa,
    cgpaScale,
    compensation,
    isUnpaid,
    duration,
    deadline,
    applyUrl,
    requiredSkills: rawRequired,
    preferredSkills,
  };

  return {
    ...base,
    summaryBullets: buildSummaryBullets(base, cleanText),
  };
}

function mergeSkillArrays(
  primary: readonly string[] | undefined,
  secondary: readonly string[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...(primary ?? []), ...secondary]) {
    const clean = normalizeSkillName(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.slice(0, 40);
}

/**
 * Merges optional LLM-extracted fields on top of deterministic heuristic fields
 * without dropping valid extracted details or allowing invalid values.
 */
export function mergeJobDetails(
  heuristic: StructuredJobDetails,
  llm: Partial<StructuredJobDetails> | null | undefined,
): StructuredJobDetails {
  if (!llm) return heuristic;

  const requiredSkills = mergeSkillArrays(llm.requiredSkills, heuristic.requiredSkills);
  const reqLower = new Set(requiredSkills.map((s) => s.toLowerCase()));
  const preferredSkills = mergeSkillArrays(llm.preferredSkills, heuristic.preferredSkills).filter(
    (s) => !reqLower.has(s.toLowerCase()),
  );

  const eligibleBatches = Array.from(
    new Set([
      ...(llm.eligibleBatches ?? []).filter((y) => Number.isInteger(y) && y >= 2023 && y <= 2035),
      ...heuristic.eligibleBatches,
    ]),
  ).sort((a, b) => a - b);

  const summaryBullets =
    llm.summaryBullets && llm.summaryBullets.length > 0
      ? llm.summaryBullets
          .map((b) => b.trim())
          .filter(Boolean)
          .slice(0, 6)
      : heuristic.summaryBullets;

  return {
    roleTitle: llm.roleTitle?.trim() || heuristic.roleTitle,
    company: llm.company?.trim() || heuristic.company,
    jobType: llm.jobType && llm.jobType !== 'UNKNOWN' ? llm.jobType : heuristic.jobType,
    workMode: llm.workMode && llm.workMode !== 'UNKNOWN' ? llm.workMode : heuristic.workMode,
    location: llm.location?.trim() || heuristic.location,
    eligibleBatches,
    degreeHints:
      llm.degreeHints && llm.degreeHints.length > 0 ? llm.degreeHints : heuristic.degreeHints,
    minCgpa: llm.minCgpa ?? heuristic.minCgpa,
    cgpaScale: llm.cgpaScale ?? heuristic.cgpaScale,
    compensation: llm.compensation?.trim() || heuristic.compensation,
    isUnpaid: llm.isUnpaid ?? heuristic.isUnpaid,
    duration: llm.duration?.trim() || heuristic.duration,
    deadline: llm.deadline?.trim() || heuristic.deadline,
    applyUrl: llm.applyUrl?.trim() || heuristic.applyUrl,
    requiredSkills,
    preferredSkills,
    summaryBullets,
  };
}
