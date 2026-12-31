import { Prisma, PrismaClient } from '@prisma/client';
import type {
  AlertHitRecord,
  AlertRuleRecord,
  ArticleRecord,
  BookmarkRecord,
  ClusterDetail,
  ClusterRecord,
  NotificationChannelRecord,
  SourceRecord,
  UserRecord,
  WatchlistRecord,
} from '../../../application/models.js';
import type {
  AlertHitQueryOptions,
  AlertHitRepositoryPort,
  AlertRuleRepositoryPort,
  BookmarkRepositoryPort,
  ClusterRepositoryPort,
  CreateAlertHitInput,
  CreateAlertRuleInput,
  CreateNotificationChannelInput,
  CreateSourceInput,
  CreateUserInput,
  CreateWatchlistInput,
  FeedQueryOptions,
  IngestedArticleInput,
  NotificationChannelRepositoryPort,
  SourceRepositoryPort,
  UpdateAlertRuleInput,
  UpdateNotificationChannelInput,
  UpdateSourceInput,
  UpdateWatchlistInput,
  UserRepositoryPort,
  WatchlistRepositoryPort,
} from '../../../application/ports/index.js';

export function createPrismaClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
  });
}

function toArticleRecord(row: {
  id: string;
  sourceId: string;
  clusterId: string;
  externalId: string | null;
  rawUrl: string;
  canonicalUrl: string;
  urlHash: string;
  title: string;
  summary: string | null;
  author: string | null;
  engagementScore: number;
  simhashHex: string;
  minhashSignature: number[];
  publishedAt: Date;
  ingestedAt: Date;
  source?: { name: string };
}): ArticleRecord {
  return {
    id: row.id,
    sourceId: row.sourceId,
    sourceName: row.source?.name,
    clusterId: row.clusterId,
    externalId: row.externalId,
    rawUrl: row.rawUrl,
    canonicalUrl: row.canonicalUrl,
    urlHash: row.urlHash,
    title: row.title,
    summary: row.summary,
    author: row.author,
    engagementScore: row.engagementScore,
    simhashHex: row.simhashHex,
    minhashSignature: row.minhashSignature,
    publishedAt: row.publishedAt,
    ingestedAt: row.ingestedAt,
  };
}

export class PrismaUserRepository implements UserRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateUserInput): Promise<UserRecord> {
    return this.prisma.user.create({ data: input });
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findByUsername(username: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { username } });
  }
}

export class PrismaSourceRepository implements SourceRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateSourceInput): Promise<SourceRecord> {
    return this.prisma.source.create({ data: input });
  }

  async listByUser(userId: string): Promise<SourceRecord[]> {
    return this.prisma.source.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listActive(): Promise<SourceRecord[]> {
    return this.prisma.source.findMany({ where: { isActive: true } });
  }

  async findByIdForUser(id: string, userId: string): Promise<SourceRecord | null> {
    return this.prisma.source.findFirst({ where: { id, userId } });
  }

  async updateById(id: string, input: UpdateSourceInput): Promise<SourceRecord> {
    return this.prisma.source.update({ where: { id }, data: input });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.source.delete({ where: { id } });
  }
}

export class PrismaWatchlistRepository implements WatchlistRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private toRecord(row: {
    id: string;
    userId: string;
    name: string;
    description: string | null;
    createdAt: Date;
    updatedAt: Date;
    sources: Array<{ sourceId: string }>;
  }): WatchlistRecord {
    return {
      id: row.id,
      userId: row.userId,
      name: row.name,
      description: row.description,
      sourceIds: row.sources.map((s) => s.sourceId),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async create(input: CreateWatchlistInput): Promise<WatchlistRecord> {
    const row = await this.prisma.watchlist.create({
      data: {
        userId: input.userId,
        name: input.name,
        description: input.description,
        sources: input.sourceIds?.length
          ? { createMany: { data: input.sourceIds.map((sourceId) => ({ sourceId })) } }
          : undefined,
      },
      include: { sources: { select: { sourceId: true } } },
    });
    return this.toRecord(row);
  }

  async listByUser(userId: string): Promise<WatchlistRecord[]> {
    const rows = await this.prisma.watchlist.findMany({
      where: { userId },
      include: { sources: { select: { sourceId: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async findByIdForUser(id: string, userId: string): Promise<WatchlistRecord | null> {
    const row = await this.prisma.watchlist.findFirst({
      where: { id, userId },
      include: { sources: { select: { sourceId: true } } },
    });
    return row ? this.toRecord(row) : null;
  }

  async updateById(id: string, input: UpdateWatchlistInput): Promise<WatchlistRecord> {
    const row = await this.prisma.watchlist.update({
      where: { id },
      data: input,
      include: { sources: { select: { sourceId: true } } },
    });
    return this.toRecord(row);
  }

  async setSources(watchlistId: string, sourceIds: readonly string[]): Promise<WatchlistRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.watchlistSource.deleteMany({ where: { watchlistId } });
      if (sourceIds.length > 0) {
        await tx.watchlistSource.createMany({
          data: sourceIds.map((sourceId) => ({ watchlistId, sourceId })),
        });
      }
      return tx.watchlist.findUniqueOrThrow({
        where: { id: watchlistId },
        include: { sources: { select: { sourceId: true } } },
      });
    });
    return this.toRecord(row);
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.watchlist.delete({ where: { id } });
  }
}

export class PrismaAlertRuleRepository implements AlertRuleRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateAlertRuleInput): Promise<AlertRuleRecord> {
    return this.prisma.alertRule.create({
      data: {
        watchlistId: input.watchlistId,
        name: input.name,
        includeTerms: [...input.includeTerms],
        excludeTerms: [...input.excludeTerms],
        matchMode: input.matchMode,
        wholeWord: input.wholeWord,
      },
    });
  }

  async listByWatchlist(watchlistId: string): Promise<AlertRuleRecord[]> {
    return this.prisma.alertRule.findMany({
      where: { watchlistId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listActiveByUser(userId: string): Promise<AlertRuleRecord[]> {
    return this.prisma.alertRule.findMany({
      where: { isActive: true, watchlist: { userId } },
    });
  }

  async findByIdForUser(id: string, userId: string): Promise<AlertRuleRecord | null> {
    return this.prisma.alertRule.findFirst({
      where: { id, watchlist: { userId } },
    });
  }

  async updateById(id: string, input: UpdateAlertRuleInput): Promise<AlertRuleRecord> {
    return this.prisma.alertRule.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.includeTerms !== undefined ? { includeTerms: [...input.includeTerms] } : {}),
        ...(input.excludeTerms !== undefined ? { excludeTerms: [...input.excludeTerms] } : {}),
        ...(input.matchMode !== undefined ? { matchMode: input.matchMode } : {}),
        ...(input.wholeWord !== undefined ? { wholeWord: input.wholeWord } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.alertRule.delete({ where: { id } });
  }
}

export class PrismaClusterRepository implements ClusterRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findArticleBySourceAndUrlHash(
    sourceId: string,
    urlHash: string,
  ): Promise<ArticleRecord | null> {
    const row = await this.prisma.article.findUnique({
      where: { sourceId_urlHash: { sourceId, urlHash } },
      include: { source: { select: { name: true } } },
    });
    return row ? toArticleRecord(row) : null;
  }

  async findRecentArticlesForUser(
    userId: string,
    since: Date,
    limit: number,
  ): Promise<ArticleRecord[]> {
    const rows = await this.prisma.article.findMany({
      where: {
        source: { userId },
        publishedAt: { gte: since },
      },
      include: { source: { select: { name: true } } },
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });
    return rows.map(toArticleRecord);
  }

  async createClusterWithArticle(params: {
    readonly clusterKey: string;
    readonly rankScore: number;
    readonly article: IngestedArticleInput;
  }): Promise<{ readonly cluster: ClusterRecord; readonly article: ArticleRecord }> {
    return this.prisma.$transaction(async (tx) => {
      const cluster = await tx.cluster.create({
        data: {
          clusterKey: params.clusterKey,
          canonicalTitle: params.article.title,
          canonicalUrl: params.article.canonicalUrl,
          canonicalUrlHash: params.article.urlHash,
          representativeSummary: params.article.summary,
          sourceCount: 1,
          articleCount: 1,
          totalEngagement: params.article.engagementScore,
          rankScore: params.rankScore,
          latestPublishedAt: params.article.publishedAt,
        },
      });

      const articleRow = await tx.article.create({
        data: {
          sourceId: params.article.sourceId,
          clusterId: cluster.id,
          externalId: params.article.externalId,
          rawUrl: params.article.rawUrl,
          canonicalUrl: params.article.canonicalUrl,
          urlHash: params.article.urlHash,
          title: params.article.title,
          summary: params.article.summary,
          author: params.article.author,
          engagementScore: params.article.engagementScore,
          simhashHex: params.article.simhashHex,
          minhashSignature: [...params.article.minhashSignature],
          publishedAt: params.article.publishedAt,
        },
        include: { source: { select: { name: true } } },
      });

      return { cluster, article: toArticleRecord(articleRow) };
    });
  }

  async attachArticleToCluster(params: {
    readonly clusterId: string;
    readonly article: IngestedArticleInput;
    readonly updatedCluster: {
      readonly canonicalTitle: string;
      readonly canonicalUrl: string;
      readonly canonicalUrlHash: string;
      readonly representativeSummary: string | null;
      readonly sourceCount: number;
      readonly articleCount: number;
      readonly totalEngagement: number;
      readonly rankScore: number;
      readonly latestPublishedAt: Date;
    };
  }): Promise<{ readonly cluster: ClusterRecord; readonly article: ArticleRecord }> {
    return this.prisma.$transaction(async (tx) => {
      const articleRow = await tx.article.create({
        data: {
          sourceId: params.article.sourceId,
          clusterId: params.clusterId,
          externalId: params.article.externalId,
          rawUrl: params.article.rawUrl,
          canonicalUrl: params.article.canonicalUrl,
          urlHash: params.article.urlHash,
          title: params.article.title,
          summary: params.article.summary,
          author: params.article.author,
          engagementScore: params.article.engagementScore,
          simhashHex: params.article.simhashHex,
          minhashSignature: [...params.article.minhashSignature],
          publishedAt: params.article.publishedAt,
        },
        include: { source: { select: { name: true } } },
      });

      const cluster = await tx.cluster.update({
        where: { id: params.clusterId },
        data: params.updatedCluster,
      });

      return { cluster, article: toArticleRecord(articleRow) };
    });
  }

  async queryFeed(
    options: FeedQueryOptions,
  ): Promise<{ readonly items: ClusterDetail[]; readonly total: number }> {
    const sourceFilter: Prisma.ArticleWhereInput = options.sourceIds
      ? { sourceId: { in: [...options.sourceIds] }, source: { userId: options.userId } }
      : { source: { userId: options.userId } };

    const where: Prisma.ClusterWhereInput = {
      articles: { some: sourceFilter },
      ...(options.search
        ? {
            OR: [
              { canonicalTitle: { contains: options.search, mode: 'insensitive' } },
              { representativeSummary: { contains: options.search, mode: 'insensitive' } },
              {
                articles: {
                  some: {
                    ...sourceFilter,
                    OR: [
                      { title: { contains: options.search, mode: 'insensitive' } },
                      { summary: { contains: options.search, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ClusterOrderByWithRelationInput[] =
      options.sort === 'recent'
        ? [{ latestPublishedAt: 'desc' }]
        : [{ rankScore: 'desc' }, { latestPublishedAt: 'desc' }];

    const [total, rows] = await Promise.all([
      this.prisma.cluster.count({ where }),
      this.prisma.cluster.findMany({
        where,
        orderBy,
        take: options.limit,
        skip: options.offset,
        include: {
          articles: {
            where: sourceFilter,
            orderBy: { engagementScore: 'desc' },
            include: { source: { select: { name: true } } },
          },
        },
      }),
    ]);

    return {
      total,
      items: rows.map((row) => ({
        ...row,
        articles: row.articles.map(toArticleRecord),
      })),
    };
  }

  async findClusterByIdForUser(clusterId: string, userId: string): Promise<ClusterDetail | null> {
    const row = await this.prisma.cluster.findFirst({
      where: {
        id: clusterId,
        articles: { some: { source: { userId } } },
      },
      include: {
        articles: {
          where: { source: { userId } },
          orderBy: { engagementScore: 'desc' },
          include: { source: { select: { name: true } } },
        },
      },
    });
    if (!row) return null;
    return {
      ...row,
      articles: row.articles.map(toArticleRecord),
    };
  }

  async countArticlesInCluster(clusterId: string): Promise<number> {
    return this.prisma.article.count({ where: { clusterId } });
  }

  async getClusterArticles(clusterId: string): Promise<ArticleRecord[]> {
    const rows = await this.prisma.article.findMany({
      where: { clusterId },
      orderBy: { engagementScore: 'desc' },
      include: { source: { select: { name: true } } },
    });
    return rows.map(toArticleRecord);
  }
}

export class PrismaAlertHitRepository implements AlertHitRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  private toRecord(row: {
    id: string;
    userId: string;
    watchlistId: string;
    ruleId: string;
    articleId: string;
    clusterId: string;
    matchedTerms: string[];
    isRead: boolean;
    createdAt: Date;
    rule?: { name: string };
    cluster?: { canonicalTitle: string; canonicalUrl: string };
  }): AlertHitRecord {
    return {
      id: row.id,
      userId: row.userId,
      watchlistId: row.watchlistId,
      ruleId: row.ruleId,
      ruleName: row.rule?.name,
      articleId: row.articleId,
      clusterId: row.clusterId,
      clusterTitle: row.cluster?.canonicalTitle,
      clusterUrl: row.cluster?.canonicalUrl,
      matchedTerms: row.matchedTerms,
      isRead: row.isRead,
      createdAt: row.createdAt,
    };
  }

  async createIfAbsent(
    input: CreateAlertHitInput,
  ): Promise<{ readonly hit: AlertHitRecord; readonly created: boolean }> {
    try {
      const created = await this.prisma.alertHit.create({
        data: {
          userId: input.userId,
          watchlistId: input.watchlistId,
          ruleId: input.ruleId,
          articleId: input.articleId,
          clusterId: input.clusterId,
          matchedTerms: [...input.matchedTerms],
        },
        include: {
          rule: { select: { name: true } },
          cluster: { select: { canonicalTitle: true, canonicalUrl: true } },
        },
      });
      return { hit: this.toRecord(created), created: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.alertHit.findUniqueOrThrow({
          where: { ruleId_clusterId: { ruleId: input.ruleId, clusterId: input.clusterId } },
          include: {
            rule: { select: { name: true } },
            cluster: { select: { canonicalTitle: true, canonicalUrl: true } },
          },
        });
        return { hit: this.toRecord(existing), created: false };
      }
      throw err;
    }
  }

  async listByUser(
    options: AlertHitQueryOptions,
  ): Promise<{ readonly items: AlertHitRecord[]; readonly total: number }> {
    const where: Prisma.AlertHitWhereInput = {
      userId: options.userId,
      ...(options.watchlistId ? { watchlistId: options.watchlistId } : {}),
      ...(options.unreadOnly ? { isRead: false } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.alertHit.count({ where }),
      this.prisma.alertHit.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: options.limit,
        skip: options.offset,
        include: {
          rule: { select: { name: true } },
          cluster: { select: { canonicalTitle: true, canonicalUrl: true } },
        },
      }),
    ]);

    return { total, items: rows.map((r) => this.toRecord(r)) };
  }

  async markRead(hitId: string, userId: string): Promise<AlertHitRecord | null> {
    const existing = await this.prisma.alertHit.findFirst({ where: { id: hitId, userId } });
    if (!existing) return null;
    const updated = await this.prisma.alertHit.update({
      where: { id: hitId },
      data: { isRead: true },
      include: {
        rule: { select: { name: true } },
        cluster: { select: { canonicalTitle: true, canonicalUrl: true } },
      },
    });
    return this.toRecord(updated);
  }

  async markAllRead(userId: string, watchlistId?: string): Promise<number> {
    const res = await this.prisma.alertHit.updateMany({
      where: {
        userId,
        isRead: false,
        ...(watchlistId ? { watchlistId } : {}),
      },
      data: { isRead: true },
    });
    return res.count;
  }
}

export class PrismaBookmarkRepository implements BookmarkRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async add(userId: string, clusterId: string): Promise<BookmarkRecord> {
    return this.prisma.bookmark.upsert({
      where: { userId_clusterId: { userId, clusterId } },
      create: { userId, clusterId },
      update: {},
    });
  }

  async remove(userId: string, clusterId: string): Promise<void> {
    await this.prisma.bookmark.deleteMany({ where: { userId, clusterId } });
  }

  async listClusterIds(userId: string, clusterIds: readonly string[]): Promise<Set<string>> {
    if (clusterIds.length === 0) return new Set();
    const rows = await this.prisma.bookmark.findMany({
      where: { userId, clusterId: { in: [...clusterIds] } },
      select: { clusterId: true },
    });
    return new Set(rows.map((r) => r.clusterId));
  }

  async listClustersByUser(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<{ readonly items: ClusterDetail[]; readonly total: number }> {
    const where: Prisma.BookmarkWhereInput = {
      userId,
      cluster: { articles: { some: { source: { userId } } } },
    };

    const [total, rows] = await Promise.all([
      this.prisma.bookmark.count({ where }),
      this.prisma.bookmark.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          cluster: {
            include: {
              articles: {
                where: { source: { userId } },
                orderBy: { engagementScore: 'desc' },
                include: { source: { select: { name: true } } },
              },
            },
          },
        },
      }),
    ]);

    return {
      total,
      items: rows.map((row) => ({
        ...row.cluster,
        articles: row.cluster.articles.map(toArticleRecord),
        isBookmarked: true,
      })),
    };
  }
}

export class PrismaNotificationChannelRepository implements NotificationChannelRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateNotificationChannelInput): Promise<NotificationChannelRecord> {
    return this.prisma.notificationChannel.create({
      data: {
        userId: input.userId,
        kind: input.kind,
        label: input.label,
        webhookUrl: input.webhookUrl,
        telegramToken: input.telegramToken,
        telegramChatId: input.telegramChatId,
      },
    });
  }

  async listByUser(userId: string): Promise<NotificationChannelRecord[]> {
    return this.prisma.notificationChannel.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listActiveByUser(userId: string): Promise<NotificationChannelRecord[]> {
    return this.prisma.notificationChannel.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findByIdForUser(id: string, userId: string): Promise<NotificationChannelRecord | null> {
    return this.prisma.notificationChannel.findFirst({ where: { id, userId } });
  }

  async updateById(
    id: string,
    input: UpdateNotificationChannelInput,
  ): Promise<NotificationChannelRecord> {
    return this.prisma.notificationChannel.update({
      where: { id },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.lastSentAt !== undefined ? { lastSentAt: input.lastSentAt } : {}),
        ...(input.lastError !== undefined ? { lastError: input.lastError } : {}),
      },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.notificationChannel.delete({ where: { id } });
  }
}
