import { z } from 'zod';
import type { LlmJdExtractorPort } from '../../application/ports/index.js';
import type { StructuredJobDetails } from '../../domain/index.js';
import type { FetchLike } from '../feeds/rssAtomAdapter.js';

const llmResponseSchema = z.object({
  roleTitle: z.string().min(1).max(160).optional(),
  company: z.string().max(100).nullable().optional(),
  jobType: z.enum(['INTERNSHIP', 'FULL_TIME', 'PART_TIME', 'CONTRACT', 'UNKNOWN']).optional(),
  workMode: z.enum(['REMOTE', 'HYBRID', 'ONSITE', 'UNKNOWN']).optional(),
  location: z.string().max(120).nullable().optional(),
  eligibleBatches: z.array(z.number().int().min(2023).max(2035)).max(8).optional(),
  degreeHints: z.array(z.string().max(60)).max(10).optional(),
  minCgpa: z.number().min(0).max(10).nullable().optional(),
  cgpaScale: z.number().min(4).max(10).nullable().optional(),
  compensation: z.string().max(80).nullable().optional(),
  isUnpaid: z.boolean().optional(),
  duration: z.string().max(60).nullable().optional(),
  deadline: z.string().max(60).nullable().optional(),
  applyUrl: z.string().url().nullable().optional(),
  requiredSkills: z.array(z.string().max(60)).max(35).optional(),
  preferredSkills: z.array(z.string().max(60)).max(25).optional(),
  summaryBullets: z.array(z.string().max(240)).max(6).optional(),
});

const EXTRACTION_SYSTEM_PROMPT = `Extract structured job/internship facts from the provided text.
Return STRICT JSON ONLY matching this shape (omit unknown fields or use null):
{
  "roleTitle": string,
  "company": string | null,
  "jobType": "INTERNSHIP" | "FULL_TIME" | "PART_TIME" | "CONTRACT" | "UNKNOWN",
  "workMode": "REMOTE" | "HYBRID" | "ONSITE" | "UNKNOWN",
  "location": string | null,
  "eligibleBatches": number[],
  "degreeHints": string[],
  "minCgpa": number | null,
  "cgpaScale": 4 | 10 | null,
  "compensation": string | null,
  "isUnpaid": boolean,
  "duration": string | null,
  "deadline": string | null,
  "applyUrl": string | null,
  "requiredSkills": string[],
  "preferredSkills": string[],
  "summaryBullets": string[]
}
Keep summaryBullets concise (3-5 bullets, factual, no fluff). Do not invent facts not present in the input.`;

export interface OptionalLlmExtractorConfig {
  readonly provider: 'none' | 'openai_compatible' | 'gemini';
  readonly apiKey?: string;
  readonly model?: string;
  readonly baseUrl?: string;
}

function parseJsonObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  return JSON.parse(cleaned);
}

/**
 * Optional LLM extractor adapter using native fetch() with zero extra SDK dependencies.
 * Defaults to disabled ("none") so lookOut remains zero-LLM and $0 offline out of the box.
 */
export class OptionalLlmJdExtractor implements LlmJdExtractorPort {
  readonly providerName: string;

  constructor(
    private readonly config: OptionalLlmExtractorConfig,
    private readonly fetchFn: FetchLike = fetch,
    private readonly timeoutMs = 12_000,
  ) {
    this.providerName = config.provider;
  }

  isConfigured(): boolean {
    return this.config.provider !== 'none' && Boolean(this.config.apiKey?.trim());
  }

  async extract(input: {
    readonly title: string | null;
    readonly url: string | null;
    readonly text: string;
  }): Promise<Partial<StructuredJobDetails> | null> {
    if (!this.isConfigured()) return null;

    const userPrompt = [
      input.title ? `Title hint: ${input.title}` : null,
      input.url ? `Source URL: ${input.url}` : null,
      'Job posting text:',
      input.text,
    ]
      .filter(Boolean)
      .join('\n');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let content = '';
      if (this.config.provider === 'openai_compatible') {
        const base = (this.config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
        const model = this.config.model ?? 'gpt-4o-mini';
        const res = await this.fetchFn(`${base}/chat/completions`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: EXTRACTION_SYSTEM_PROMPT },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        content = json.choices?.[0]?.message?.content ?? '';
      } else if (this.config.provider === 'gemini') {
        const base = (
          this.config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'
        ).replace(/\/+$/, '');
        const model = this.config.model ?? 'gemini-2.5-flash';
        const res = await this.fetchFn(
          `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.apiKey!)}`,
          {
            method: 'POST',
            signal: controller.signal,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: EXTRACTION_SYSTEM_PROMPT }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig: {
                temperature: 0,
                responseMimeType: 'application/json',
              },
            }),
          },
        );
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        content = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      }

      if (!content.trim()) return null;
      const parsed = llmResponseSchema.safeParse(parseJsonObject(content));
      if (!parsed.success) return null;

      return {
        ...parsed.data,
        ...(parsed.data.company === null ? { company: null } : {}),
        ...(parsed.data.location === null ? { location: null } : {}),
        ...(parsed.data.compensation === null ? { compensation: null } : {}),
        ...(parsed.data.duration === null ? { duration: null } : {}),
        ...(parsed.data.deadline === null ? { deadline: null } : {}),
        ...(parsed.data.applyUrl === null ? { applyUrl: null } : {}),
        ...(parsed.data.minCgpa === null ? { minCgpa: null } : {}),
        ...(parsed.data.cgpaScale === null ? { cgpaScale: null } : {}),
      } as Partial<StructuredJobDetails>;
    } finally {
      clearTimeout(timer);
    }
  }
}
