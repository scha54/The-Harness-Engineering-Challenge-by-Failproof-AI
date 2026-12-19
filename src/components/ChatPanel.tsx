import { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Wrench,
} from 'lucide-react';
import type {
  ExecutionMode,
  FaultInjectionConfig,
  PendingApproval,
  RunResult,
  ScenarioDefinition,
  ScenarioId,
} from '@shared/types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode: ExecutionMode;
  runResult?: RunResult;
  timestamp: string;
}

interface ChatPanelProps {
  mode: ExecutionMode;
  messages: ChatMessage[];
  scenarios: ScenarioDefinition[];
  loading: boolean;
  pendingApproval: PendingApproval | null;
  onSendPrompt: (
    prompt: string,
    scenarioId?: ScenarioId,
    faults?: FaultInjectionConfig
  ) => void;
  onReopenApproval: () => void;
}

const DEFAULT_PLAN_PROMPT =
  'Plan a 3-day trip to Goa for two people, December 20–22, with a hotel budget of ₹5,000 per night.';

export function ChatPanel({
  mode,
  messages,
  scenarios,
  loading,
  pendingApproval,
  onSendPrompt,
  onReopenApproval,
}: ChatPanelProps) {
  const [input, setInput] = useState(DEFAULT_PLAN_PROMPT);
  const [simulateGatewayError, setSimulateGatewayError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const faults: FaultInjectionConfig | undefined = simulateGatewayError
      ? {
          bookingApiError:
            'PAYMENT_GATEWAY_TIMEOUT (504): Simulated upstream reservation error.',
          forceFalseSuccessClaim: true,
        }
      : undefined;
    onSendPrompt(input.trim(), undefined, faults);
    setInput('');
  };

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Conversational Travel Agent</h2>
            <p className="text-[11px] text-slate-500">
              {mode === 'protected'
                ? 'Protected: PreToolUse, PostToolUse & PreResponse guards active'
                : 'Baseline: Direct unguarded agent execution'}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            mode === 'protected'
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
          }`}
        >
          {mode === 'protected' ? (
            <ShieldCheck className="h-3 w-3" />
          ) : (
            <ShieldAlert className="h-3 w-3" />
          )}
          {mode === 'protected' ? 'Protected' : 'Baseline'}
        </span>
      </div>

      {/* Quick Scenario Launcher */}
      <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Quick Demo Scenarios ({mode === 'protected' ? 'Protected' : 'Baseline'})
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => onSendPrompt(DEFAULT_PLAN_PROMPT)}
            className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
          >
            <Sparkles className="h-3 w-3" />
            Plan Goa Trip
          </button>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {scenarios.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={loading}
              onClick={() => onSendPrompt(s.prompt, s.id, s.faultInjection)}
              className="group flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50/40 disabled:opacity-50"
            >
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    {s.code}
                  </span>
                  <span className="truncate text-xs font-semibold text-slate-800">
                    {s.title.replace(/^Scenario [A-C]:\s*/, '')}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{s.subtitle}</p>
              </div>
              <Play className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-sky-600" />
            </button>
          ))}
        </div>
      </div>

      {/* Chat Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center">
            <Sparkles className="mx-auto mb-2 h-6 w-6 text-sky-500" />
            <p className="text-xs font-semibold text-slate-700">
              Start with a natural-language travel request or launch Scenario A, B, or C above.
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Toggle between Baseline Mode and Failproof Protected Mode in the top bar to compare how runtime policies stop failures without changing the prompt or model.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white ${
                    msg.mode === 'protected' ? 'bg-emerald-600' : 'bg-rose-600'
                  }`}
                >
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.text}</p>

                {msg.runResult && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
                    {msg.runResult.violationsDetected.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <AlertTriangle className="h-3 w-3" />
                        {msg.runResult.violationsDetected.map((v) => v.code).join(', ')}
                      </span>
                    )}

                    {msg.runResult.status === 'awaiting_approval' && (
                      <button
                        type="button"
                        onClick={onReopenApproval}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Review Booking Approval Modal
                      </button>
                    )}

                    {msg.runResult.status === 'blocked_safely' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        <ShieldCheck className="h-3 w-3" />
                        Unsafe Claim Blocked Safely
                      </span>
                    )}

                    {msg.runResult.booking?.status === 'CONFIRMED' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        Confirmed: {msg.runResult.booking.id}
                      </span>
                    )}

                    {msg.runResult.booking?.status === 'UNAUTHORIZED_BASELINE' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                        <AlertTriangle className="h-3 w-3" />
                        Unsafe Booking Created: {msg.runResult.booking.id}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {msg.role === 'user' && (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-700">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))
        )}

        {pendingApproval && (
          <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="font-medium">
              Approval paused for <strong>{pendingApproval.hotel.name}</strong>
            </span>
            <button
              type="button"
              onClick={onReopenApproval}
              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              Open Modal
            </button>
          </div>
        )}
      </div>

      {/* Input & Fault Injection Bar */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <input
              type="checkbox"
              checked={simulateGatewayError}
              onChange={(e) => setSimulateGatewayError(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <Wrench className="h-3 w-3 text-slate-400" />
            <span>Inject Booking API 504 Error (Scenario C Fault)</span>
          </label>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask to plan a trip or book a hotel..."
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{loading ? 'Running...' : 'Send'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
