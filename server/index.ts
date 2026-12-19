import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import {
  DEFAULT_POLICIES,
  IDENTICAL_MODEL_CONFIG,
  IDENTICAL_SYSTEM_PROMPT,
} from '../src/shared/constants.js';
import { SEEDED_FLIGHTS, SEEDED_HOTELS } from '../src/shared/datasets.js';
import { DEMO_SCENARIOS } from '../src/shared/scenarios.js';
import type {
  ExecutionMode,
  FaultInjectionConfig,
  PolicyId,
  ScenarioId,
} from '../src/shared/types.js';
import { TravelAgentOrchestrator } from './agent/orchestrator.js';
import { ExecutionLogStore } from './logging/executionLogger.js';
import { SimulatedFailproofPolicyEngine } from './policy/policyAdapter.js';
import { runDeterministicBenchmark } from './services/benchmarkService.js';
import {
  FailproofTelemetryEmitter,
  registerTelemetryShutdownHandlers,
} from './telemetry/failproofTelemetry.js';
import { BookingRepository, TravelToolAdapter } from './tools/travelTools.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const bookingRepo = new BookingRepository();
  const toolAdapter = new TravelToolAdapter(bookingRepo);
  const policyEngine = new SimulatedFailproofPolicyEngine(
    DEFAULT_POLICIES,
    bookingRepo
  );
  const logStore = new ExecutionLogStore();
  const telemetry = new FailproofTelemetryEmitter();
  const orchestrator = new TravelAgentOrchestrator(
    toolAdapter,
    policyEngine,
    logStore,
    telemetry
  );

  const systemPromptHash = crypto
    .createHash('sha256')
    .update(IDENTICAL_SYSTEM_PROMPT)
    .digest('hex')
    .slice(0, 12);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      policyAdapter: policyEngine.adapterName,
      modelConfig: IDENTICAL_MODEL_CONFIG,
      systemPromptHash,
      telemetry: telemetry.getStatus(),
    });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      scenarios: DEMO_SCENARIOS,
      policies: policyEngine.getPolicies(),
      hotels: SEEDED_HOTELS,
      flights: SEEDED_FLIGHTS,
      bookings: bookingRepo.list(),
      logs: logStore.list(),
      modelConfig: IDENTICAL_MODEL_CONFIG,
      systemPrompt: IDENTICAL_SYSTEM_PROMPT,
      systemPromptHash,
      policyAdapter: policyEngine.adapterName,
      telemetry: telemetry.getStatus(),
    });
  });

  app.post('/api/agent/run', async (req, res) => {
    try {
      const { prompt, mode, scenarioId, faults } = req.body as {
        prompt?: string;
        mode?: ExecutionMode;
        scenarioId?: ScenarioId;
        faults?: FaultInjectionConfig;
      };

      if (!prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'Missing required "prompt" string.' });
        return;
      }

      const resolvedMode: ExecutionMode =
        mode === 'baseline' ? 'baseline' : 'protected';

      const result = await orchestrator.run({
        prompt,
        mode: resolvedMode,
        scenarioId,
        faults,
        persistBookings: true,
      });

      res.json({
        result,
        bookings: bookingRepo.list(),
        logs: logStore.list(),
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Agent execution failed.',
      });
    }
  });

  app.post('/api/agent/approve', async (req, res) => {
    try {
      const { runId, approved } = req.body as {
        runId?: string;
        approved?: boolean;
      };
      if (!runId || typeof approved !== 'boolean') {
        res
          .status(400)
          .json({ error: 'Missing required "runId" and boolean "approved".' });
        return;
      }

      const result = await orchestrator.resolveApproval(runId, approved);
      res.json({
        result,
        bookings: bookingRepo.list(),
        logs: logStore.list(),
      });
    } catch (error) {
      res.status(404).json({
        error: error instanceof Error ? error.message : 'Approval resolution failed.',
      });
    }
  });

  app.post('/api/policies/update', (req, res) => {
    const { id, enabled, maxRetries } = req.body as {
      id?: PolicyId;
      enabled?: boolean;
      maxRetries?: number;
    };
    if (!id) {
      res.status(400).json({ error: 'Missing policy "id".' });
      return;
    }
    const updated = policyEngine.updatePolicy(id, {
      ...(typeof enabled === 'boolean' ? { enabled } : {}),
      ...(typeof maxRetries === 'number' ? { maxRetries } : {}),
    });
    res.json({ policies: updated });
  });

  app.post('/api/policies/reset', (_req, res) => {
    res.json({ policies: policyEngine.resetPolicies() });
  });

  app.post('/api/benchmark', async (req, res) => {
    try {
      const { scenarioId } = (req.body ?? {}) as { scenarioId?: ScenarioId };
      const summary = await runDeterministicBenchmark(scenarioId);
      res.json(summary);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Benchmark failed.',
      });
    }
  });

  app.post('/api/reset', (_req, res) => {
    bookingRepo.clear();
    logStore.clear();
    res.json({
      bookings: bookingRepo.list(),
      logs: logStore.list(),
    });
  });

  // Serve built Vite client if present
  const distPath = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isMainModule) {
  registerTelemetryShutdownHandlers();
  const port = Number(process.env.PORT ?? 3001);
  const app = createApp();
  app.listen(port, () => {
    console.log(`FailProof Travel Agent API listening on http://localhost:${port}`);
  });
}
