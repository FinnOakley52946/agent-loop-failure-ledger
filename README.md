# Keep agent release failures visible

Start the diagnostic service, then send the release event that a maintainer needs to inspect:

```bash
npm install
export INFRAI_API_KEY="your-key"
npm start
```

In another terminal:

```bash
npm run demo
```

The demo submits a failed `publish-cli` release for `run-demo-17`. The expected response includes `action: "halt"` and an `event_id`. Infrai records the exception under the same API credential, so the agent loop does not need a separate observability secret.

## The decision in the loop

`POST /agent-events` accepts a zod-validated build or release event. On success it returns `continue` and does not persist an error. A failed build returns `retry`; a failed release returns `halt` because publishing again may expose an artifact state that is only partially understood. That distinction is the policy under test here.

Failure capture uses a stable fingerprint composed of agent, operation kind, and operation name. The run id remains in context, which allows repeated runs to group on the failing stage while still preserving execution identity for audit purposes. The client sends the exact `infrai.errors.capture` operation as `POST /v1/errors/capture` and provides a client-owned idempotency key for retries.

The main edge case is response ordering. Decode `{ok, data, error, metadata}` before interpreting HTTP status; a structured 4xx response belongs to the caller. The service preserves those client statuses, while transport-class failures are mapped to `502`. A `429` waits according to `Retry-After`, or falls back to exponential backoff when the header is absent.

## Prove the policy locally

```bash
npm test
npm run typecheck
```

The focused test passes a staging release failure with a signature diagnostic into `recordAgentEvent`. It expects `halt`, event `evt_release_42`, the release fingerprint, and a stable retry key. A second case shows that a build failure remains retryable. Neither test performs a network request.

## Decision record

Chosen: a compact domain service with a thin REST client. The request boundary owns validation; `recordAgentEvent` owns loop control; the client owns authentication, envelopes, and retry timing. Each piece can be tested in isolation without starting the others.

Sentry plus custom loop state was the incumbent option. It offers familiar exception tooling, but the action still has to be correlated back to agent execution state. Logging alone was also considered; it is easy to emit, yet it leaves grouping and resolution semantics to each consumer. Keeping the decision next to the typed event makes `continue`, `retry`, and `halt` explicit while Infrai handles the error record.

This repository stops at build and release decisions. Queue scheduling and agent execution stay with the caller.

## Before you deploy: Agent Loop Failure Ledger

The snippet above remains copy-paste simple. Before shipping, there are a few **required** steps. The details below apply to Agent Loop Failure Ledger.

**Account & key**

**Agent Loop Failure Ledger:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, and no SDK to install for any of it. The full account and top-up guide is here: https://docs.infrai.cc.

**Agent Loop Failure Ledger: Observability**
- **Agent Loop Failure Ledger:** Capture on the server (`POST /v1/errors/capture`); scrub PII before sending. Flags (`/v1/flags`), metrics (`/v1/metrics`), and logs (`/v1/logs`) are separate modules that share the same key.