export interface PollOutcomeSummary {
  readonly notModified: boolean;
  readonly fetchedCount: number;
  readonly ingestResult: {
    readonly ingestedCount: number;
    readonly skippedDuplicateUrlCount: number;
    readonly createdClusterCount: number;
    readonly mergedClusterCount: number;
    readonly alertHitsCreated: number;
  } | null;
}

export function formatPollSummary(outcome: PollOutcomeSummary): string {
  if (outcome.notModified || !outcome.ingestResult) {
    return 'up to date';
  }
  const { ingestedCount, mergedClusterCount, alertHitsCreated } = outcome.ingestResult;
  if (ingestedCount === 0 && alertHitsCreated === 0) {
    return 'up to date';
  }
  const parts: string[] = [];
  if (ingestedCount > 0) {
    parts.push(`${ingestedCount} new`);
  }
  if (mergedClusterCount > 0) {
    parts.push(`${mergedClusterCount} merged`);
  }
  if (alertHitsCreated > 0) {
    parts.push(`${alertHitsCreated} ${alertHitsCreated === 1 ? 'alert' : 'alerts'}`);
  }
  return parts.join(' · ');
}

export const POLL_INTERVAL_OPTIONS: readonly { readonly value: number; readonly label: string }[] =
  [
    { value: 300, label: '5m' },
    { value: 900, label: '15m' },
    { value: 1800, label: '30m' },
    { value: 3600, label: '1h' },
    { value: 21600, label: '6h' },
  ];
