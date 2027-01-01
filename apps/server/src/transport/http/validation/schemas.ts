import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email(),
  username: z
    .string()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username may contain letters, numbers, _ and -'),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const sourceKindSchema = z.enum(['RSS', 'REDDIT_RSS', 'GITHUB_ATOM', 'HACKER_NEWS', 'MOCK']);

export const createSourceSchema = z.object({
  name: z.string().min(1).max(100),
  kind: sourceKindSchema,
  url: z.string().url(),
  pollIntervalSec: z.number().int().min(30).max(86400).optional(),
});

export const updateSourceSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
  pollIntervalSec: z.number().int().min(30).max(86400).optional(),
});

export const createWatchlistSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).nullable().optional(),
  sourceIds: z.array(z.string().min(1)).max(50).optional(),
});

export const updateWatchlistSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(300).nullable().optional(),
});

export const setWatchlistSourcesSchema = z.object({
  sourceIds: z.array(z.string().min(1)).max(50),
});

export const matchModeSchema = z.enum(['ANY', 'ALL']);

export const createRuleSchema = z.object({
  name: z.string().min(1).max(100),
  includeTerms: z.array(z.string().min(1).max(80)).min(1).max(50),
  excludeTerms: z.array(z.string().min(1).max(80)).max(50).optional(),
  matchMode: matchModeSchema.optional(),
  wholeWord: z.boolean().optional(),
});

export const updateRuleSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  includeTerms: z.array(z.string().min(1).max(80)).min(1).max(50).optional(),
  excludeTerms: z.array(z.string().min(1).max(80)).max(50).optional(),
  matchMode: matchModeSchema.optional(),
  wholeWord: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const previewRulesSchema = z.object({
  texts: z.array(z.string().min(1).max(1000)).min(1).max(20),
});

export const ingestBatchSchema = z.object({
  sourceId: z.string().min(1),
  items: z
    .array(
      z.object({
        externalId: z.string().max(200).nullable().optional(),
        rawUrl: z.string().url(),
        title: z.string().min(1).max(400),
        summary: z.string().max(4000).nullable().optional(),
        author: z.string().max(120).nullable().optional(),
        engagementScore: z.number().int().min(0).max(1_000_000).optional(),
        publishedAt: z.coerce.date().optional(),
      }),
    )
    .min(1)
    .max(100),
});

export const feedQuerySchema = z.object({
  watchlistId: z.string().min(1).optional(),
  q: z.string().max(120).optional(),
  sort: z.enum(['rank', 'recent']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const alertsQuerySchema = z.object({
  watchlistId: z.string().min(1).optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const upsertProfileSchema = z.object({
  gradYear: z.number().int().min(2020).max(2035).nullable().optional(),
  degree: z.string().max(80).nullable().optional(),
  branch: z.string().max(80).nullable().optional(),
  cgpa: z.number().min(0).max(10).nullable().optional(),
  cgpaScale: z.number().min(4).max(10).nullable().optional(),
  preferredLocations: z.array(z.string().min(1).max(60)).max(20).optional(),
  targetRoles: z.array(z.string().min(1).max(60)).max(20).optional(),
  openToUnpaid: z.boolean().optional(),
});

export const createResumeSchema = z.object({
  name: z.string().min(1).max(80),
  contentTex: z.string().min(1).max(150_000),
  isDefault: z.boolean().optional(),
});

export const updateResumeSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  contentTex: z.string().min(1).max(150_000).optional(),
  isDefault: z.boolean().optional(),
});

export const previewResumeSchema = z.object({
  contentTex: z.string().min(1).max(150_000),
});

export const jobStatusSchema = z.enum(['SAVED', 'APPLIED', 'SKIPPED']);

export const analyzeJobSchema = z.object({
  clusterId: z.string().min(1).nullable().optional(),
  url: z.string().url().nullable().optional(),
  rawText: z.string().max(50_000).nullable().optional(),
  title: z.string().max(200).nullable().optional(),
  company: z.string().max(120).nullable().optional(),
  useLlm: z.boolean().optional(),
  resumeId: z.string().min(1).nullable().optional(),
});

export const listJobsQuerySchema = z.object({
  status: jobStatusSchema.optional(),
});

export const updateJobSchema = z.object({
  status: jobStatusSchema.optional(),
  notes: z.string().max(2000).nullable().optional(),
  applyUrl: z.string().url().nullable().optional(),
  roleTitle: z.string().min(1).max(160).optional(),
  company: z.string().max(120).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  eligibleBatches: z.array(z.number().int().min(2020).max(2035)).max(10).optional(),
  requiredSkills: z.array(z.string().min(1).max(60)).max(50).optional(),
  preferredSkills: z.array(z.string().min(1).max(60)).max(50).optional(),
});
