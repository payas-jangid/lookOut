export interface PollSourceJobPayload {
  readonly sourceId: string;
  readonly userId: string;
  readonly trigger: 'scheduled' | 'manual';
}

export interface IngestionQueuePort {
  enqueueSourcePoll(payload: PollSourceJobPayload, dedupBucket?: string): Promise<void>;
  close(): Promise<void>;
}
