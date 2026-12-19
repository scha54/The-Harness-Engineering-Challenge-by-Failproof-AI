import {
  AlertTriangle,
  Compass,
  GitCompare,
  History,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { ExecutionMode, ModelConfigSnapshot } from '@shared/types';

export type ActiveTab = 'assistant' | 'comparison' | 'history';

interface HeaderProps {
  mode: ExecutionMode;
  onModeChange: (mode: ExecutionMode) => void;
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  modelConfig?: ModelConfigSnapshot;
  systemPromptHash?: string;
  bookingsCount: number;
  violationsCount: number;
}

export function Header({
  mode,
  onModeChange,
  activeTab,
  onTabChange,
  modelConfig,
  systemPromptHash,
  bookingsCount,
  violationsCount,
}: HeaderProps) {
  const isProtected = mode === 'protected';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm transition-colors ${
              isProtected
                ? 'bg-gradient-to-br from-emerald-600 to-teal-600'
                : 'bg-gradient-to-br from-rose-600 to-amber-600'
            }`}
          >
            {isProtected ? <ShieldCheck className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                FailProof Travel Agent
              </h1>
              <span className="hidden items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200 sm:inline-flex">
                <Compass className="h-3 w-3" />
                Runtime Policy Demo
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Same Model ({modelConfig?.model ?? 'gemini-2.5-flash-agent-v1'}) · Same Prompt (
              <span className="font-mono text-slate-700">#{systemPromptHash ?? 'loading'}</span>)
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onTabChange('assistant')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
              activeTab === 'assistant'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Travel Assistant</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('comparison')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
              activeTab === 'comparison'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitCompare className="h-4 w-4" />
            <span>Comparison Lab</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-4 w-4" />
            <span>Bookings & Logs</span>
            {bookingsCount > 0 && (
              <span className="rounded-full bg-slate-200 px-1.5 py-0.2 text-[10px] font-bold text-slate-700">
                {bookingsCount}
              </span>
            )}
          </button>
        </nav>

        {/* Prominent Baseline vs Protected Mode Toggle */}
        <div className="flex items-center gap-2.5">
          {violationsCount > 0 && !isProtected && (
            <span className="hidden items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 xl:inline-flex">
              <AlertTriangle className="h-3.5 w-3.5" />
              {violationsCount} Violation{violationsCount > 1 ? 's' : ''}
            </span>
          )}
          <div
            role="group"
            aria-label="Runtime Mode Toggle"
            className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1 shadow-inner"
          >
            <button
              type="button"
              onClick={() => onModeChange('baseline')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                !isProtected
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Baseline Mode</span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange('protected')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                isProtected
                  ? 'animate-pulse-ring bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Failproof Protected</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
