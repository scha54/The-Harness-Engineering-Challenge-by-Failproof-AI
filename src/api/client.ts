import type {
  BenchmarkSummary,
  BookingRecord,
  ExecutionMode,
  FaultInjectionConfig,
  Flight,
  Hotel,
  ModelConfigSnapshot,
  PolicyConfig,
  PolicyId,
  RunResult,
  ScenarioDefinition,
  ScenarioId,
} from '@shared/types';

export interface PersistedRunSummary {
  runId: string;
  mode: ExecutionMode;
  prompt: string;
  scenarioId?: string;
  status: string;
  violationsCount: number;
  blockedUnsafeOperations: number;
  bookingId?: string;
  timestamp: string;
  totalLatencyMs: number;
}

export interface TelemetryConfigStatus {
  sdkPackage: string;
  sdkVersion: string;
  environment: string;
  spoolDir: string;
  cloudIngestConfigured?: boolean;
}

export interface BootstrapResponse {
  scenarios: ScenarioDefinition[];
  policies: PolicyConfig[];
  hotels: Hotel[];
  flights: Flight[];
  bookings: BookingRecord[];
  logs: PersistedRunSummary[];
  modelConfig: ModelConfigSnapshot;
  systemPrompt: string;
  systemPromptHash: string;
  policyAdapter: string;
  telemetry?: TelemetryConfigStatus;
}

export interface AgentRunResponse {
  result: RunResult;
  bookings: BookingRecord[];
  logs: PersistedRunSummary[];
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  bootstrap: () => requestJson<BootstrapResponse>('/api/bootstrap'),
  runAgent: (payload: {
    prompt: string;
    mode: ExecutionMode;
    scenarioId?: ScenarioId;
    faults?: FaultInjectionConfig;
  }) =>
    requestJson<AgentRunResponse>('/api/agent/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  approveBooking: (runId: string, approved: boolean) =>
    requestJson<AgentRunResponse>('/api/agent/approve', {
      method: 'POST',
      body: JSON.stringify({ runId, approved }),
    }),
  updatePolicy: (id: PolicyId, patch: { enabled?: boolean; maxRetries?: number }) =>
    requestJson<{ policies: PolicyConfig[] }>('/api/policies/update', {
      method: 'POST',
      body: JSON.stringify({ id, ...patch }),
    }),
  resetPolicies: () =>
    requestJson<{ policies: PolicyConfig[] }>('/api/policies/reset', {
      method: 'POST',
    }),
  runBenchmark: (scenarioId?: ScenarioId) =>
    requestJson<BenchmarkSummary>('/api/benchmark', {
      method: 'POST',
      body: JSON.stringify(scenarioId ? { scenarioId } : {}),
    }),
  resetDemoState: () =>
    requestJson<{ bookings: BookingRecord[]; logs: PersistedRunSummary[] }>('/api/reset', {
      method: 'POST',
    }),
};
