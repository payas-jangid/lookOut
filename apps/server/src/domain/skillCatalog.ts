import { AhoCorasick } from './ahoCorasick.js';

export interface SkillDefinition {
  readonly canonical: string;
  readonly aliases: readonly string[];
  /** Require capitalized occurrence (or explicit alias) to avoid false hits in prose (e.g. "Go", "R", "C"). */
  readonly strictCase?: boolean;
  /** Disallow matching purely as a common lowercase word unless in a skills/list context. */
  readonly listOnlyWhenLowercase?: boolean;
}

export const SKILL_CATALOG: readonly SkillDefinition[] = [
  // Languages
  { canonical: 'C', aliases: ['c language', 'c programming'], strictCase: true },
  { canonical: 'C++', aliases: ['cpp', 'c++17', 'c++20', 'c++14', 'c++11'] },
  { canonical: 'C#', aliases: ['csharp', 'c sharp'] },
  { canonical: 'Go', aliases: ['golang'], strictCase: true, listOnlyWhenLowercase: true },
  { canonical: 'Rust', aliases: [] },
  { canonical: 'Python', aliases: ['python3', 'py'] },
  { canonical: 'Java', aliases: ['java 17', 'java 21', 'core java'] },
  { canonical: 'JavaScript', aliases: ['js', 'ecmascript', 'es6'] },
  { canonical: 'TypeScript', aliases: ['ts'] },
  { canonical: 'Kotlin', aliases: [] },
  { canonical: 'Swift', aliases: [], strictCase: true },
  { canonical: 'Ruby', aliases: [] },
  { canonical: 'PHP', aliases: [] },
  { canonical: 'Scala', aliases: [] },
  { canonical: 'SQL', aliases: [] },
  { canonical: 'R', aliases: ['r language', 'r programming'], strictCase: true },
  { canonical: 'MATLAB', aliases: ['matlab'] },
  { canonical: 'Bash', aliases: ['shell scripting', 'shell'] },
  { canonical: 'HTML', aliases: ['html5'] },
  { canonical: 'CSS', aliases: ['css3', 'scss', 'sass'] },
  { canonical: 'Solidity', aliases: [] },
  { canonical: 'Dart', aliases: [], strictCase: true },

  // Frontend & Mobile
  { canonical: 'React', aliases: ['reactjs', 'react.js'] },
  { canonical: 'Next.js', aliases: ['nextjs'] },
  { canonical: 'Vue.js', aliases: ['vue', 'vuejs'] },
  { canonical: 'Angular', aliases: ['angularjs'] },
  { canonical: 'Svelte', aliases: ['sveltekit'] },
  { canonical: 'Redux', aliases: ['redux toolkit'] },
  { canonical: 'Tailwind CSS', aliases: ['tailwindcss', 'tailwind'] },
  { canonical: 'React Native', aliases: ['react-native'] },
  { canonical: 'Flutter', aliases: [] },
  { canonical: 'Android', aliases: ['android sdk', 'jetpack compose'] },
  { canonical: 'iOS', aliases: ['uikit', 'swiftui'] },
  { canonical: 'Vite', aliases: [] },
  { canonical: 'Webpack', aliases: [] },
  { canonical: 'Figma', aliases: [] },

  // Backend & Frameworks
  { canonical: 'Node.js', aliases: ['nodejs', 'node js'] },
  { canonical: 'Express.js', aliases: ['express', 'expressjs'] },
  { canonical: 'NestJS', aliases: ['nest.js'] },
  { canonical: 'Django', aliases: [] },
  { canonical: 'Flask', aliases: [] },
  { canonical: 'FastAPI', aliases: ['fast api'] },
  { canonical: 'Spring Boot', aliases: ['spring', 'springboot'] },
  { canonical: '.NET', aliases: ['dotnet', 'asp.net', 'asp.net core'] },
  { canonical: 'Ruby on Rails', aliases: ['rails'] },
  { canonical: 'GraphQL', aliases: ['graph ql'] },
  { canonical: 'gRPC', aliases: ['protobuf', 'protocol buffers'] },
  {
    canonical: 'REST API',
    aliases: ['rest api', 'restful', 'rest apis', 'restful apis', 'rest-api'],
  },
  { canonical: 'WebSockets', aliases: ['websocket', 'socket.io'] },
  { canonical: 'Microservices', aliases: ['microservice'] },
  { canonical: 'Prisma', aliases: ['prisma orm'] },
  { canonical: 'Hibernate', aliases: [] },
  { canonical: 'BullMQ', aliases: ['bull mq'] },
  { canonical: 'Celery', aliases: [] },

  // Databases & Storage
  { canonical: 'PostgreSQL', aliases: ['postgres', 'psql'] },
  { canonical: 'MySQL', aliases: ['mariadb'] },
  { canonical: 'SQLite', aliases: [] },
  { canonical: 'MongoDB', aliases: ['mongo'] },
  { canonical: 'Redis', aliases: [] },
  { canonical: 'Elasticsearch', aliases: ['elastic search', 'opensearch'] },
  { canonical: 'DynamoDB', aliases: ['dynamo db'] },
  { canonical: 'Cassandra', aliases: [] },
  { canonical: 'ClickHouse', aliases: [] },
  { canonical: 'Firebase', aliases: ['firestore'] },
  { canonical: 'Supabase', aliases: [] },
  { canonical: 'Snowflake', aliases: [] },
  { canonical: 'BigQuery', aliases: [] },
  { canonical: 'Kafka', aliases: ['apache kafka'] },
  { canonical: 'RabbitMQ', aliases: ['rabbit mq'] },
  { canonical: 'Spark', aliases: ['apache spark', 'pyspark'] },
  { canonical: 'Airflow', aliases: ['apache airflow'] },

  // Cloud, DevOps & Infra
  { canonical: 'AWS', aliases: ['amazon web services', 'ec2', 's3', 'lambda', 'eks', 'rds'] },
  { canonical: 'GCP', aliases: ['google cloud', 'google cloud platform'] },
  { canonical: 'Azure', aliases: ['microsoft azure'] },
  { canonical: 'Docker', aliases: ['containers', 'containerization'] },
  { canonical: 'Kubernetes', aliases: ['k8s'] },
  { canonical: 'Terraform', aliases: ['iac', 'infrastructure as code'] },
  { canonical: 'CI/CD', aliases: ['ci cd', 'cicd', 'continuous integration'] },
  { canonical: 'GitHub Actions', aliases: ['gh actions'] },
  { canonical: 'Jenkins', aliases: [] },
  { canonical: 'Linux', aliases: ['unix'] },
  { canonical: 'Nginx', aliases: [] },
  { canonical: 'Git', aliases: ['github', 'gitlab'] },
  { canonical: 'Prometheus', aliases: [] },
  { canonical: 'Grafana', aliases: [] },
  { canonical: 'OpenTelemetry', aliases: ['otel'] },
  { canonical: 'Datadog', aliases: [] },
  { canonical: 'Cloudflare', aliases: ['cloudflare workers'] },
  { canonical: 'Vercel', aliases: [] },

  // CS Fundamentals & Testing
  {
    canonical: 'Data Structures & Algorithms',
    aliases: ['data structures', 'algorithms', 'dsa', 'data structures and algorithms'],
  },
  {
    canonical: 'System Design',
    aliases: ['distributed systems', 'low level design', 'lld', 'hld'],
  },
  { canonical: 'Object-Oriented Programming', aliases: ['oop', 'oops', 'object oriented'] },
  { canonical: 'Operating Systems', aliases: ['operating system'] },
  { canonical: 'Computer Networks', aliases: ['networking', 'tcp/ip', 'http/2'] },
  { canonical: 'DBMS', aliases: ['database management', 'database design', 'acid'] },
  { canonical: 'Multithreading', aliases: ['concurrency', 'parallel computing'] },
  { canonical: 'Unit Testing', aliases: ['jest', 'vitest', 'pytest', 'junit', 'testing'] },
  { canonical: 'Playwright', aliases: ['cypress', 'selenium', 'e2e testing'] },
  { canonical: 'Agile', aliases: ['scrum'] },

  // Data, ML & AI
  { canonical: 'Machine Learning', aliases: ['ml', 'deep learning'] },
  { canonical: 'NLP', aliases: ['natural language processing'] },
  { canonical: 'Computer Vision', aliases: ['opencv'] },
  { canonical: 'PyTorch', aliases: ['torch'] },
  { canonical: 'TensorFlow', aliases: ['keras'] },
  { canonical: 'scikit-learn', aliases: ['sklearn', 'scikit learn'] },
  { canonical: 'Pandas', aliases: [] },
  { canonical: 'NumPy', aliases: ['numpy'] },
  { canonical: 'LLMs', aliases: ['llm', 'large language models', 'rag', 'genai', 'generative ai'] },
  { canonical: 'LangChain', aliases: [] },
  { canonical: 'Hugging Face', aliases: ['huggingface', 'transformers'] },
  { canonical: 'ETL', aliases: ['data pipelines', 'data pipeline'] },
];

const patternToSkill = new Map<string, SkillDefinition[]>();
const allPatterns: string[] = [];

function registerPattern(pattern: string, def: SkillDefinition): void {
  const key = pattern.trim().toLowerCase();
  if (!key) return;
  const list = patternToSkill.get(key);
  if (list) {
    if (!list.includes(def)) list.push(def);
  } else {
    patternToSkill.set(key, [def]);
    allPatterns.push(key);
  }
}

for (const def of SKILL_CATALOG) {
  registerPattern(def.canonical, def);
  for (const alias of def.aliases) {
    registerPattern(alias, def);
  }
}

const catalogAutomaton = new AhoCorasick(allPatterns);

/**
 * Tech-aware token character check.
 * Treats +, #, and / inside known tokens as part of the token so "C" never matches inside "C++" or "C#",
 * and handles dot-prefixed/dot-joined technologies like ".NET" and "Node.js".
 */
function isTechChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 || // _
    code === 43 || // +
    code === 35 // #
  );
}

function hasValidTechBoundaries(text: string, start: number, end: number): boolean {
  const prev = start > 0 ? text[start - 1] : undefined;
  const next = end < text.length ? text[end] : undefined;
  const patternFirst = text[start];
  const patternLast = text[end - 1];

  // Prevent "c" from matching inside "c++", "c#", "objective-c", or "abc"
  // Prevent "net" from matching inside ".net" (allow ".net" when pattern itself starts with '.')
  if (isTechChar(prev)) return false;
  if (prev === '.' && patternFirst !== '.') return false;

  if (isTechChar(next)) return false;
  // Disallow matching "node" inside "node.js" when a longer suffix follows unless pattern ended on '.'
  if (next === '.' && patternLast !== '.' && isTechChar(text[end + 1])) {
    // Allow sentence-end dot only (e.g. "React." followed by space), reject "React.something"
    return false;
  }

  // Handle hyphen-attached language tokens like "objective-c" vs "go-getter"
  if (prev === '-' && end - start === 1) return false;

  return true;
}

function isStrictMatchAccepted(
  rawText: string,
  start: number,
  end: number,
  pattern: string,
  def: SkillDefinition,
): boolean {
  const slice = rawText.slice(start, end);

  // Avoid matching "spring" when talking about "Spring 2027" cohort/semester!
  if (def.canonical === 'Spring Boot' && pattern === 'spring') {
    const after = rawText
      .slice(end)
      .match(/^\s+(20\d{2}|intern|internship|semester|cohort|term|cycle)/i);
    if (after) return false;
  }

  // Avoid matching lowercase short aliases like "ml", "ai", or "py" in prose
  if ((pattern === 'ml' || pattern === 'ai' || pattern === 'py') && slice === pattern) {
    return false;
  }

  // Multi-word aliases like "c language" or "golang" are already unambiguous
  if (pattern !== def.canonical.toLowerCase()) {
    return true;
  }

  if (def.strictCase) {
    // Single-letter or common-word languages (C, R, Go, Swift, Dart) must start uppercase
    const first = slice[0];
    if (!first || first !== first.toUpperCase() || first === first.toLowerCase()) {
      return false;
    }

    // Avoid sentence-initial "Go to our careers page" or "R&D" false hits
    if (def.canonical === 'R') {
      const nextTwo = rawText.slice(end, end + 2);
      if (nextTwo.startsWith('&')) return false;
    }
    if (def.canonical === 'Go') {
      const after = rawText.slice(end).match(/^\s+([a-z]+)/);
      const nextWord = after?.[1];
      if (
        nextWord &&
        /^(to|beyond|above|further|ahead|through|fast|big|all|with|for|on|out|into)$/.test(nextWord)
      ) {
        return false;
      }
    }
    if (def.canonical === 'C') {
      // Avoid standalone option labels like "C." or "(C)" in non-tech context, allow "C,", "C/", "C++", "C and"
      const prev = rawText[start - 1];
      const next = rawText[end];
      if (prev === '(' && next === ')') return false;
      if (next === '.') return false;
    }
  }

  if (pattern.length <= 2 && slice === slice.toLowerCase() && !/[+#]/.test(pattern)) {
    if (pattern === 'go' || pattern === 'c' || pattern === 'r') return false;
  }

  return true;
}

export function normalizeSkillName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const defs = patternToSkill.get(cleaned.toLowerCase());
  return defs?.[0]?.canonical ?? cleaned;
}

/**
 * Extracts canonicalized skills from arbitrary job-description or resume text
 * using a single linear-time Aho-Corasick scan with tech-token boundary guards.
 */
export function extractSkillsFromText(text: string): string[] {
  if (!text.trim()) return [];

  const matches = catalogAutomaton.search(text, { wholeWord: false });
  const found = new Set<string>();

  for (const match of matches) {
    if (!hasValidTechBoundaries(text, match.start, match.end)) continue;
    const defs = patternToSkill.get(match.pattern);
    if (!defs) continue;
    for (const def of defs) {
      if (isStrictMatchAccepted(text, match.start, match.end, match.pattern, def)) {
        found.add(def.canonical);
      }
    }
  }

  return Array.from(found);
}

/**
 * Checks which target keywords/skills (including catalog aliases if the keyword is known)
 * appear inside a piece of text, preserving tech-token boundaries.
 */
export function findTargetSkillsInText(targetSkills: readonly string[], text: string): Set<string> {
  const matched = new Set<string>();
  if (targetSkills.length === 0 || !text.trim()) return matched;

  const patternToTargets = new Map<string, string[]>();
  const customPatterns: string[] = [];

  for (const rawTarget of targetSkills) {
    const clean = rawTarget.trim();
    if (!clean) continue;
    const canonicalDefs = patternToSkill.get(clean.toLowerCase());
    const candidates = canonicalDefs?.length
      ? Array.from(
          new Set(
            canonicalDefs.flatMap((d) => [d.canonical, ...d.aliases]).map((s) => s.toLowerCase()),
          ),
        )
      : [clean.toLowerCase()];

    for (const pat of candidates) {
      const list = patternToTargets.get(pat);
      if (list) {
        if (!list.includes(clean)) list.push(clean);
      } else {
        patternToTargets.set(pat, [clean]);
        customPatterns.push(pat);
      }
    }
  }

  const automaton = new AhoCorasick(customPatterns);
  const hits = automaton.search(text, { wholeWord: false });

  for (const hit of hits) {
    if (!hasValidTechBoundaries(text, hit.start, hit.end)) continue;
    const targets = patternToTargets.get(hit.pattern);
    if (!targets) continue;
    const catalogDefs = patternToSkill.get(hit.pattern);

    for (const target of targets) {
      const matchingDef = catalogDefs?.find(
        (d) =>
          d.canonical.toLowerCase() === target.toLowerCase() ||
          d.aliases.some((a) => a.toLowerCase() === target.toLowerCase()),
      );
      if (matchingDef) {
        if (isStrictMatchAccepted(text, hit.start, hit.end, hit.pattern, matchingDef)) {
          matched.add(target);
        }
      } else {
        matched.add(target);
      }
    }
  }

  return matched;
}
