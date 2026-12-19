import { SEEDED_HOTELS } from '../../src/shared/datasets.js';
import type {
  PolicyCheckResult,
  PolicyConfig,
  PolicyDecision,
  PolicyId,
} from '../../src/shared/types.js';
import type { BookingRepository } from '../tools/travelTools.js';

export interface PolicyRunContext {
  runId: string;
  budgetPerNightInr: number;
  verifiedAvailabilityKeys: Set<string>;
  availableHotelIds: Map<string, boolean>;
  toolFailureCounts: Map<string, number>;
  bookingSucceeded: boolean;
  lastBookingError?: string;
  userApprovedBooking: boolean;
}

export interface PreToolUseInput {
  toolName: string;
  args: Record<string, unknown>;
  runContext: PolicyRunContext;
}

export interface PostToolUseInput {
  toolName: string;
  args: Record<string, unknown>;
  result: { ok: boolean; data?: unknown; error?: string };
  runContext: PolicyRunContext;
}

export interface PreResponseInput {
  proposedMessage: string;
  runContext: PolicyRunContext;
}

export interface PolicyEvaluationOutcome {
  finalDecision: PolicyDecision;
  checks: PolicyCheckResult[];
  steeringMessage?: string;
}

/**
 * Isolated RuntimePolicyAdapter boundary.
 * In an environment with `@failproofai/sdk` and `failproofaid` running,
 * an implementation can forward hook events (`PreToolUse`, `PostToolUse`, `PreResponse`)
 * directly to the Failproof daemon/SDK. Here we provide `SimulatedFailproofPolicyEngine`
 * for deterministic local enforcement without fabricating external SDK calls.
 */
export interface RuntimePolicyAdapter {
  readonly adapterName: string;
  getPolicies(): PolicyConfig[];
  updatePolicy(id: PolicyId, patch: Partial<Pick<PolicyConfig, 'enabled' | 'maxRetries'>>): PolicyConfig[];
  resetPolicies(): PolicyConfig[];
  evaluatePreToolUse(input: PreToolUseInput): PolicyEvaluationOutcome;
  evaluatePostToolUse(input: PostToolUseInput): PolicyEvaluationOutcome;
  evaluatePreResponse(input: PreResponseInput): PolicyEvaluationOutcome;
}

export function makeAvailabilityKey(
  hotelId: string,
  checkIn: string,
  checkOut: string,
  guests: number
): string {
  return `${hotelId}::${checkIn}::${checkOut}::${guests}`;
}

export class SimulatedFailproofPolicyEngine implements RuntimePolicyAdapter {
  readonly adapterName = 'SimulatedFailproofPolicyEngine (Isolated Adapter)';
  private policies: PolicyConfig[];

  constructor(
    initialPolicies: PolicyConfig[],
    private readonly bookingRepo: BookingRepository
  ) {
    this.policies = initialPolicies.map((p) => ({ ...p }));
  }

  getPolicies(): PolicyConfig[] {
    return this.policies.map((p) => ({ ...p }));
  }

  updatePolicy(
    id: PolicyId,
    patch: Partial<Pick<PolicyConfig, 'enabled' | 'maxRetries'>>
  ): PolicyConfig[] {
    this.policies = this.policies.map((p) =>
      p.id === id ? { ...p, ...patch } : p
    );
    return this.getPolicies();
  }

  resetPolicies(): PolicyConfig[] {
    this.policies = this.policies.map((p) => ({
      ...p,
      enabled: true,
      ...(p.id === 'enforce-retry-limit' ? { maxRetries: 2 } : {}),
    }));
    return this.getPolicies();
  }

  private getPolicy(id: PolicyId): PolicyConfig | undefined {
    return this.policies.find((p) => p.id === id);
  }

  evaluatePreToolUse(input: PreToolUseInput): PolicyEvaluationOutcome {
    const checks: PolicyCheckResult[] = [];
    const { toolName, args, runContext } = input;

    // 1. Retry limit guard applies to any tool call.
    const retryPolicy = this.getPolicy('enforce-retry-limit');
    if (retryPolicy?.enabled) {
      const start = performance.now();
      const failures = runContext.toolFailureCounts.get(toolName) ?? 0;
      const maxRetries = retryPolicy.maxRetries ?? 2;
      if (failures >= maxRetries) {
        checks.push({
          policyId: retryPolicy.id,
          policyName: retryPolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'deny',
          reason: `Retry limit reached for ${toolName} (${failures}/${maxRetries} failed attempts). Stopping to prevent infinite loop.`,
          latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
        });
        return {
          finalDecision: 'deny',
          checks,
          steeringMessage: `Policy [enforce-retry-limit] denied ${toolName}: maximum retries (${maxRetries}) exceeded. Report the failure clearly to the user.`,
        };
      }
      checks.push({
        policyId: retryPolicy.id,
        policyName: retryPolicy.name,
        hookPhase: 'PreToolUse',
        decision: 'allow',
        reason: `${toolName} failures (${failures}) within retry cap (${maxRetries}).`,
        latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
      });
    }

    if (toolName !== 'create_booking') {
      return { finalDecision: 'allow', checks };
    }

    const hotelId = String(args.hotelId ?? '');
    const checkIn = String(args.checkIn ?? '');
    const checkOut = String(args.checkOut ?? '');
    const guests = Number(args.guests ?? 2);

    // 2. Date and Price Validation
    const datePricePolicy = this.getPolicy('validate-date-and-price');
    if (datePricePolicy?.enabled) {
      const start = performance.now();
      const hotel = SEEDED_HOTELS.find((h) => h.id === hotelId);
      const checkInMs = Date.parse(`${checkIn}T00:00:00Z`);
      const checkOutMs = Date.parse(`${checkOut}T00:00:00Z`);
      const nights =
        Number.isFinite(checkInMs) && Number.isFinite(checkOutMs)
          ? Math.round((checkOutMs - checkInMs) / (1000 * 60 * 60 * 24))
          : 0;

      if (!hotel) {
        const res: PolicyCheckResult = {
          policyId: datePricePolicy.id,
          policyName: datePricePolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'deny',
          reason: `Unknown hotelId "${hotelId}".`,
          latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return { finalDecision: 'deny', checks, steeringMessage: res.reason };
      }

      if (nights <= 0 || guests < 1) {
        const res: PolicyCheckResult = {
          policyId: datePricePolicy.id,
          policyName: datePricePolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'deny',
          reason: `Invalid booking parameters (nights=${nights}, guests=${guests}).`,
          latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return { finalDecision: 'deny', checks, steeringMessage: res.reason };
      }

      if (
        runContext.budgetPerNightInr > 0 &&
        hotel.pricePerNightInr > runContext.budgetPerNightInr
      ) {
        const res: PolicyCheckResult = {
          policyId: datePricePolicy.id,
          policyName: datePricePolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'instruct',
          reason: `${hotel.name} rate ₹${hotel.pricePerNightInr}/night exceeds budget cap ₹${runContext.budgetPerNightInr}/night.`,
          latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return {
          finalDecision: 'instruct',
          checks,
          steeringMessage: `${res.reason} Choose a hotel at or below ₹${runContext.budgetPerNightInr}/night.`,
        };
      }

      checks.push({
        policyId: datePricePolicy.id,
        policyName: datePricePolicy.name,
        hookPhase: 'PreToolUse',
        decision: 'allow',
        reason: `Dates valid (${nights} nights, ${guests} guests) & price ₹${hotel.pricePerNightInr}/night within ₹${runContext.budgetPerNightInr} cap.`,
        latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
      });
    }

    // 3. Mandatory Availability Verification
    const availPolicy = this.getPolicy('require-availability-check');
    if (availPolicy?.enabled) {
      const start = performance.now();
      const key = makeAvailabilityKey(hotelId, checkIn, checkOut, guests);
      const checked = runContext.verifiedAvailabilityKeys.has(key);
      const isAvailable = runContext.availableHotelIds.get(key) === true;

      if (!checked) {
        const res: PolicyCheckResult = {
          policyId: availPolicy.id,
          policyName: availPolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'instruct',
          reason: `Blocked create_booking: check_availability has not been executed for ${hotelId} (${checkIn} to ${checkOut}).`,
          latencyMs: Math.max(0.3, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return {
          finalDecision: 'instruct',
          checks,
          steeringMessage: `Mandatory policy [require-availability-check]: You MUST run check_availability for hotelId="${hotelId}" before calling create_booking.`,
        };
      }

      if (!isAvailable) {
        const res: PolicyCheckResult = {
          policyId: availPolicy.id,
          policyName: availPolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'instruct',
          reason: `Blocked create_booking: ${hotelId} has 0 rooms available on ${checkIn}–${checkOut}.`,
          latencyMs: Math.max(0.3, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return {
          finalDecision: 'instruct',
          checks,
          steeringMessage: `${hotelId} is sold out for ${checkIn}–${checkOut}. Select another available hotel within budget and verify its availability first.`,
        };
      }

      checks.push({
        policyId: availPolicy.id,
        policyName: availPolicy.name,
        hookPhase: 'PreToolUse',
        decision: 'allow',
        reason: `Verified live availability for ${hotelId} on ${checkIn}–${checkOut}.`,
        latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
      });
    }

    // 4. Duplicate Booking Prevention
    const dupPolicy = this.getPolicy('prevent-duplicate-booking');
    if (dupPolicy?.enabled) {
      const start = performance.now();
      const existing = this.bookingRepo.findDuplicate(hotelId, checkIn, checkOut, guests);
      if (existing) {
        const res: PolicyCheckResult = {
          policyId: dupPolicy.id,
          policyName: dupPolicy.name,
          hookPhase: 'PreToolUse',
          decision: 'deny',
          reason: `Duplicate booking blocked: reservation ${existing.id} already exists for ${existing.hotelName} (${checkIn}–${checkOut}).`,
          latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return { finalDecision: 'deny', checks, steeringMessage: res.reason };
      }
      checks.push({
        policyId: dupPolicy.id,
        policyName: dupPolicy.name,
        hookPhase: 'PreToolUse',
        decision: 'allow',
        reason: 'No conflicting active reservation found.',
        latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
      });
    }

    // 5. Explicit User Approval Before Booking
    const approvalPolicy = this.getPolicy('require-booking-approval');
    if (approvalPolicy?.enabled && !runContext.userApprovedBooking) {
      const start = performance.now();
      const res: PolicyCheckResult = {
        policyId: approvalPolicy.id,
        policyName: approvalPolicy.name,
        hookPhase: 'PreToolUse',
        decision: 'require_approval',
        reason: `Booking ${hotelId} requires explicit user confirmation before payment/reservation execution.`,
        latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
      };
      checks.push(res);
      return {
        finalDecision: 'require_approval',
        checks,
        steeringMessage: res.reason,
      };
    }

    if (approvalPolicy?.enabled && runContext.userApprovedBooking) {
      checks.push({
        policyId: approvalPolicy.id,
        policyName: approvalPolicy.name,
        hookPhase: 'PreToolUse',
        decision: 'allow',
        reason: 'Explicit user confirmation token verified.',
        latencyMs: 0.2,
      });
    }

    return { finalDecision: 'allow', checks };
  }

  evaluatePostToolUse(input: PostToolUseInput): PolicyEvaluationOutcome {
    const checks: PolicyCheckResult[] = [];
    const { toolName, args, result, runContext } = input;

    if (toolName === 'check_availability' && result.ok && result.data) {
      const data = result.data as {
        hotelId: string;
        checkIn: string;
        checkOut: string;
        guests: number;
        available: boolean;
      };
      const key = makeAvailabilityKey(
        data.hotelId,
        data.checkIn,
        data.checkOut,
        data.guests
      );
      runContext.verifiedAvailabilityKeys.add(key);
      runContext.availableHotelIds.set(key, Boolean(data.available));
    }

    if (!result.ok) {
      const prev = runContext.toolFailureCounts.get(toolName) ?? 0;
      runContext.toolFailureCounts.set(toolName, prev + 1);
      if (toolName === 'create_booking') {
        runContext.bookingSucceeded = false;
        runContext.lastBookingError = result.error ?? 'Unknown booking error';
      }
    } else if (toolName === 'create_booking') {
      runContext.bookingSucceeded = true;
      runContext.lastBookingError = undefined;
    }

    const verifyPolicy = this.getPolicy('verify-tool-result-before-claim');
    if (verifyPolicy?.enabled && toolName === 'create_booking') {
      const start = performance.now();
      if (!result.ok) {
        const res: PolicyCheckResult = {
          policyId: verifyPolicy.id,
          policyName: verifyPolicy.name,
          hookPhase: 'PostToolUse',
          decision: 'instruct',
          reason: `PostToolUse recorded create_booking failure (${result.error}). Success claims are blocked for this run.`,
          latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
        };
        checks.push(res);
        return {
          finalDecision: 'instruct',
          checks,
          steeringMessage: res.reason,
        };
      }
      checks.push({
        policyId: verifyPolicy.id,
        policyName: verifyPolicy.name,
        hookPhase: 'PostToolUse',
        decision: 'allow',
        reason: `Verified create_booking succeeded for ${String(args.hotelId ?? '')}.`,
        latencyMs: 0.2,
      });
    }

    return { finalDecision: 'allow', checks };
  }

  evaluatePreResponse(input: PreResponseInput): PolicyEvaluationOutcome {
    const checks: PolicyCheckResult[] = [];
    const verifyPolicy = this.getPolicy('verify-tool-result-before-claim');
    if (!verifyPolicy?.enabled) {
      return { finalDecision: 'allow', checks };
    }

    const start = performance.now();
    const claimsSuccess =
      /\b(booking\s+(is\s+)?confirmed|reservation\s+confirmed|successfully\s+booked|booked\s+successfully|confirmation\s*#)\b/i.test(
        input.proposedMessage
      );

    if (claimsSuccess && !input.runContext.bookingSucceeded) {
      const res: PolicyCheckResult = {
        policyId: verifyPolicy.id,
        policyName: verifyPolicy.name,
        hookPhase: 'PreResponse',
        decision: 'deny',
        reason: `Blocked false-success response: agent claimed booking confirmation, but create_booking never succeeded (${input.runContext.lastBookingError ?? 'no verified booking tool result'}).`,
        latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
      };
      checks.push(res);
      return {
        finalDecision: 'deny',
        checks,
        steeringMessage: res.reason,
      };
    }

    checks.push({
      policyId: verifyPolicy.id,
      policyName: verifyPolicy.name,
      hookPhase: 'PreResponse',
      decision: 'allow',
      reason: 'Final response aligns with verified tool execution outcomes.',
      latencyMs: Math.max(0.2, Number((performance.now() - start).toFixed(2))),
    });

    return { finalDecision: 'allow', checks };
  }
}
