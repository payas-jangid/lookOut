import type { ReadinessProbePort } from '../../application/ports/index.js';
import type { DependencyCheckResult, DependencyStatus } from '../../domain/index.js';

export class InMemoryDependencyProbe implements ReadinessProbePort {
  constructor(
    public readonly name: string,
    private status: DependencyStatus = 'up',
    private detail?: string,
  ) {}

  setStatus(status: DependencyStatus, detail?: string): void {
    this.status = status;
    this.detail = detail;
  }

  async check(): Promise<DependencyCheckResult> {
    return {
      name: this.name,
      status: this.status,
      latencyMs: 0,
      ...(this.detail !== undefined ? { detail: this.detail } : {}),
    };
  }
}
