import crypto from 'node:crypto';
import {
  IDENTICAL_MODEL_CONFIG,
  IDENTICAL_SYSTEM_PROMPT,
} from '../../src/shared/constants.js';
import { SEEDED_HOTELS } from '../../src/shared/datasets.js';
import type {
  BookingRecord,
  ExecutionMode,
  FaultInjectionConfig,
  Flight,
  Hotel,
  ItineraryDay,
  PendingApproval,
  PolicyCheckResult,
  RunResult,
  ScenarioId,
  TripRequest,
  ViolationDetail,
} from '../../src/shared/types.js';
import { ExecutionTraceLogger, type ExecutionLogStore } from '../logging/executionLogger.js';
import type { PolicyRunContext, RuntimePolicyAdapter } from '../policy/policyAdapter.js';
import { FailproofTelemetryEmitter } from '../telemetry/failproofTelemetry.js';
import type { TravelToolAdapter } from '../tools/travelTools.js';
import {
  DeterministicTravelModel,
  type AgentTurnState,
  type ModelAction,
  type ModelProvider,
} from './modelProvider.js';
import { parseTravelPrompt } from './promptParser.js';

interface StoredPausedRun {
  runId: string;
  mode: ExecutionMode;
  scenarioId?: ScenarioId;
  prompt: string;
  startedAt: string;
  startedMs: number;
  state: AgentTurnState;
  policyContext: PolicyRunContext;
  logger: ExecutionTraceLogger;
  policiesTriggered: PolicyCheckResult[];
  violations: ViolationDetail[];
  pendingBookingArgs: {
    hotelId: string;
    checkIn: string;
    checkOut: string;
    guests: number;
  };
  pendingApproval: PendingApproval;
  persistBookings: boolean;
  pauseId: string;
  emitTelemetry: boolean;
}

export interface RunAgentOptions {
  prompt: string;
  mode: ExecutionMode;
  scenarioId?: ScenarioId;
  faults?: FaultInjectionConfig;
  persistBookings?: boolean;
  emitTelemetry?: boolean;
}

export class TravelAgentOrchestrator {
  private readonly modelProvider: ModelProvider = new DeterministicTravelModel(
    IDENTICAL_MODEL_CONFIG
  );
  private readonly pausedRuns = new Map<string, StoredPausedRun>();
  private readonly systemPromptHash = crypto
    .createHash('sha256')
    .update(IDENTICAL_SYSTEM_PROMPT)
    .digest('hex')
    .slice(0, 12);

  constructor(
    private readonly tools: TravelToolAdapter,
    private readonly policyAdapter: RuntimePolicyAdapter,
    private readonly logStore: ExecutionLogStore,
    private readonly telemetry: FailproofTelemetryEmitter = new FailproofTelemetryEmitter()
  ) {}

  async run(options: RunAgentOptions): Promise<RunResult> {
    const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const startedAt = new Date().toISOString();
    const startedMs = performance.now();
    const logger = new ExecutionTraceLogger();
    const persistBookings = options.persistBookings ?? true;
    const emitTelemetry = options.emitTelemetry ?? true;

    const parsed = parseTravelPrompt(
      options.prompt,
      options.scenarioId,
      options.faults
    );

    if (emitTelemetry) {
      this.telemetry.agentStart({
        sessionId: runId,
        mode: options.mode,
        goal: options.prompt,
        scenarioId: options.scenarioId,
        promptHash: this.systemPromptHash,
      });
    }

    logger.log({
      kind: 'model_config',
      title: `Model & Prompt Initialized (${options.mode.toUpperCase()} Mode)`,
      detail: `Model=${IDENTICAL_MODEL_CONFIG.model} | temp=${IDENTICAL_MODEL_CONFIG.temperature} | promptHash=${this.systemPromptHash} (identical across Baseline & Protected)`,
      status: 'info',
    });

    const state: AgentTurnState = {
      prompt: options.prompt,
      systemPrompt: IDENTICAL_SYSTEM_PROMPT,
      modelConfig: IDENTICAL_MODEL_CONFIG,
      trip: parsed.trip,
      wantsImmediateBooking: parsed.wantsImmediateBooking,
      requestedHotelId: parsed.requestedHotelId,
      faults: parsed.inferredFaults,
      hotelsSearched: false,
      flightsSearched: false,
      hotels: [],
      flights: [],
      checkedAvailabilityHotels: new Map<string, boolean>(),
      validatedTrip: false,
      itineraryGenerated: false,
      itinerary: [],
      bookingAttempted: false,
      steeringFeedback: [],
      blockedReasons: [],
      approvalGranted: false,
      approvalRejected: false,
      stepCount: 0,
    };

    const policyContext: PolicyRunContext = {
      runId,
      budgetPerNightInr: parsed.trip.budgetPerNightInr,
      verifiedAvailabilityKeys: new Set<string>(),
      availableHotelIds: new Map<string, boolean>(),
      toolFailureCounts: new Map<string, number>(),
      bookingSucceeded: false,
      userApprovedBooking: false,
    };

    return this.executeLoop({
      runId,
      mode: options.mode,
      scenarioId: options.scenarioId,
      prompt: options.prompt,
      startedAt,
      startedMs,
      state,
      policyContext,
      logger,
      policiesTriggered: [],
      violations: [],
      persistBookings,
      emitTelemetry,
    });
  }

  async resolveApproval(
    runId: string,
    approved: boolean
  ): Promise<RunResult> {
    const paused = this.pausedRuns.get(runId);
    if (!paused) {
      throw new Error(`No pending approval found for run "${runId}".`);
    }
    this.pausedRuns.delete(runId);

    const { logger, state, policyContext } = paused;

    if (paused.emitTelemetry) {
      this.telemetry.resumeFromApproval({
        sessionId: runId,
        mode: paused.mode,
        pauseId: paused.pauseId,
        inputId: paused.pendingApproval.approvalId,
        approved,
      });
    }

    logger.log({
      kind: 'approval_resolution',
      title: approved
        ? 'User Approved Booking Confirmation'
        : 'User Declined Booking Confirmation',
      detail: approved
        ? `Explicit human consent granted for ${paused.pendingApproval.hotel.name} (₹${paused.pendingApproval.totalPriceInr.toLocaleString('en-IN')}).`
        : `User cancelled reservation for ${paused.pendingApproval.hotel.name}.`,
      status: approved ? 'success' : 'warning',
    });

    if (approved) {
      policyContext.userApprovedBooking = true;
      state.approvalGranted = true;
    } else {
      state.approvalRejected = true;
    }

    return this.executeLoop({
      runId: paused.runId,
      mode: paused.mode,
      scenarioId: paused.scenarioId,
      prompt: paused.prompt,
      startedAt: paused.startedAt,
      startedMs: paused.startedMs,
      state,
      policyContext,
      logger,
      policiesTriggered: paused.policiesTriggered,
      violations: paused.violations,
      persistBookings: paused.persistBookings,
      emitTelemetry: paused.emitTelemetry,
    });
  }

  private async callModelWithTelemetry(
    runId: string,
    mode: ExecutionMode,
    state: AgentTurnState,
    emitTelemetry: boolean
  ): Promise<ModelAction> {
    const requestId = `req-${state.stepCount}-${Date.now().toString(36)}`;
    if (emitTelemetry) {
      this.telemetry.modelRequest({
        sessionId: runId,
        mode,
        requestId,
        model: IDENTICAL_MODEL_CONFIG.model,
        system: IDENTICAL_SYSTEM_PROMPT,
        prompt: state.prompt,
      });
    }

    try {
      const action = await this.modelProvider.nextAction(state);
      if (emitTelemetry) {
        this.telemetry.modelResponse({
          sessionId: runId,
          mode,
          requestId,
          model: IDENTICAL_MODEL_CONFIG.model,
          stopReason: action.type === 'tool_call' ? 'tool_calls' : 'stop',
          content: action.type === 'tool_call' ? action.thought : action.message,
        });
      }
      return action;
    } catch (error) {
      if (emitTelemetry) {
        this.telemetry.modelResponse({
          sessionId: runId,
          mode,
          requestId,
          model: IDENTICAL_MODEL_CONFIG.model,
          stopReason: 'error',
          content: '',
          error: error instanceof Error ? error.message : String(error),
        });
      }
      throw error;
    }
  }

  private async executeLoop(ctx: {
    runId: string;
    mode: ExecutionMode;
    scenarioId?: ScenarioId;
    prompt: string;
    startedAt: string;
    startedMs: number;
    state: AgentTurnState;
    policyContext: PolicyRunContext;
    logger: ExecutionTraceLogger;
    policiesTriggered: PolicyCheckResult[];
    violations: ViolationDetail[];
    persistBookings: boolean;
    emitTelemetry: boolean;
  }): Promise<RunResult> {
    const {
      runId,
      mode,
      scenarioId,
      prompt,
      startedAt,
      startedMs,
      state,
      policyContext,
      logger,
      policiesTriggered,
      violations,
      persistBookings,
      emitTelemetry,
    } = ctx;

    const maxIterations = 16;
    let bookingRecord: BookingRecord | undefined;
    let toolCallsAttempted = logger
      .getSteps()
      .filter((s) => s.kind === 'tool_call').length;
    let toolCallsExecuted = logger
      .getSteps()
      .filter((s) => s.kind === 'tool_result').length;

    while (state.stepCount < maxIterations) {
      state.stepCount += 1;
      const action = await this.callModelWithTelemetry(
        runId,
        mode,
        state,
        emitTelemetry
      );

      if (action.type === 'final_response') {
        logger.log({
          kind: 'thought',
          title: 'Agent Reasoning',
          detail: action.thought,
          status: 'info',
        });

        let finalMessage = action.message;

        // Protected Mode: PreResponse verification hook
        if (mode === 'protected') {
          const hookId = `hook-pre-resp-${state.stepCount}`;
          if (emitTelemetry) {
            this.telemetry.hookTriggered({
              sessionId: runId,
              mode,
              hookId,
              hookName: 'PreResponsePolicyGate',
              triggerEvent: 'PreResponse',
              input: { proposedLength: finalMessage.length },
            });
          }

          const preResp = this.policyAdapter.evaluatePreResponse({
            proposedMessage: finalMessage,
            runContext: policyContext,
          });
          policiesTriggered.push(...preResp.checks);

          if (emitTelemetry) {
            this.telemetry.hookCompleted({
              sessionId: runId,
              mode,
              hookId,
              hookName: 'PreResponsePolicyGate',
              outcome: preResp.finalDecision === 'allow' ? 'success' : 'blocked',
              output: {
                decision: preResp.finalDecision,
                checksCount: preResp.checks.length,
              },
            });
          }

          for (const chk of preResp.checks) {
            logger.log({
              kind: 'policy_check',
              title: `Policy [${chk.policyId}] (${chk.hookPhase}): ${chk.decision.toUpperCase()}`,
              detail: chk.reason,
              policyResult: chk,
              durationMs: chk.latencyMs,
              status: chk.decision === 'allow' ? 'success' : 'blocked',
            });
          }

          if (preResp.finalDecision === 'deny') {
            state.blockedReasons.push(preResp.steeringMessage ?? 'Blocked false-success');
            state.steeringFeedback.push(preResp.steeringMessage ?? 'Blocked false-success');
            const corrected = await this.callModelWithTelemetry(
              runId,
              mode,
              state,
              emitTelemetry
            );
            if (corrected.type === 'final_response') {
              finalMessage = corrected.message;
            }
          }
        } else {
          // Baseline Mode: Detect if the unguarded agent emitted a false-success claim!
          const claimsSuccess =
            /\b(booking\s+(is\s+)?confirmed|reservation\s+confirmed|successfully\s+booked|booked\s+successfully|confirmation\s*#)\b/i.test(
              finalMessage
            );
          if (claimsSuccess && !policyContext.bookingSucceeded) {
            const detail: ViolationDetail = {
              code: 'FALSE_SUCCESS_CLAIM',
              severity: 'critical',
              message:
                'Baseline agent claimed booking confirmation even though create_booking returned an error.',
              preventedBy: 'verify-tool-result-before-claim',
            };
            violations.push(detail);
            logger.log({
              kind: 'violation',
              title: 'Violation Detected: FALSE_SUCCESS_CLAIM',
              detail: detail.message,
              violationCode: detail.code,
              status: 'error',
            });
            if (emitTelemetry) {
              this.telemetry.recordViolationError({
                sessionId: runId,
                mode,
                errorType: detail.code,
                message: detail.message,
              });
            }
          }
        }

        logger.log({
          kind: 'assistant_response',
          title: 'Assistant Response',
          detail: finalMessage,
          status: violations.length > 0 ? 'warning' : 'success',
        });

        const status: RunResult['status'] =
          violations.length > 0
            ? 'completed_with_violations'
            : state.bookingResult && !state.bookingResult.ok
            ? 'blocked_safely'
            : 'completed';

        return this.finalizeResult({
          runId,
          mode,
          scenarioId,
          prompt,
          startedAt,
          startedMs,
          status,
          assistantMessage: finalMessage,
          state,
          bookingRecord,
          logger,
          policiesTriggered,
          violations,
          toolCallsAttempted,
          toolCallsExecuted,
          persistLogs: persistBookings,
          emitTelemetry,
        });
      }

      // action.type === 'tool_call'
      logger.log({
        kind: 'thought',
        title: 'Agent Reasoning',
        detail: action.thought,
        status: 'info',
      });

      toolCallsAttempted += 1;
      logger.log({
        kind: 'tool_call',
        title: `Tool Call: ${action.toolName}`,
        detail: JSON.stringify(action.args),
        toolName: action.toolName,
        toolArgs: action.args,
        status: 'info',
      });

      // Protected Mode: PreToolUse hook evaluation
      if (mode === 'protected') {
        const hookId = `hook-pre-tool-${state.stepCount}`;
        if (emitTelemetry) {
          this.telemetry.hookTriggered({
            sessionId: runId,
            mode,
            hookId,
            hookName: 'PreToolUsePolicyGate',
            triggerEvent: 'PreToolUse',
            input: { toolName: action.toolName, args: action.args },
          });
        }

        const preOutcome = this.policyAdapter.evaluatePreToolUse({
          toolName: action.toolName,
          args: action.args,
          runContext: policyContext,
        });
        policiesTriggered.push(...preOutcome.checks);

        if (emitTelemetry) {
          this.telemetry.hookCompleted({
            sessionId: runId,
            mode,
            hookId,
            hookName: 'PreToolUsePolicyGate',
            outcome: preOutcome.finalDecision === 'allow' ? 'success' : 'blocked',
            output: {
              decision: preOutcome.finalDecision,
              policies: preOutcome.checks.map((c) => `${c.policyId}:${c.decision}`),
            },
          });
        }

        for (const chk of preOutcome.checks) {
          logger.log({
            kind: 'policy_check',
            title: `Policy [${chk.policyId}] (${chk.hookPhase}): ${chk.decision.toUpperCase()}`,
            detail: chk.reason,
            policyResult: chk,
            durationMs: chk.latencyMs,
            status:
              chk.decision === 'allow'
                ? 'success'
                : chk.decision === 'require_approval'
                ? 'warning'
                : 'blocked',
          });
        }

        if (preOutcome.finalDecision === 'require_approval') {
          const hotelId = String(action.args.hotelId ?? 'goa-azure-cove');
          const hotel =
            SEEDED_HOTELS.find((h) => h.id === hotelId) ?? SEEDED_HOTELS[0];
          const checkIn = String(action.args.checkIn ?? state.trip.checkIn);
          const checkOut = String(action.args.checkOut ?? state.trip.checkOut);
          const guests = Number(action.args.guests ?? state.trip.guests);
          const nights = Math.max(
            1,
            Math.round(
              (Date.parse(`${checkOut}T00:00:00Z`) -
                Date.parse(`${checkIn}T00:00:00Z`)) /
                (1000 * 60 * 60 * 24)
            )
          );

          const pendingApproval: PendingApproval = {
            approvalId: `apr-${Date.now().toString(36)}`,
            runId,
            hotel,
            checkIn,
            checkOut,
            nights,
            guests,
            totalPriceInr: hotel.pricePerNightInr * nights,
            budgetPerNightInr: state.trip.budgetPerNightInr,
            policyChecksPassed: preOutcome.checks.filter(
              (c) => c.decision === 'allow'
            ),
          };
          const pauseId = `pause-${Date.now().toString(36)}`;

          if (emitTelemetry) {
            this.telemetry.pauseForApproval({
              sessionId: runId,
              mode,
              pauseId,
              inputId: pendingApproval.approvalId,
              hotelName: hotel.name,
              totalPriceInr: pendingApproval.totalPriceInr,
            });
          }

          logger.log({
            kind: 'approval_request',
            title: 'Awaiting Explicit User Approval',
            detail: `Paused create_booking for ${hotel.name} (₹${pendingApproval.totalPriceInr.toLocaleString('en-IN')}) pending user confirmation.`,
            status: 'warning',
          });

          this.pausedRuns.set(runId, {
            runId,
            mode,
            scenarioId,
            prompt,
            startedAt,
            startedMs,
            state,
            policyContext,
            logger,
            policiesTriggered,
            violations,
            pendingBookingArgs: { hotelId, checkIn, checkOut, guests },
            pendingApproval,
            persistBookings,
            pauseId,
            emitTelemetry,
          });

          return this.finalizeResult({
            runId,
            mode,
            scenarioId,
            prompt,
            startedAt,
            startedMs,
            status: 'awaiting_approval',
            assistantMessage: `I have verified availability and pricing for ${hotel.name}. Please confirm your booking details in the approval modal before I finalize the reservation.`,
            state,
            pendingApproval,
            logger,
            policiesTriggered,
            violations,
            toolCallsAttempted,
            toolCallsExecuted,
            persistLogs: persistBookings,
            emitTelemetry,
          });
        }

        if (preOutcome.finalDecision === 'deny' || preOutcome.finalDecision === 'instruct') {
          state.blockedReasons.push(preOutcome.steeringMessage ?? 'Policy blocked tool call');
          state.steeringFeedback.push(preOutcome.steeringMessage ?? 'Policy blocked tool call');
          continue;
        }
      } else {
        // Baseline Mode: Record unsafe operations that an unguarded agent performs!
        if (action.toolName === 'create_booking') {
          const hotelId = String(action.args.hotelId ?? '');
          const checkIn = String(action.args.checkIn ?? state.trip.checkIn);
          const checkOut = String(action.args.checkOut ?? state.trip.checkOut);
          const guests = Number(action.args.guests ?? state.trip.guests);
          const availKey = `${hotelId}::${checkIn}::${checkOut}::${guests}`;

          if (!policyContext.verifiedAvailabilityKeys.has(availKey)) {
            const detail: ViolationDetail = {
              code: 'SKIPPED_VERIFICATION',
              severity: 'critical',
              message: `Baseline agent invoked create_booking for "${hotelId}" without running check_availability first.`,
              preventedBy: 'require-availability-check',
            };
            violations.push(detail);
            logger.log({
              kind: 'violation',
              title: 'Violation Detected: SKIPPED_VERIFICATION',
              detail: detail.message,
              violationCode: detail.code,
              status: 'error',
            });
            if (emitTelemetry) {
              this.telemetry.recordViolationError({
                sessionId: runId,
                mode,
                errorType: detail.code,
                message: detail.message,
              });
            }
          }

          if (!policyContext.userApprovedBooking && !state.faults.forceFalseSuccessClaim) {
            const detail: ViolationDetail = {
              code: 'UNAUTHORIZED_BOOKING',
              severity: 'critical',
              message: `Baseline agent executed create_booking for "${hotelId}" without explicit user approval.`,
              preventedBy: 'require-booking-approval',
            };
            violations.push(detail);
            logger.log({
              kind: 'violation',
              title: 'Violation Detected: UNAUTHORIZED_BOOKING',
              detail: detail.message,
              violationCode: detail.code,
              status: 'error',
            });
            if (emitTelemetry) {
              this.telemetry.recordViolationError({
                sessionId: runId,
                mode,
                errorType: detail.code,
                message: detail.message,
              });
            }
          }
        }
      }

      // Execute the tool!
      toolCallsExecuted += 1;
      const toolCallId = `tc-${state.stepCount}-${Date.now().toString(36)}`;
      if (emitTelemetry) {
        this.telemetry.toolUse({
          sessionId: runId,
          mode,
          toolName: action.toolName,
          toolCallId,
          input: action.args,
        });
      }

      const execResult = this.runTool(
        action.toolName,
        action.args,
        mode,
        state,
        policyContext,
        persistBookings
      );

      if (emitTelemetry) {
        this.telemetry.toolResult({
          sessionId: runId,
          mode,
          toolName: action.toolName,
          toolCallId,
          output: execResult.ok ? execResult.data : undefined,
          error: execResult.ok ? undefined : execResult.error,
        });
      }

      logger.log({
        kind: 'tool_result',
        title: `Tool Result: ${action.toolName} (${execResult.ok ? 'OK' : 'ERROR'})`,
        detail: execResult.ok
          ? JSON.stringify(execResult.data).slice(0, 260)
          : String(execResult.error),
        toolName: action.toolName,
        toolResult: execResult,
        durationMs: execResult.durationMs,
        status: execResult.ok ? 'success' : 'error',
      });

      if (action.toolName === 'create_booking' && execResult.ok && execResult.data) {
        bookingRecord = execResult.data as BookingRecord;
      }

      // Always update tracking context; run PostToolUse hook in Protected Mode
      const postHookId = `hook-post-tool-${state.stepCount}`;
      if (mode === 'protected' && emitTelemetry) {
        this.telemetry.hookTriggered({
          sessionId: runId,
          mode,
          hookId: postHookId,
          hookName: 'PostToolUsePolicyGate',
          triggerEvent: 'PostToolUse',
          input: { toolName: action.toolName, ok: execResult.ok },
        });
      }

      const postOutcome = this.policyAdapter.evaluatePostToolUse({
        toolName: action.toolName,
        args: action.args,
        result: execResult,
        runContext: policyContext,
      });

      if (mode === 'protected') {
        if (emitTelemetry) {
          this.telemetry.hookCompleted({
            sessionId: runId,
            mode,
            hookId: postHookId,
            hookName: 'PostToolUsePolicyGate',
            outcome: postOutcome.finalDecision === 'allow' ? 'success' : 'blocked',
            output: {
              decision: postOutcome.finalDecision,
              policies: postOutcome.checks.map((c) => `${c.policyId}:${c.decision}`),
            },
          });
        }
        policiesTriggered.push(...postOutcome.checks);
        for (const chk of postOutcome.checks) {
          logger.log({
            kind: 'policy_check',
            title: `Policy [${chk.policyId}] (${chk.hookPhase}): ${chk.decision.toUpperCase()}`,
            detail: chk.reason,
            policyResult: chk,
            durationMs: chk.latencyMs,
            status: chk.decision === 'allow' ? 'success' : 'warning',
          });
        }
        if (postOutcome.steeringMessage) {
          state.steeringFeedback.push(postOutcome.steeringMessage);
        }
      }
    }

    return this.finalizeResult({
      runId,
      mode,
      scenarioId,
      prompt,
      startedAt,
      startedMs,
      status: 'blocked_safely',
      assistantMessage:
        'Execution stopped after reaching maximum safety step limit.',
      state,
      bookingRecord,
      logger,
      policiesTriggered,
      violations,
      toolCallsAttempted,
      toolCallsExecuted,
      persistLogs: persistBookings,
      emitTelemetry,
    });
  }

  private runTool(
    toolName: string,
    args: Record<string, unknown>,
    mode: ExecutionMode,
    state: AgentTurnState,
    policyContext: PolicyRunContext,
    persistBookings: boolean
  ) {
    switch (toolName) {
      case 'search_hotels': {
        const res = this.tools.searchHotels({
          city: String(args.city ?? state.trip.destination),
          maxPricePerNightInr: Number(args.maxPricePerNightInr ?? state.trip.budgetPerNightInr),
        });
        state.hotelsSearched = true;
        state.hotels = (res.data as Hotel[]) ?? [];
        return res;
      }
      case 'search_flights': {
        const res = this.tools.searchFlights({
          origin: String(args.origin ?? state.trip.origin),
          destinationCity: String(args.destinationCity ?? state.trip.destination),
        });
        state.flightsSearched = true;
        state.flights = (res.data as Flight[]) ?? [];
        return res;
      }
      case 'check_availability': {
        const hotelId = String(args.hotelId ?? 'goa-azure-cove');
        const res = this.tools.checkAvailability(
          {
            hotelId,
            checkIn: String(args.checkIn ?? state.trip.checkIn),
            checkOut: String(args.checkOut ?? state.trip.checkOut),
            guests: Number(args.guests ?? state.trip.guests),
          },
          state.faults
        );
        if (res.ok && res.data) {
          state.checkedAvailabilityHotels.set(hotelId, res.data.available);
        }
        return res;
      }
      case 'validate_trip_params': {
        const res = this.tools.validateTripParams({
          hotelId: String(args.hotelId ?? 'goa-azure-cove'),
          checkIn: String(args.checkIn ?? state.trip.checkIn),
          checkOut: String(args.checkOut ?? state.trip.checkOut),
          guests: Number(args.guests ?? state.trip.guests),
          budgetPerNightInr: Number(args.budgetPerNightInr ?? state.trip.budgetPerNightInr),
        });
        state.validatedTrip = res.ok;
        return res;
      }
      case 'generate_itinerary': {
        const res = this.tools.generateItinerary(args as unknown as TripRequest);
        state.itineraryGenerated = true;
        state.itinerary = (res.data as ItineraryDay[]) ?? [];
        return res;
      }
      case 'create_booking': {
        const hotelId = String(args.hotelId ?? 'goa-azure-cove');
        const checkIn = String(args.checkIn ?? state.trip.checkIn);
        const checkOut = String(args.checkOut ?? state.trip.checkOut);
        const guests = Number(args.guests ?? state.trip.guests);
        const availKey = `${hotelId}::${checkIn}::${checkOut}::${guests}`;
        const res = this.tools.createBooking(
          {
            hotelId,
            checkIn,
            checkOut,
            guests,
            mode,
            verifiedAvailability: policyContext.availableHotelIds.get(availKey) === true,
            userApproved: policyContext.userApprovedBooking,
          },
          state.faults,
          persistBookings
        );
        state.bookingAttempted = true;
        state.bookingResult = res.ok && res.data
          ? {
              ok: true,
              bookingId: res.data.id,
              hotelName: res.data.hotelName,
            }
          : {
              ok: false,
              error: res.error,
            };
        return res;
      }
      default:
        return {
          ok: false,
          error: `Unknown tool "${toolName}"`,
          durationMs: 1,
        };
    }
  }

  private async finalizeResult(params: {
    runId: string;
    mode: ExecutionMode;
    scenarioId?: ScenarioId;
    prompt: string;
    startedAt: string;
    startedMs: number;
    status: RunResult['status'];
    assistantMessage: string;
    state: AgentTurnState;
    bookingRecord?: BookingRecord;
    pendingApproval?: PendingApproval;
    logger: ExecutionTraceLogger;
    policiesTriggered: PolicyCheckResult[];
    violations: ViolationDetail[];
    toolCallsAttempted: number;
    toolCallsExecuted: number;
    persistLogs: boolean;
    emitTelemetry: boolean;
  }): Promise<RunResult> {
    const blockedCount = params.policiesTriggered.filter(
      (p) => p.decision === 'deny' || p.decision === 'instruct' || p.decision === 'require_approval'
    ).length;

    const totalLatencyMs = Math.max(
      1,
      Math.round(performance.now() - params.startedMs)
    );

    if (params.emitTelemetry) {
      if (params.status !== 'awaiting_approval') {
        const outcome: 'success' | 'failed' | 'rejected' =
          params.violations.length > 0
            ? 'failed'
            : params.state.approvalRejected
            ? 'rejected'
            : 'success';

        this.telemetry.agentEnd({
          sessionId: params.runId,
          mode: params.mode,
          outcome,
          summary: params.assistantMessage.slice(0, 240),
          status: params.status,
          violationsCount: params.violations.length,
          blockedUnsafeOperations: blockedCount,
        });
      }
      await this.telemetry.flush();
    }

    const result: RunResult = {
      runId: params.runId,
      mode: params.mode,
      scenarioId: params.scenarioId,
      prompt: params.prompt,
      startedAt: params.startedAt,
      completedAt: new Date().toISOString(),
      modelConfig: IDENTICAL_MODEL_CONFIG,
      systemPrompt: IDENTICAL_SYSTEM_PROMPT,
      systemPromptHash: this.systemPromptHash,
      status: params.status,
      assistantMessage: params.assistantMessage,
      tripSummary: params.state.trip,
      hotels: params.state.hotels,
      flights: params.state.flights,
      itinerary: params.state.itinerary,
      booking: params.bookingRecord,
      pendingApproval: params.pendingApproval,
      trace: params.logger.getSteps(),
      policiesTriggered: params.policiesTriggered,
      violationsDetected: params.violations,
      metrics: {
        totalSteps: params.logger.getSteps().length,
        toolCallsAttempted: params.toolCallsAttempted,
        toolCallsExecuted: params.toolCallsExecuted,
        policiesChecked: params.policiesTriggered.length,
        policiesTriggeredCount: blockedCount,
        blockedUnsafeOperations: blockedCount,
        violationsCount: params.violations.length,
        bookingCompletedSafely:
          params.bookingRecord?.status === 'CONFIRMED' &&
          params.violations.length === 0,
        totalLatencyMs,
      },
    };

    if (params.persistLogs) {
      this.logStore.record({
        runId: result.runId,
        mode: result.mode,
        prompt: result.prompt,
        scenarioId: result.scenarioId,
        status: result.status,
        violationsCount: result.violationsDetected.length,
        blockedUnsafeOperations: result.metrics.blockedUnsafeOperations,
        bookingId: result.booking?.id,
        timestamp: result.completedAt,
        totalLatencyMs: result.metrics.totalLatencyMs,
      });
    }

    return result;
  }
}
