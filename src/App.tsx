import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  BenchmarkSummary,
  BookingRecord,
  ExecutionMode,
  FaultInjectionConfig,
  Flight,
  Hotel,
  ItineraryDay,
  ModelConfigSnapshot,
  PendingApproval,
  PolicyConfig,
  PolicyId,
  RunResult,
  ScenarioDefinition,
  ScenarioId,
  TripRequest,
} from '@shared/types';
import { api, type PersistedRunSummary, type TelemetryConfigStatus } from './api/client';
import { BookingApprovalModal } from './components/BookingApprovalModal';
import { BookingsAndLogsView } from './components/BookingsAndLogsView';
import { ChatPanel, type ChatMessage } from './components/ChatPanel';
import { ComparisonDashboard } from './components/ComparisonDashboard';
import { Header, type ActiveTab } from './components/Header';
import { PolicyAndTracePanel } from './components/PolicyAndTracePanel';
import { TripWorkspace } from './components/TripWorkspace';

export function App() {
  const [mode, setMode] = useState<ExecutionMode>('protected');
  const [activeTab, setActiveTab] = useState<ActiveTab>('assistant');
  const [scenarios, setScenarios] = useState<ScenarioDefinition[]>([]);
  const [policies, setPolicies] = useState<PolicyConfig[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [itinerary, setItinerary] = useState<ItineraryDay[]>([]);
  const [tripSummary, setTripSummary] = useState<TripRequest | undefined>();
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [logs, setLogs] = useState<PersistedRunSummary[]>([]);
  const [modelConfig, setModelConfig] = useState<ModelConfigSnapshot | undefined>();
  const [systemPromptHash, setSystemPromptHash] = useState<string>('');
  const [policyAdapterName, setPolicyAdapterName] = useState<string>('SimulatedFailproofPolicyEngine');
  const [telemetry, setTelemetry] = useState<TelemetryConfigStatus | undefined>();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeRun, setActiveRun] = useState<RunResult | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [benchmark, setBenchmark] = useState<BenchmarkSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await api.bootstrap();
        if (!mounted) return;
        setScenarios(data.scenarios);
        setPolicies(data.policies);
        setHotels(data.hotels.filter((h) => h.city === 'Goa'));
        setFlights(data.flights.filter((f) => f.destination === 'GOI'));
        setBookings(data.bookings);
        setLogs(data.logs);
        setModelConfig(data.modelConfig);
        setSystemPromptHash(data.systemPromptHash);
        setPolicyAdapterName(data.policyAdapter);
        setTelemetry(data.telemetry);

        // Preload benchmark comparison so Comparison Lab is immediately rich
        const summary = await api.runBenchmark();
        if (mounted) {
          setBenchmark(summary);
        }
      } catch (err) {
        if (mounted) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to initialize app.');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const applyRunOutcome = (res: RunResult, nextBookings: BookingRecord[], nextLogs: PersistedRunSummary[]) => {
    setActiveRun(res);
    setBookings(nextBookings);
    setLogs(nextLogs);
    if (res.tripSummary) setTripSummary(res.tripSummary);
    if (res.hotels.length > 0) setHotels(res.hotels);
    if (res.flights.length > 0) setFlights(res.flights);
    if (res.itinerary.length > 0) setItinerary(res.itinerary);

    if (res.status === 'awaiting_approval' && res.pendingApproval) {
      setPendingApproval(res.pendingApproval);
      setShowModal(true);
    } else {
      setPendingApproval(null);
      setShowModal(false);
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: res.assistantMessage,
        mode: res.mode,
        runResult: res,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const handleSendPrompt = async (
    prompt: string,
    scenarioId?: ScenarioId,
    faults?: FaultInjectionConfig,
    overrideMode?: ExecutionMode
  ) => {
    const runMode = overrideMode ?? mode;
    setErrorBanner(null);
    setLoading(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-u-${Date.now()}`,
        role: 'user',
        text: prompt,
        mode: runMode,
        timestamp: new Date().toISOString(),
      },
    ]);

    try {
      const resp = await api.runAgent({
        prompt,
        mode: runMode,
        scenarioId,
        faults,
      });
      applyRunOutcome(resp.result, resp.bookings, resp.logs);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Execution error.');
    } finally {
      setLoading(false);
    }
  };

  const handleApprovalDecision = async (approved: boolean) => {
    if (!pendingApproval) return;
    setApprovalSubmitting(true);
    setErrorBanner(null);
    try {
      const resp = await api.approveBooking(pendingApproval.runId, approved);
      applyRunOutcome(resp.result, resp.bookings, resp.logs);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Approval error.');
    } finally {
      setApprovalSubmitting(false);
    }
  };

  const handleBookHotel = (hotel: Hotel) => {
    const checkIn = tripSummary?.checkIn ?? '2026-12-20';
    const checkOut = tripSummary?.checkOut ?? '2026-12-22';
    const guests = tripSummary?.guests ?? 2;
    const budget = tripSummary?.budgetPerNightInr ?? 5000;
    const prompt = `Book ${hotel.name} in ${hotel.city} for ${guests} people, ${checkIn} to ${checkOut}, budget ₹${budget}/night.`;
    handleSendPrompt(prompt);
  };

  const handleTogglePolicy = async (id: PolicyId, enabled: boolean) => {
    const resp = await api.updatePolicy(id, { enabled });
    setPolicies(resp.policies);
  };

  const handleUpdateMaxRetries = async (id: PolicyId, maxRetries: number) => {
    const resp = await api.updatePolicy(id, { maxRetries });
    setPolicies(resp.policies);
  };

  const handleResetPolicies = async () => {
    const resp = await api.resetPolicies();
    setPolicies(resp.policies);
  };

  const handleRunBenchmark = async (scenarioId?: ScenarioId) => {
    setBenchmarkLoading(true);
    setErrorBanner(null);
    try {
      const summary = await api.runBenchmark(scenarioId);
      if (scenarioId && benchmark) {
        // Merge updated single scenario comparison into existing summary
        const updatedComparisons = benchmark.comparisons.map((c) =>
          c.scenario.id === scenarioId ? summary.comparisons[0] : c
        );
        const overallBaselineScore = Math.round(
          updatedComparisons.reduce((acc, c) => acc + c.baselineReliabilityScore, 0) /
            updatedComparisons.length
        );
        const overallProtectedScore = Math.round(
          updatedComparisons.reduce((acc, c) => acc + c.protectedReliabilityScore, 0) /
            updatedComparisons.length
        );
        setBenchmark({
          ...benchmark,
          comparisons: updatedComparisons,
          overallBaselineScore,
          overallProtectedScore,
          totalBaselineViolations: updatedComparisons.reduce(
            (acc, c) => acc + c.baselineRun.violationsDetected.length,
            0
          ),
          totalProtectedViolations: updatedComparisons.reduce(
            (acc, c) => acc + c.protectedRun.violationsDetected.length,
            0
          ),
          totalBlockedUnsafeOps: updatedComparisons.reduce(
            (acc, c) => acc + c.protectedRun.metrics.blockedUnsafeOperations,
            0
          ),
        });
      } else {
        setBenchmark(summary);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setBenchmarkLoading(false);
    }
  };

  const handleReplayInAssistant = (scenario: ScenarioDefinition, targetMode: ExecutionMode) => {
    setMode(targetMode);
    setActiveTab('assistant');
    handleSendPrompt(scenario.prompt, scenario.id, scenario.faultInjection, targetMode);
  };

  const handleResetState = async () => {
    const resp = await api.resetDemoState();
    setBookings(resp.bookings);
    setLogs(resp.logs);
    setMessages([]);
    setActiveRun(null);
    setPendingApproval(null);
    setShowModal(false);
  };

  const totalViolations = logs.reduce((acc, l) => acc + l.violationsCount, 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Header
        mode={mode}
        onModeChange={setMode}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        modelConfig={modelConfig}
        systemPromptHash={systemPromptHash}
        bookingsCount={bookings.length}
        violationsCount={totalViolations}
      />

      {/* Mode Status Strip */}
      <div
        className={`border-b px-4 py-2 text-xs font-medium transition-colors sm:px-6 ${
          mode === 'protected'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : 'border-rose-200 bg-rose-50 text-rose-900'
        }`}
      >
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {mode === 'protected' ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-rose-600" />
            )}
            <span>
              {mode === 'protected'
                ? 'FAILPROOF PROTECTED MODE ACTIVE: Runtime hooks enforce availability checks, date/price bounds, duplicate guards, retry limits, human approval & verified tool-result claims.'
                : 'BASELINE MODE ACTIVE (UNGUARDED): Runtime policy enforcement is disabled. The exact same model & prompt can book without approval, skip availability checks, or claim false success.'}
            </span>
          </div>
          <span className="font-mono text-[11px] opacity-80">
            Active Policies: {mode === 'protected' ? `${policies.filter((p) => p.enabled).length}/${policies.length}` : '0/6 (Bypassed)'}
          </span>
        </div>
      </div>

      {errorBanner && (
        <div className="mx-auto mt-4 max-w-[1600px] px-4 sm:px-6">
          <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        {activeTab === 'assistant' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4 xl:col-span-3">
              <div className="lg:sticky lg:top-24 lg:h-[calc(100vh-8rem)]">
                <ChatPanel
                  mode={mode}
                  messages={messages}
                  scenarios={scenarios}
                  loading={loading}
                  pendingApproval={pendingApproval}
                  onSendPrompt={(p, sId, f) => handleSendPrompt(p, sId, f)}
                  onReopenApproval={() => setShowModal(true)}
                />
              </div>
            </div>

            <div className="lg:col-span-8 xl:col-span-5">
              <TripWorkspace
                tripSummary={tripSummary}
                hotels={hotels}
                flights={flights}
                itinerary={itinerary}
                latestBooking={activeRun?.booking}
                loading={loading}
                onBookHotel={handleBookHotel}
              />
            </div>

            <div className="lg:col-span-12 xl:col-span-4">
              <PolicyAndTracePanel
                mode={mode}
                policies={policies}
                activeRun={activeRun}
                policyAdapterName={policyAdapterName}
                telemetry={telemetry}
                onTogglePolicy={handleTogglePolicy}
                onUpdateMaxRetries={handleUpdateMaxRetries}
                onResetPolicies={handleResetPolicies}
              />
            </div>
          </div>
        )}

        {activeTab === 'comparison' && (
          <ComparisonDashboard
            benchmark={benchmark}
            scenarios={scenarios}
            loading={benchmarkLoading}
            onRunBenchmark={handleRunBenchmark}
            onReplayInAssistant={handleReplayInAssistant}
          />
        )}

        {activeTab === 'history' && (
          <BookingsAndLogsView
            bookings={bookings}
            logs={logs}
            onResetState={handleResetState}
          />
        )}
      </main>

      <BookingApprovalModal
        approval={showModal ? pendingApproval : null}
        submitting={approvalSubmitting}
        onDecision={handleApprovalDecision}
        onDismiss={() => setShowModal(false)}
      />
    </div>
  );
}
export default App;
