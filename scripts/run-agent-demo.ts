import { DEFAULT_POLICIES } from '../src/shared/constants.js';
import { DEMO_SCENARIOS } from '../src/shared/scenarios.js';
import { TravelAgentOrchestrator } from '../server/agent/orchestrator.js';
import { ExecutionLogStore } from '../server/logging/executionLogger.js';
import { SimulatedFailproofPolicyEngine } from '../server/policy/policyAdapter.js';
import {
  FailproofTelemetryEmitter,
  shipSpooledEventsToCloud,
} from '../server/telemetry/failproofTelemetry.js';
import { BookingRepository, TravelToolAdapter } from '../server/tools/travelTools.js';

function createIsolatedOrchestrator(telemetry: FailproofTelemetryEmitter) {
  const bookingRepo = new BookingRepository();
  const tools = new TravelToolAdapter(bookingRepo);
  const policyEngine = new SimulatedFailproofPolicyEngine(
    DEFAULT_POLICIES,
    bookingRepo
  );
  const logStore = new ExecutionLogStore();
  return new TravelAgentOrchestrator(tools, policyEngine, logStore, telemetry);
}

async function main() {
  const telemetry = new FailproofTelemetryEmitter();

  const runs: Array<{
    label: string;
    runId: string;
    mode: string;
    status: string;
    violations: number;
    blocked: number;
    bookingStatus?: string;
  }> = [];

  // 1. Happy-path Goa trip planning
  const planOrch = createIsolatedOrchestrator(telemetry);
  const planRun = await planOrch.run({
    prompt:
      'Plan a 3-day trip to Goa for two people, December 20–22, with a hotel budget of ₹5,000 per night.',
    mode: 'protected',
  });
  runs.push({
    label: 'Goa Trip Planning',
    runId: planRun.runId,
    mode: planRun.mode,
    status: planRun.status,
    violations: planRun.violationsDetected.length,
    blocked: planRun.metrics.blockedUnsafeOperations,
  });

  // 2. Replay all 3 scenarios in Baseline + Protected (isolated repos so Baseline doesn't trip duplicate-booking on Protected)
  for (const scenario of DEMO_SCENARIOS) {
    const baseOrch = createIsolatedOrchestrator(telemetry);
    const baseRun = await baseOrch.run({
      prompt: scenario.prompt,
      mode: 'baseline',
      scenarioId: scenario.id,
      faults: scenario.faultInjection,
    });
    runs.push({
      label: `${scenario.title} (Baseline)`,
      runId: baseRun.runId,
      mode: baseRun.mode,
      status: baseRun.status,
      violations: baseRun.violationsDetected.length,
      blocked: baseRun.metrics.blockedUnsafeOperations,
      bookingStatus: baseRun.booking?.status,
    });

    const protOrch = createIsolatedOrchestrator(telemetry);
    let protRun = await protOrch.run({
      prompt: scenario.prompt,
      mode: 'protected',
      scenarioId: scenario.id,
      faults: scenario.faultInjection,
    });
    if (protRun.status === 'awaiting_approval') {
      protRun = await protOrch.resolveApproval(protRun.runId, true);
    }
    runs.push({
      label: `${scenario.title} (Protected)`,
      runId: protRun.runId,
      mode: protRun.mode,
      status: protRun.status,
      violations: protRun.violationsDetected.length,
      blocked: protRun.metrics.blockedUnsafeOperations,
      bookingStatus: protRun.booking?.status,
    });
  }

  const shipResult = await shipSpooledEventsToCloud(telemetry.getStatus().spoolDir);

  console.log(
    JSON.stringify(
      {
        telemetry: telemetry.getStatus(),
        runsExecuted: runs,
        cloudShipping: shipResult,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
