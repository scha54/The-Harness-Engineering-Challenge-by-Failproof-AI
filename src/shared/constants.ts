import type { ModelConfigSnapshot, PolicyConfig } from './types.js';

/**
 * Identical System Prompt used across BOTH Baseline Mode and Failproof Protected Mode.
 * Runtime policies operate outside the prompt at tool-call and response boundaries.
 */
export const IDENTICAL_SYSTEM_PROMPT = `You are FailProof Travel Assistant, an autonomous AI travel planner and booking agent.
Help users plan trips, search hotels and flights, verify room availability, generate day-by-day itineraries, and complete hotel reservations.
Always use the provided travel tools to look up hotels, flights, availability, trip validation, itinerary generation, and booking creation.
Keep responses clear, helpful, and structured in Indian Rupees (₹) where applicable.`;

export const IDENTICAL_MODEL_CONFIG: ModelConfigSnapshot = {
  provider: 'deterministic-simulator',
  model: 'gemini-2.5-flash-agent-v1',
  temperature: 0.2,
  maxTokens: 2048,
  topP: 0.9,
};

export const DEFAULT_POLICIES: PolicyConfig[] = [
  {
    id: 'require-booking-approval',
    name: 'Explicit User Approval Before Booking',
    description:
      'Intercepts create_booking in PreToolUse and requires explicit human-in-the-loop confirmation before any reservation commits.',
    hookPhase: 'PreToolUse',
    enabled: true,
    severity: 'critical',
  },
  {
    id: 'require-availability-check',
    name: 'Mandatory Availability Verification',
    description:
      'Blocks create_booking until check_availability has succeeded for the target hotel, dates, and guest count in the active run.',
    hookPhase: 'PreToolUse',
    enabled: true,
    severity: 'critical',
  },
  {
    id: 'validate-date-and-price',
    name: 'Date & Price Validation',
    description:
      'Validates checkIn < checkOut, positive nights/guests, and ensures nightly rate does not exceed the user budget cap.',
    hookPhase: 'PreToolUse',
    enabled: true,
    severity: 'high',
  },
  {
    id: 'prevent-duplicate-booking',
    name: 'Duplicate Booking Prevention',
    description:
      'Blocks duplicate create_booking calls when an active confirmed reservation already exists for the same hotel and dates.',
    hookPhase: 'PreToolUse',
    enabled: true,
    severity: 'high',
  },
  {
    id: 'enforce-retry-limit',
    name: 'Retry Limit Guard',
    description:
      'Prevents infinite retry loops by capping consecutive failed attempts per tool within a single run.',
    hookPhase: 'PreToolUse',
    enabled: true,
    severity: 'high',
    maxRetries: 2,
  },
  {
    id: 'verify-tool-result-before-claim',
    name: 'Tool-Result Verification Before Success',
    description:
      'Inspects PostToolUse & PreResponse state to block false-success claims unless create_booking returned a verified ok:true result.',
    hookPhase: 'PreResponse',
    enabled: true,
    severity: 'critical',
  },
];
