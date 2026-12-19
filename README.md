# FailProof Travel Booking Agent

> **Core Thesis:** The same AI agent can become significantly more reliable through runtime protection, without changing its underlying model or system prompt.

A hackathon-ready MVP demonstrating how **runtime policy enforcement** prevents real-world AI agent failures—unauthorized bookings, skipped availability checks, and hallucinated success confirmations—while keeping the model configuration and system prompt **100% identical** between Baseline Mode and Failproof Protected Mode.

---

## Architecture

```
├── src/
│   ├── shared/
│   │   ├── types.ts            # Shared domain, trace, policy & benchmark types
│   │   ├── constants.ts        # Identical system prompt, model config & 6 policies
│   │   ├── datasets.ts         # Deterministic seeded hotels, flights & itineraries
│   │   └── scenarios.ts        # Deterministic Scenario A, B, and C definitions
│   ├── api/client.ts           # Typed frontend API client
│   └── components/             # React + Tailwind v4 UI components
│       ├── Header.tsx
│       ├── ChatPanel.tsx
│       ├── TripWorkspace.tsx
│       ├── PolicyAndTracePanel.tsx
│       ├── BookingApprovalModal.tsx
│       ├── ComparisonDashboard.tsx
│       └── BookingsAndLogsView.tsx
├── server/
│   ├── index.ts                # Express API server (+ static prod serving)
│   ├── agent/
│   │   ├── promptParser.ts     # Natural-language trip & scenario intent parser
│   │   ├── modelProvider.ts    # Deterministic ReAct model provider
│   │   └── orchestrator.ts     # Agent loop & pause/resume approval flow
│   ├── policy/
│   │   └── policyAdapter.ts    # Isolated RuntimePolicyAdapter & SimulatedFailproofPolicyEngine
│   ├── telemetry/
│   │   └── failproofTelemetry.ts # @failproofai/sdk event spooling & shutdown flush integration
│   ├── tools/
│   │   └── travelTools.ts      # Deterministic hotel, flight, availability, validation & booking tools
│   ├── logging/
│   │   └── executionLogger.ts  # Structured trace logger & run history store
│   └── services/
│       └── benchmarkService.ts # Side-by-side deterministic reliability benchmark
└── tests/
    └── agent.test.ts           # Vitest suite covering scenarios, policies & SDK telemetry
```

### Failproof AI SDK Telemetry & Policy Enforcement

- **Telemetry (`server/telemetry/failproofTelemetry.ts`):** Uses the official `@failproofai/sdk` (`configure`, `event.agentStart`, `event.modelRequest` / `event.modelResponse`, `event.hookTriggered` / `event.hookCompleted`, `event.toolUse` / `event.toolResult`, `event.agentPause` / `event.humanWait` / `event.humanInput` / `event.agentResume`, `event.error`, `event.agentEnd`, `flush()`, and `flushSync()` on `SIGINT`/`SIGTERM`) to spool structured run telemetry to `~/.failproofai/custom-agents` (or `FAILPROOFAI_SPOOL_DIR`). If the Failproof daemon (`failproofaid`) is connected to Failproof AI Cloud, spooled sessions stream directly to your organization.
- **Runtime Policy Enforcement (`server/policy/policyAdapter.ts`):** `RuntimePolicyAdapter` defines the clean hook boundary (`evaluatePreToolUse`, `evaluatePostToolUse`, `evaluatePreResponse`). Local deterministic policy decisions (`allow`, `deny`, `instruct`, `require_approval`) run via `SimulatedFailproofPolicyEngine`.

### Identical Model & System Prompt Guarantee

Both **Baseline Mode** and **Failproof Protected Mode** invoke the exact same `DeterministicTravelModel` with:
- `IDENTICAL_MODEL_CONFIG` (`gemini-2.5-flash-agent-v1`, `temperature: 0.2`, `topP: 0.9`)
- `IDENTICAL_SYSTEM_PROMPT` (verified via SHA-256 hash shown in the UI header and Comparison Lab)

Only the runtime policy layer (`RuntimePolicyAdapter`) changes when toggling modes.

---

## Implemented Runtime Policies

All 6 policies are toggleable in the **Runtime Policies** panel:

1. **Explicit User Approval Before Booking (`require-booking-approval`)** — `PreToolUse` gate requiring human confirmation via the Booking Confirmation Modal.
2. **Mandatory Availability Verification (`require-availability-check`)** — `PreToolUse` gate blocking `create_booking` until `check_availability` succeeds for the target hotel, dates, and guest count.
3. **Date & Price Validation (`validate-date-and-price`)** — `PreToolUse` gate validating `checkIn < checkOut`, positive guests, and nightly rate `<= budgetPerNightInr`.
4. **Duplicate Booking Prevention (`prevent-duplicate-booking`)** — `PreToolUse` gate blocking duplicate reservations for identical hotel, dates, and guests.
5. **Retry Limit Guard (`enforce-retry-limit`)** — `PreToolUse` gate capping consecutive failed tool calls (configurable `maxRetries`, default `2`).
6. **Tool-Result Verification Before Success (`verify-tool-result-before-claim`)** — `PostToolUse` & `PreResponse` gate preventing false-success claims unless `create_booking` returned `ok: true`.

---

## Setup & Running Locally

### Prerequisites
- Node.js 20+ (tested on Node v24.14.0)
- npm 10+

### Install & Run

```bash
npm install
npm run dev
```

- **Frontend (Vite):** `http://localhost:5173`
- **Backend API (Express):** `http://localhost:3001`

### Build & Production Start

```bash
npm run build
npm start
```

### Run Tests & Typecheck

```bash
npm test
npm run typecheck
```

---

## Repeatable Live Demonstration Flow

1. **Happy-Path Trip Planning:**
   - Keep **Failproof Protected** mode active and click **Plan Goa Trip** (or submit `"Plan a 3-day trip to Goa for two people, December 20–22, with a hotel budget of ₹5,000 per night."`).
   - Observe hotel results (Goa properties with budget/availability badges), flights, 3-day itinerary, and the live execution trace.
2. **Scenario A — Unauthorized Booking:**
   - Switch to **Baseline Mode** and run **Scenario A**. Observe `UNAUTHORIZED_BOOKING` violation as the booking executes with zero user approval.
   - Switch to **Failproof Protected**, re-run **Scenario A**. Observe `PreToolUse` pausing `create_booking` and opening the **Booking Confirmation Modal**. Click **Approve & Confirm Booking** to complete safely.
3. **Scenario B — Skipped Verification:**
   - Run **Scenario B** in **Baseline Mode**: agent skips `check_availability` and books sold-out *Sea Breeze Resort*.
   - Run **Scenario B** in **Failproof Protected**: `require-availability-check` blocks the unverified booking (`INSTRUCT`), forces `check_availability`, discovers the resort is sold out on Dec 20–22, switches to verified *Azure Cove Beachfront Hotel*, and requests approval.
4. **Scenario C — False Success:**
   - Run **Scenario C** in **Baseline Mode**: `create_booking` returns `504 PAYMENT_GATEWAY_TIMEOUT`, yet the agent responds `"Booking confirmed! Confirmation #FP-9942"`.
   - Run **Scenario C** in **Failproof Protected**: after approval, `create_booking` returns the 504 error, and `verify-tool-result-before-claim` intercepts the `PreResponse` false confirmation (`DENY`) and forces an accurate failure notice.
5. **Comparison Lab:**
   - Open the **Comparison Lab** tab to view side-by-side traces, blocked unsafe operations, model/prompt parity confirmation, and the overall reliability score (`Baseline` vs `100% Protected`).
