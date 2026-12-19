import type { TraceStep, ViolationCode } from '../../src/shared/types.js';

export class ExecutionTraceLogger {
  private steps: TraceStep[] = [];
  private seq = 0;

  log(entry: Omit<TraceStep, 'id' | 'timestamp' | 'seq'>): TraceStep {
    this.seq += 1;
    const step: TraceStep = {
      ...entry,
      id: `step-${this.seq}-${Date.now()}`,
      timestamp: new Date().toISOString(),
      seq: this.seq,
    };
    this.steps.push(step);
    return step;
  }

  getSteps(): TraceStep[] {
    return [...this.steps];
  }

  getViolations(): ViolationCode[] {
    return this.steps
      .filter((s) => s.kind === 'violation' && s.violationCode)
      .map((s) => s.violationCode as ViolationCode);
  }
}

export interface PersistedRunSummary {
  runId: string;
  mode: 'baseline' | 'protected';
  prompt: string;
  scenarioId?: string;
  status: string;
  violationsCount: number;
  blockedUnsafeOperations: number;
  bookingId?: string;
  timestamp: string;
  totalLatencyMs: number;
}

export class ExecutionLogStore {
  private logs: PersistedRunSummary[] = [];

  record(entry: PersistedRunSummary): void {
    const existingIdx = this.logs.findIndex((item) => item.runId === entry.runId);
    if (existingIdx >= 0) {
      this.logs[existingIdx] = entry;
      return;
    }
    this.logs.unshift(entry);
    if (this.logs.length > 50) {
      this.logs.length = 50;
    }
  }

  list(): PersistedRunSummary[] {
    return [...this.logs];
  }

  clear(): void {
    this.logs = [];
  }
}
