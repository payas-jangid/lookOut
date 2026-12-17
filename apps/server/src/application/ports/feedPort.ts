import type { SourceKind, SourceRecord } from '../models.js';
import type { IngestArticleItem } from '../useCases/ingestService.js';

export interface FeedFetchRequest {
  readonly source: SourceRecord;
}

export interface FeedFetchResult {
  readonly notModified: boolean;
  readonly etag: string | null;
  readonly lastModified: string | null;
  readonly items: readonly IngestArticleItem[];
}

export interface FeedSourcePort {
  supports(kind: SourceKind): boolean;
  fetch(request: FeedFetchRequest): Promise<FeedFetchResult>;
}

export interface FeedSourceRegistryPort {
  resolve(kind: SourceKind): FeedSourcePort;
}
