import type { DependencyCheckResult } from '../../domain/index.js';

export interface ReadinessProbePort {
  readonly name: string;
  check(): Promise<DependencyCheckResult>;
}
