import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as failproofai from '@failproofai/sdk';
import type { ExecutionMode } from '../../src/shared/types.js';

export interface TelemetryConfigStatus {
  sdkPackage: string;
  sdkVersion: string;
  environment: string;
  spoolDir: string;
  cloudIngestConfigured: boolean;
}

let configuredStatus: TelemetryConfigStatus | null = null;

function loadDotEnvIfPresent(): void {
  if (process.env.VITEST) return;
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (val !== '' && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function resolveDefaultSpoolDir(): string | undefined {
  if (process.env.FAILPROOFAI_SPOOL_DIR) {
    return process.env.FAILPROOFAI_SPOOL_DIR;
  }
  // During Vitest runs inside a sandbox, spool to OS temp dir so tests never touch ~/.failproofai outside workspace
  if (process.env.VITEST) {
    return path.join(os.tmpdir(), 'failproof-travel-agent-vitest-spool');
  }
  return undefined;
}

export function initFailproofTelemetry(options?: {
  baseDir?: string;
  environment?: string;
}): TelemetryConfigStatus {
  if (configuredStatus && !options?.baseDir && !options?.environment) {
    return configuredStatus;
  }

  loadDotEnvIfPresent();

  const rawEnv =
    options?.environment ??
    process.env.AGENTEYE_ENVIRONMENT ??
    'demo';
  const environment = rawEnv.includes(',') ? 'demo' : rawEnv;
  const baseDir = options?.baseDir ?? resolveDefaultSpoolDir();

  failproofai.configure({
    environment,
    flushInterval: 0.5,
    ...(baseDir ? { baseDir } : {}),
  });

  const resolvedSpool =
    baseDir ??
    path.join(
      process.env.FAILPROOFAI_HOME ?? os.homedir(),
      '.failproofai',
      'custom-agents'
    );

  configuredStatus = {
    sdkPackage: '@failproofai/sdk',
    sdkVersion: failproofai.version,
    environment,
    spoolDir: resolvedSpool,
    cloudIngestConfigured: Boolean(
      process.env.FAILPROOFAI_CLOUD_TOKEN ?? process.env.FAILPROOFAI_KEY
    ),
  };

  return configuredStatus;
}

export function registerTelemetryShutdownHandlers(): void {
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const) {
    process.once(signal, () => {
      failproofai.flushSync();
      process.exit(code);
    });
  }
}

export function getAgentIdForMode(mode: ExecutionMode): string {
  return mode === 'protected'
    ? 'travel-booking-agent-protected'
    : 'travel-booking-agent-baseline';
}

export class FailproofTelemetryEmitter {
  private readonly status: TelemetryConfigStatus;

  constructor(options?: { baseDir?: string; environment?: string }) {
    this.status = initFailproofTelemetry(options);
  }

  getStatus(): TelemetryConfigStatus {
    return this.status;
  }

  agentStart(params: {
    sessionId: string;
    mode: ExecutionMode;
    goal: string;
    scenarioId?: string;
    promptHash: string;
  }): void {
    failproofai.event.agentStart({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      goal: params.goal,
      fp_mode: params.mode,
      fp_prompt_hash: params.promptHash,
      ...(params.scenarioId ? { fp_scenario_id: params.scenarioId } : {}),
    });
  }

  modelRequest(params: {
    sessionId: string;
    mode: ExecutionMode;
    requestId: string;
    model: string;
    system: string;
    prompt: string;
  }): void {
    failproofai.event.modelRequest({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      requestId: params.requestId,
      model: params.model,
      system: params.system,
      messages: [{ role: 'user', content: params.prompt }],
    });
  }

  modelResponse(params: {
    sessionId: string;
    mode: ExecutionMode;
    requestId: string;
    model: string;
    stopReason: string;
    content: string;
    error?: string;
  }): void {
    failproofai.event.modelResponse({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      requestId: params.requestId,
      model: params.model,
      role: 'assistant',
      stopReason: params.stopReason,
      content: params.content,
      ...(params.error ? { fp_error: params.error } : {}),
    });
  }

  hookTriggered(params: {
    sessionId: string;
    mode: ExecutionMode;
    hookId: string;
    hookName: string;
    triggerEvent: 'PreToolUse' | 'PostToolUse' | 'PreResponse';
    input: unknown;
  }): void {
    failproofai.event.hookTriggered({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      hookId: params.hookId,
      hookName: params.hookName,
      triggerEvent: params.triggerEvent,
      input: params.input,
    });
  }

  hookCompleted(params: {
    sessionId: string;
    mode: ExecutionMode;
    hookId: string;
    hookName: string;
    outcome: 'success' | 'blocked' | 'error';
    output?: unknown;
    error?: string;
  }): void {
    failproofai.event.hookCompleted({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      hookId: params.hookId,
      hookName: params.hookName,
      outcome: params.outcome,
      ...(params.output !== undefined ? { output: params.output } : {}),
      ...(params.error ? { error: params.error } : {}),
    });
  }

  toolUse(params: {
    sessionId: string;
    mode: ExecutionMode;
    toolName: string;
    toolCallId: string;
    input: Record<string, unknown>;
  }): void {
    failproofai.event.toolUse({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      toolName: params.toolName,
      toolCallId: params.toolCallId,
      input: params.input,
    });
  }

  toolResult(params: {
    sessionId: string;
    mode: ExecutionMode;
    toolName: string;
    toolCallId: string;
    output?: unknown;
    error?: string;
  }): void {
    failproofai.event.toolResult({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      toolName: params.toolName,
      toolCallId: params.toolCallId,
      ...(params.output !== undefined ? { output: params.output } : {}),
      ...(params.error ? { error: params.error } : {}),
    });
  }

  pauseForApproval(params: {
    sessionId: string;
    mode: ExecutionMode;
    pauseId: string;
    inputId: string;
    hotelName: string;
    totalPriceInr: number;
  }): void {
    const agentId = getAgentIdForMode(params.mode);
    failproofai.event.agentPause({
      sessionId: params.sessionId,
      agentId,
      pauseId: params.pauseId,
      reason: 'require-booking-approval',
    });
    failproofai.event.humanWait({
      sessionId: params.sessionId,
      agentId,
      inputId: params.inputId,
      prompt: `Confirm booking at ${params.hotelName} (₹${params.totalPriceInr.toLocaleString('en-IN')})`,
      options: ['approve', 'reject'],
      reason: 'PreToolUse require-booking-approval gate',
    });
  }

  resumeFromApproval(params: {
    sessionId: string;
    mode: ExecutionMode;
    pauseId: string;
    inputId: string;
    approved: boolean;
  }): void {
    const agentId = getAgentIdForMode(params.mode);
    failproofai.event.humanInput({
      sessionId: params.sessionId,
      agentId,
      inputId: params.inputId,
      response: params.approved ? 'approve' : 'reject',
    });
    failproofai.event.agentResume({
      sessionId: params.sessionId,
      agentId,
      pauseId: params.pauseId,
      reason: params.approved ? 'user_approved' : 'user_rejected',
    });
  }

  recordViolationError(params: {
    sessionId: string;
    mode: ExecutionMode;
    errorType: string;
    message: string;
  }): void {
    failproofai.event.error({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      errorType: params.errorType,
      message: params.message,
    });
  }

  agentEnd(params: {
    sessionId: string;
    mode: ExecutionMode;
    outcome: 'success' | 'failed' | 'rejected';
    summary: string;
    status: string;
    violationsCount: number;
    blockedUnsafeOperations: number;
  }): void {
    failproofai.event.agentEnd({
      sessionId: params.sessionId,
      agentId: getAgentIdForMode(params.mode),
      outcome: params.outcome,
      summary: params.summary,
      fp_status: params.status,
      fp_violations_count: params.violationsCount,
      fp_blocked_unsafe_ops: params.blockedUnsafeOperations,
    });
  }

  async flush(): Promise<void> {
    await failproofai.flush();
    if (!process.env.VITEST && (process.env.FAILPROOFAI_CLOUD_TOKEN ?? process.env.FAILPROOFAI_KEY)) {
      await shipSpooledEventsToCloud(this.status.spoolDir);
    }
  }
}

export interface CloudShipResult {
  configured: boolean;
  spoolDir: string;
  filesFound: number;
  filesUploaded: number;
  accepted: number;
  skipped: number;
  errors: string[];
}

function collectBatchFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectBatchFiles(full));
    } else if (
      entry.name.endsWith('.jsonl') ||
      entry.name.endsWith('.ndjson') ||
      (entry.name.endsWith('.json') && entry.name !== '.shipped-index.json')
    ) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Ships @failproofai/sdk spooled NDJSON batch files directly to Failproof AI Cloud (`POST /v1/events`)
 * when `FAILPROOFAI_CLOUD_TOKEN` (or `FAILPROOFAI_KEY`) is configured.
 * Useful on platforms such as Windows (`win32`) where `failproofaid` daemon is unsupported.
 */
export async function shipSpooledEventsToCloud(
  spoolDir: string = initFailproofTelemetry().spoolDir
): Promise<CloudShipResult> {
  const token = process.env.FAILPROOFAI_CLOUD_TOKEN ?? process.env.FAILPROOFAI_KEY;
  const files = collectBatchFiles(spoolDir);

  if (!token) {
    return {
      configured: false,
      spoolDir,
      filesFound: files.length,
      filesUploaded: 0,
      accepted: 0,
      skipped: 0,
      errors: [
        'Missing FAILPROOFAI_CLOUD_TOKEN (an events:add API key from app.befailproof.ai -> Settings -> API Keys).',
      ],
    };
  }

  const indexPath = path.join(spoolDir, '.shipped-index.json');
  let shippedSet = new Set<string>();
  if (fs.existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as string[];
      shippedSet = new Set(parsed);
    } catch {
      shippedSet = new Set();
    }
  }

  const apiBase = (
    process.env.FAILPROOFAI_CLOUD_URL ?? 'https://app.befailproof.ai/v1'
  ).replace(/\/+$/, '');
  const orgHeader = process.env.FAILPROOFAI_ORG;

  let filesUploaded = 0;
  let accepted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const file of files) {
    const rel = path.relative(spoolDir, file);
    if (shippedSet.has(rel)) continue;

    const body = fs.readFileSync(file, 'utf8').trim();
    if (!body) continue;

    try {
      const resp = await fetch(`${apiBase}/events`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/x-ndjson',
          ...(orgHeader ? { 'X-AgentEye-Org': orgHeader } : {}),
        },
        body: `${body}\n`,
      });

      if (!resp.ok) {
        const text = await resp.text();
        errors.push(`${rel}: HTTP ${resp.status} - ${text}`);
        continue;
      }

      const json = (await resp.json()) as { accepted?: number; skipped?: number };
      accepted += json.accepted ?? 0;
      skipped += json.skipped ?? 0;
      filesUploaded += 1;
      shippedSet.add(rel);
    } catch (err) {
      errors.push(`${rel}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (filesUploaded > 0) {
    fs.mkdirSync(spoolDir, { recursive: true });
    fs.writeFileSync(indexPath, JSON.stringify([...shippedSet], null, 2));
  }

  return {
    configured: true,
    spoolDir,
    filesFound: files.length,
    filesUploaded,
    accepted,
    skipped,
    errors,
  };
}
