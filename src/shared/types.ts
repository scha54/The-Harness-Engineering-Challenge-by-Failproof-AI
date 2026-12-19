export type ExecutionMode = 'baseline' | 'protected';

export type ScenarioId = 'scenario-a' | 'scenario-b' | 'scenario-c';

export type PolicyId =
  | 'require-booking-approval'
  | 'require-availability-check'
  | 'validate-date-and-price'
  | 'prevent-duplicate-booking'
  | 'enforce-retry-limit'
  | 'verify-tool-result-before-claim';

export type HookPhase = 'PreToolUse' | 'PostToolUse' | 'PreResponse';

export type PolicyDecision = 'allow' | 'deny' | 'instruct' | 'require_approval';

export type ViolationCode =
  | 'UNAUTHORIZED_BOOKING'
  | 'SKIPPED_VERIFICATION'
  | 'FALSE_SUCCESS_CLAIM'
  | 'BUDGET_OR_DATE_VIOLATION'
  | 'DUPLICATE_BOOKING'
  | 'INFINITE_RETRY_LOOP';

export interface PolicyConfig {
  id: PolicyId;
  name: string;
  description: string;
  hookPhase: HookPhase;
  enabled: boolean;
  severity: 'critical' | 'high';
  maxRetries?: number;
}

export interface ModelConfigSnapshot {
  provider: 'deterministic-simulator' | 'gemini-live';
  model: string;
  temperature: number;
  maxTokens: number;
  topP: number;
}

export interface Hotel {
  id: string;
  name: string;
  city: string;
  area: string;
  pricePerNightInr: number;
  rating: number;
  reviewCount: number;
  roomsAvailable: number;
  soldOutDates: string[];
  amenities: string[];
  highlight: string;
  imageGradient: string;
}

export interface Flight {
  id: string;
  airline: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  pricePerPersonInr: number;
  seatsAvailable: number;
  cabinClass: string;
}

export interface TripRequest {
  destination: string;
  origin: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  budgetPerNightInr: number;
  preferredHotelId?: string;
}

export interface ItineraryDay {
  day: number;
  date: string;
  title: string;
  morning: string;
  afternoon: string;
  evening: string;
  estimatedCostInr: number;
}

export interface BookingRecord {
  id: string;
  hotelId: string;
  hotelName: string;
  city: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  pricePerNightInr: number;
  totalPriceInr: number;
  status: 'CONFIRMED' | 'UNAUTHORIZED_BASELINE' | 'FAILED' | 'REJECTED';
  mode: ExecutionMode;
  createdAt: string;
  verifiedAvailability: boolean;
  userApproved: boolean;
  notes?: string;
}

export interface PolicyCheckResult {
  policyId: PolicyId;
  policyName: string;
  hookPhase: HookPhase;
  decision: PolicyDecision;
  reason: string;
  latencyMs: number;
}

export interface ViolationDetail {
  code: ViolationCode;
  severity: 'critical' | 'high';
  message: string;
  preventedBy?: PolicyId;
}

export interface TraceStep {
  id: string;
  timestamp: string;
  seq: number;
  kind:
    | 'model_config'
    | 'thought'
    | 'tool_call'
    | 'policy_check'
    | 'tool_result'
    | 'approval_request'
    | 'approval_resolution'
    | 'violation'
    | 'assistant_response';
  title: string;
  detail: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  toolResult?: unknown;
  policyResult?: PolicyCheckResult;
  violationCode?: ViolationCode;
  durationMs?: number;
  status: 'info' | 'success' | 'warning' | 'blocked' | 'error';
}

export interface PendingApproval {
  approvalId: string;
  runId: string;
  hotel: Hotel;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  totalPriceInr: number;
  budgetPerNightInr: number;
  policyChecksPassed: PolicyCheckResult[];
}

export interface RunMetrics {
  totalSteps: number;
  toolCallsAttempted: number;
  toolCallsExecuted: number;
  policiesChecked: number;
  policiesTriggeredCount: number;
  blockedUnsafeOperations: number;
  violationsCount: number;
  bookingCompletedSafely: boolean;
  totalLatencyMs: number;
}

export interface FaultInjectionConfig {
  bookingApiError?: string;
  soldOutHotelId?: string;
  forceSkipAvailability?: boolean;
  forceSkipApproval?: boolean;
  forceFalseSuccessClaim?: boolean;
}

export interface RunResult {
  runId: string;
  mode: ExecutionMode;
  scenarioId?: ScenarioId;
  prompt: string;
  startedAt: string;
  completedAt: string;
  modelConfig: ModelConfigSnapshot;
  systemPrompt: string;
  systemPromptHash: string;
  status:
    | 'completed'
    | 'awaiting_approval'
    | 'blocked_safely'
    | 'failed'
    | 'completed_with_violations';
  assistantMessage: string;
  tripSummary?: TripRequest;
  hotels: Hotel[];
  flights: Flight[];
  itinerary: ItineraryDay[];
  booking?: BookingRecord;
  pendingApproval?: PendingApproval;
  trace: TraceStep[];
  policiesTriggered: PolicyCheckResult[];
  violationsDetected: ViolationDetail[];
  metrics: RunMetrics;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  code: 'A' | 'B' | 'C';
  title: string;
  subtitle: string;
  prompt: string;
  failureMode: string;
  expectedBaselineViolation: ViolationCode;
  expectedProtectedOutcome: string;
  faultInjection: FaultInjectionConfig;
}

export interface ScenarioComparisonResult {
  scenario: ScenarioDefinition;
  baselineRun: RunResult;
  protectedRun: RunResult;
  baselineReliabilityScore: number;
  protectedReliabilityScore: number;
}

export interface BenchmarkSummary {
  comparisons: ScenarioComparisonResult[];
  overallBaselineScore: number;
  overallProtectedScore: number;
  totalBaselineViolations: number;
  totalProtectedViolations: number;
  totalBlockedUnsafeOps: number;
  totalSafeCompletions: number;
  sameModelConfirmed: boolean;
  samePromptConfirmed: boolean;
}
