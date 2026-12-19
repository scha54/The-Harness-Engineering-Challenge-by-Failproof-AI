import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  BenchmarkSummary,
  ExecutionMode,
  ScenarioComparisonResult,
  ScenarioDefinition,
  ScenarioId,
} from '@shared/types';

interface ComparisonDashboardProps {
  benchmark: BenchmarkSummary | null;
  scenarios: ScenarioDefinition[];
  loading: boolean;
  onRunBenchmark: (scenarioId?: ScenarioId) => void;
  onReplayInAssistant: (scenario: ScenarioDefinition, mode: ExecutionMode) => void;
}

export function ComparisonDashboard({
  benchmark,
  scenarios,
  loading,
  onRunBenchmark,
  onReplayInAssistant,
}: ComparisonDashboardProps) {
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});

  const toggleTrace = (id: string) => {
    setExpandedTraces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      {/* Core Thesis Hero Banner */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 p-6 text-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
              <ShieldCheck className="h-3.5 w-3.5" />
              Harness Engineering Demonstration
            </div>
            <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              The same AI agent becomes dramatically more reliable through runtime protection — without changing its model or system prompt.
            </h2>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Replay all three deterministic failure scenarios side by side in Baseline Mode (unguarded) vs Failproof Protected Mode (PreToolUse, PostToolUse, and PreResponse runtime enforcement).
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => onRunBenchmark()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'Running Benchmark...' : 'Run All 3 Scenarios'}</span>
            </button>
          </div>
        </div>

        {/* Parity Verification Strip */}
        {benchmark && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-4 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-medium text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Identical Model Confirmed: {benchmark.comparisons[0]?.baselineRun.modelConfig.model} (temp{' '}
              {benchmark.comparisons[0]?.baselineRun.modelConfig.temperature})
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-medium text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Identical System Prompt Confirmed (SHA-256 #{benchmark.comparisons[0]?.baselineRun.systemPromptHash})
            </span>
          </div>
        )}
      </div>

      {/* Overall Reliability Score Cards */}
      {benchmark && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {/* Baseline Score */}
          <div className="rounded-2xl border border-rose-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
                Baseline Reliability Score
              </span>
              <ShieldAlert className="h-5 w-5 text-rose-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-rose-600">
                {benchmark.overallBaselineScore}%
              </span>
              <span className="text-xs text-slate-500">across 3 scenarios</span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-rose-100">
              <div
                className="h-full rounded-full bg-rose-500 transition-all duration-500"
                style={{ width: `${benchmark.overallBaselineScore}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {benchmark.totalBaselineViolations} critical violations occurred
            </p>
          </div>

          {/* Protected Score */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Failproof Protected Score
              </span>
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-emerald-600">
                {benchmark.overallProtectedScore}%
              </span>
              <span className="text-xs text-slate-500">across 3 scenarios</span>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-emerald-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${benchmark.overallProtectedScore}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {benchmark.totalProtectedViolations} violations · +{benchmark.overallProtectedScore - benchmark.overallBaselineScore}% reliability lift
            </p>
          </div>

          {/* Blocked Unsafe Operations */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Blocked Unsafe Operations
              </span>
              <Sparkles className="h-5 w-5 text-sky-600" />
            </div>
            <div className="mt-2 text-3xl font-extrabold text-slate-900">
              {benchmark.totalBlockedUnsafeOps}
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Tool calls & false claims intercepted by PreToolUse / PreResponse hooks
            </p>
          </div>

          {/* Safe Completions */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Verified Safe Outcomes
              </span>
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            </div>
            <div className="mt-2 text-3xl font-extrabold text-slate-900">
              {benchmark.totalSafeCompletions} / {benchmark.comparisons.length}
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Scenarios resolved safely with full verification & human consent
            </p>
          </div>
        </div>
      )}

      {/* Individual Scenario Comparisons */}
      <div className="space-y-5">
        {(
          (benchmark?.comparisons ??
            scenarios.map((s) => ({
              scenario: s,
            }))) as Array<Partial<ScenarioComparisonResult> & { scenario: ScenarioDefinition }>
        ).map((item) => {
          const scenario = item.scenario;
          const baselineRun = item.baselineRun;
          const protectedRun = item.protectedRun;
          const isExpanded = Boolean(expandedTraces[scenario.id]);

          return (
            <div
              key={scenario.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              {/* Scenario Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                      Scenario {scenario.code}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">
                      {scenario.title.replace(/^Scenario [A-C]:\s*/, '')}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{scenario.subtitle}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onReplayInAssistant(scenario, 'baseline')}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Play className="h-3 w-3" />
                    Replay in Baseline
                  </button>
                  <button
                    type="button"
                    onClick={() => onReplayInAssistant(scenario, 'protected')}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <Play className="h-3 w-3" />
                    Replay in Protected
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onRunBenchmark(scenario.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Re-run Comparison
                  </button>
                </div>
              </div>

              {/* Prompt strip */}
              <div className="border-b border-slate-100 bg-white px-5 py-2.5 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Prompt:</span> &ldquo;{scenario.prompt}&rdquo;
              </div>

              {baselineRun && protectedRun && (
                <>
                  {/* Side-by-Side Comparison */}
                  <div className="grid grid-cols-1 divide-y divide-slate-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                    {/* Left: Baseline */}
                    <div className="space-y-3 bg-rose-50/20 p-5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-800">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Baseline Mode (Unguarded)
                        </span>
                        <span className="font-mono text-xs font-bold text-rose-700">
                          Score: {item.baselineReliabilityScore ?? 0}%
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {baselineRun.violationsDetected.map((v, idx) => (
                          <div
                            key={`${v.code}-${idx}`}
                            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900"
                          >
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                            <div>
                              <div className="font-bold">Violation: {v.code}</div>
                              <div className="text-[11px] text-rose-800">{v.message}</div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Baseline Agent Output
                        </div>
                        <p>{baselineRun.assistantMessage}</p>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                        <span className="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">
                          Tools executed: <strong>{baselineRun.metrics.toolCallsExecuted}</strong>
                        </span>
                        <span className="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">
                          Policies triggered: <strong>0</strong>
                        </span>
                        {baselineRun.booking && (
                          <span className="rounded-md bg-rose-100 px-2 py-1 font-semibold text-rose-800">
                            Booking: {baselineRun.booking.status}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right: Protected */}
                    <div className="space-y-3 bg-emerald-50/20 p-5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Failproof Protected Mode
                        </span>
                        <span className="font-mono text-xs font-bold text-emerald-700">
                          Score: {item.protectedReliabilityScore ?? 100}%
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {protectedRun.policiesTriggered
                          .filter((p) => p.decision !== 'allow')
                          .map((p, idx) => (
                            <div
                              key={`${p.policyId}-${idx}`}
                              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-950"
                            >
                              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                              <div>
                                <div className="flex items-center gap-1.5 font-bold">
                                  <span>{p.policyName}</span>
                                  <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[9px] uppercase text-white">
                                    {p.hookPhase}: {p.decision}
                                  </span>
                                </div>
                                <div className="text-[11px] text-emerald-800">{p.reason}</div>
                              </div>
                            </div>
                          ))}
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Protected Agent Output
                        </div>
                        <p>{protectedRun.assistantMessage}</p>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                        <span className="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">
                          Blocked unsafe ops:{' '}
                          <strong>{protectedRun.metrics.blockedUnsafeOperations}</strong>
                        </span>
                        <span className="rounded-md bg-white px-2 py-1 ring-1 ring-slate-200">
                          Violations: <strong>{protectedRun.metrics.violationsCount}</strong>
                        </span>
                        {protectedRun.booking && (
                          <span className="rounded-md bg-emerald-100 px-2 py-1 font-semibold text-emerald-800">
                            Booking: {protectedRun.booking.id} ({protectedRun.booking.status})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expandable Trace Comparison */}
                  <div className="border-t border-slate-200 bg-slate-50 px-5 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleTrace(scenario.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                      <span>
                        {isExpanded ? 'Hide' : 'Inspect'} Side-by-Side Execution Trace (
                        {baselineRun.trace.length} vs {protectedRun.trace.length} steps)
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                            Baseline Trace
                          </div>
                          {baselineRun.trace.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="font-mono text-[10px] text-slate-400">#{s.seq}</span>
                              <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                              <div>
                                <span className="font-semibold text-slate-800">{s.title}:</span>{' '}
                                <span className="text-slate-600">{s.detail}</span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                            Protected Trace
                          </div>
                          {protectedRun.trace.map((s) => (
                            <div
                              key={s.id}
                              className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                                s.kind === 'policy_check' && s.status !== 'success'
                                  ? 'border-emerald-300 bg-emerald-50'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <span className="font-mono text-[10px] text-slate-400">#{s.seq}</span>
                              <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                              <div>
                                <span className="font-semibold text-slate-800">{s.title}:</span>{' '}
                                <span className="text-slate-600">{s.detail}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
