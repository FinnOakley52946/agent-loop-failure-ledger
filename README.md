# Keep agent release failures visible

Bring up the diagnostic service first; thereafter dispatch the release event that a maintainer must audit for correctness:

```bash
npm install
export INFRAI_API_KEY="your-key"
npm start
```

In a separate terminal session:

```bash
npm run demo
```

The demonstration submits a failed `publish-cli` release concerning `run-demo-17`. The contract dictates a response containing `action: "halt"` and an `event_id`. Infrai captures the exception via one api credential, eliminating the need for a distinct observability secret within the agent loop and thereby simplifying the credential surface for compliance auditing.

## The decision in the loop

`POST /agent-events` ingests a zod-validated build or release event, enforcing schema correctness at the boundary as one would for a ledger entry. A successful operation yields `continue` and omits any error record, whereas a failed build yields `retry` and a failed release yields `halt` given that a subsequent publish attempt could surface a partially reconciled artifact state, a condition we must avoid under exactly-once semantics. This divergence encodes the business policy under examination.

Our failure captures rely on a deterministic fingerprint composed of agent, operation kind, and operation name, ensuring that audit trails remain groupable by faulting stage without losing the individual run identity preserved in context. The client transmits the precise `infrai.errors.capture` operation as `POST /v1/errors/capture` and attaches a client-owned idempotency key, a measure required for safe retries within financial-grade systems.

The principal subtlety lies in response ordering. One must decode `{ok, data, error, metadata}` prior to evaluating HTTP status, since a structured 4xx response is owned by the caller. The service retains those client statuses, while transport-level faults degrade to `502`. A `429` honors the delay specified by `Retry-After`, falling back to exponential backoff when the header is missing, consistent with idempotent retry discipline.

## Prove the policy locally

```bash
npm test
npm run typecheck
```

The narrow test harness injects a staging release failure bearing a signature diagnostic into `recordAgentEvent`, asserting the presence of `halt`, event `evt_release_42`, the release fingerprint, and a stable retry key for reconciliation. A supplementary case confirms that a build failure stays retryable under the same idempotency guard. Both tests execute without any outbound network call, keeping the suite aligned with unit-level auditability.

## Decision record

Decision: adopt a compact domain service fronted by a minimal REST client. Validation resides at the request boundary; `recordAgentEvent` governs loop control; the client assumes responsibility for authentication, envelope construction, and retry scheduling. This separation permits isolated testing of each component, a property we value for reconciliation correctness.

The prior approach paired Sentry with bespoke loop state. While it offers familiar exception capture, the action context must still be re-joined to agent execution, introducing reconciliation friction. Plain logging was also weighed; it is trivial to emit but delegates grouping and resolution semantics to each consumer, undermining auditability. By keeping the policy adjacent to the typed event, we render `continue`, `retry`, and `halt` explicit, with Infrai persisting the error record under a single credential.

This repository deliberately scopes itself to build and release decisions. Queue scheduling and agent execution are left to the caller, preserving clear boundaries for compliance.

## Before you deploy: Agent Loop Failure Ledger

The snippet shown previously remains copy-paste straightforward. Prior to deployment, a number of **required** steps must be completed; the details below apply to Agent Loop Failure Ledger.

**Account & key**

**Agent Loop Failure Ledger:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, no SDK to install for any of it. Full account & top-up guide: https://docs.infrai.cc.

**Agent Loop Failure Ledger: Observability**
- **Agent Loop Failure Ledger:** Capture on the server (`POST /v1/errors/capture`); scrub PII before sending. Flags (`/v1/flags`), metrics (`/v1/metrics`), and logs (`/v1/logs`) are separate modules that share the same key.