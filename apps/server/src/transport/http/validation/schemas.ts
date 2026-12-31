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

export const bookmarksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export const createNotificationChannelSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('DISCORD'),
    label: z.string().min(1).max(80),
    webhookUrl: z.string().url(),
  }),
  z.object({
    kind: z.literal('TELEGRAM'),
    label: z.string().min(1).max(80),
    telegramToken: z.string().min(10).max(200),
    telegramChatId: z.string().min(1).max(64),
  }),
]);

export const updateNotificationChannelSchema = z.object({
  label: z.string().min(1).max(80).optional(),
  isActive: z.boolean().optional(),
});
