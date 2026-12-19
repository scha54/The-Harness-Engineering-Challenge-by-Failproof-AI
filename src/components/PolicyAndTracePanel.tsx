import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type {
  ExecutionMode,
  PolicyConfig,
  PolicyId,
  RunResult,
  TraceStep,
} from '@shared/types';

import type { TelemetryConfigStatus } from '../api/client';

interface PolicyAndTracePanelProps {
  mode: ExecutionMode;
  policies: PolicyConfig[];
  activeRun: RunResult | null;
  policyAdapterName: string;
  telemetry?: TelemetryConfigStatus;
  onTogglePolicy: (id: PolicyId, enabled: boolean) => void;
  onUpdateMaxRetries: (id: PolicyId, maxRetries: number) => void;
  onResetPolicies: () => void;
}

export function PolicyAndTracePanel({
  mode,
  policies,
  activeRun,
  policyAdapterName,
  telemetry,
  onTogglePolicy,
  onUpdateMaxRetries,
  onResetPolicies,
}: PolicyAndTracePanelProps) {
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const toggleStep = (id: string) => {
    setExpandedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const triggeredMap = new Map<PolicyId, string>();
  if (activeRun) {
    for (const chk of activeRun.policiesTriggered) {
      const existing = triggeredMap.get(chk.policyId);
      // Prioritize non-allow states if triggered multiple times in same run
      if (!existing || chk.decision !== 'allow') {
        triggeredMap.set(chk.policyId, chk.decision);
      }
    }
  }

  return (
    <div className="space-y-4">
      {/* Runtime Policies Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield
              className={`h-4 w-4 ${
                mode === 'protected' ? 'text-emerald-600' : 'text-rose-500'
              }`}
            />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Runtime Policies</h2>
              <p className="text-[10px] text-slate-500">{policyAdapterName}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetPolicies}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        {telemetry && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-2 text-[11px] text-sky-900">
            <span className="font-semibold">
              Telemetry: <code className="font-mono">{telemetry.sdkPackage}@{telemetry.sdkVersion}</code> ({telemetry.environment})
            </span>
            {activeRun && (
              <span className="font-mono text-[10px] text-sky-700">
                session: {activeRun.runId}
              </span>
            )}
          </div>
        )}

        {mode === 'baseline' && (
          <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
            <strong>Baseline Mode:</strong> Runtime policies are bypassed to demonstrate unguarded agent failure modes.
          </div>
        )}

        <div className="mt-3 space-y-2">
          {policies.map((pol) => {
            const runDecision = triggeredMap.get(pol.id);
            return (
              <div
                key={pol.id}
                className={`rounded-xl border p-2.5 transition ${
                  mode === 'baseline'
                    ? 'border-slate-200 bg-slate-50/50 opacity-75'
                    : pol.enabled
                    ? 'border-emerald-200/80 bg-emerald-50/30'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">{pol.name}</span>
                      <span className="rounded bg-slate-900/5 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-600">
                        {pol.hookPhase}
                      </span>
                      {mode === 'protected' && runDecision && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            runDecision === 'allow'
                              ? 'bg-emerald-100 text-emerald-800'
                              : runDecision === 'require_approval'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {runDecision}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                      {pol.description}
                    </p>
                    {pol.id === 'enforce-retry-limit' && (
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-600">
                        <span>Max retries:</span>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={pol.maxRetries ?? 2}
                          onChange={(e) =>
                            onUpdateMaxRetries(pol.id, Number(e.target.value) || 2)
                          }
                          className="w-12 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px]"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={pol.enabled}
                    onClick={() => onTogglePolicy(pol.id, !pol.enabled)}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      pol.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        pol.enabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Execution Trace */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">Live Execution Trace</h2>
          </div>
          {activeRun && (
            <span className="font-mono text-[10px] font-semibold text-slate-500">
              {activeRun.trace.length} steps · {activeRun.metrics.totalLatencyMs}ms
            </span>
          )}
        </div>

        {!activeRun ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
            <Terminal className="mx-auto mb-1.5 h-5 w-5 text-slate-400" />
            Run any prompt or scenario to inspect live tool calls, policy hooks, and violations.
          </div>
        ) : (
          <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {activeRun.trace.map((step) => (
              <TraceStepRow
                key={step.id}
                step={step}
                expanded={Boolean(expandedSteps[step.id])}
                onToggle={() => toggleStep(step.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function TraceStepRow({
  step,
  expanded,
  onToggle,
}: {
  step: TraceStep;
  expanded: boolean;
  onToggle: () => void;
}) {
  const statusStyles: Record<TraceStep['status'], string> = {
    info: 'border-slate-200 bg-slate-50/70 text-slate-700',
    success: 'border-emerald-200 bg-emerald-50/60 text-emerald-900',
    warning: 'border-amber-200 bg-amber-50/70 text-amber-900',
    blocked: 'border-sky-300 bg-sky-50/80 text-sky-900',
    error: 'border-rose-300 bg-rose-50/80 text-rose-900',
  };

  const hasPayload = Boolean(step.toolArgs || step.toolResult || step.policyResult);

  return (
    <div className={`rounded-xl border p-2.5 text-xs ${statusStyles[step.status]}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className="mt-0.5 shrink-0">
            {step.status === 'success' ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : step.status === 'blocked' ? (
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
            ) : step.status === 'error' ? (
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
            ) : step.status === 'warning' ? (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            ) : (
              <Terminal className="h-3.5 w-3.5 text-slate-500" />
            )}
          </span>
          <div className="min-w-0">
            <div className="font-semibold">{step.title}</div>
            <p className="mt-0.5 break-words text-[11px] opacity-90">{step.detail}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {typeof step.durationMs === 'number' && (
            <span className="font-mono text-[10px] opacity-70">{step.durationMs}ms</span>
          )}
          {hasPayload && (
            <button
              type="button"
              onClick={onToggle}
              className="rounded p-0.5 hover:bg-black/5"
              aria-label="Toggle step details"
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {expanded && hasPayload && (
        <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2 font-mono text-[10px] text-slate-100">
          {JSON.stringify(
            step.toolArgs ?? step.toolResult ?? step.policyResult,
            null,
            2
          )}
        </pre>
      )}
    </div>
  );
}
