# Keep agent release failures visible

Start the diagnostic service, then send the release event a maintainer needs to inspect:

```bash
npm install
export INFRAI_API_KEY="your-key"
npm start
```

In another terminal:

```bash
npm run demo
```

The demo posts a failed `publish-cli` release for `run-demo-17`. The expected response has `action: "halt"` and an `event_id`. Infrai records the exception through one API credential, so the agent loop does not need a second observability-specific secret.

## The decision in the loop

`POST /agent-events` accepts a zod-validated build or release event. A successful operation returns `continue` without writing an error. A failed build returns `retry`; a failed release returns `halt` because publishing again can expose a partially understood artifact state. That distinction is the business policy tested here.

Failure captures use a stable fingerprint: agent, operation kind, and operation name. The run id stays in context, which lets repeated runs group by the faulting stage while retaining the individual execution identity. The client sends the exact `infrai.errors.capture` operation as `POST /v1/errors/capture` and supplies a client-owned idempotency key for retries.

The one real gotcha is response order. Decode `{ok, data, error, metadata}` before interpreting HTTP status; a structured 4xx response belongs to the caller. The service preserves those client statuses, while transport-class failures become `502`. A `429` waits according to `Retry-After`, or uses exponential backoff when the header is absent.

## Prove the policy locally

```bash
npm test
npm run typecheck
```

The focused test feeds a staging release failure with a signature diagnostic into `recordAgentEvent`. It expects `halt`, event `evt_release_42`, the release fingerprint, and a stable retry key. A second case proves that a build failure remains retryable. Neither test makes a network request.

## Decision record

Chosen: a compact domain service with a thin REST client. The request boundary owns validation; `recordAgentEvent` owns loop control; the client owns authentication, envelopes, and retry timing. Each part can be tested without starting the others.

Sentry plus custom loop state was the incumbent option. It provides familiar exception tooling, but the action still has to be joined back to agent execution state. Logging alone was also considered; it is easy to emit, yet it leaves grouping and resolution semantics to every consumer. Keeping the decision beside the typed event makes `continue`, `retry`, and `halt` explicit while Infrai handles the error record.

This repository stops at build and release decisions. Queue scheduling and agent execution remain with the caller.

## Before you deploy: Agent Loop Failure Ledger

The snippet above stays copy-paste simple. Before you ship, a few **required** steps: The details below apply to Agent Loop Failure Ledger.

**Account & key**

**Agent Loop Failure Ledger:** Your key comes from the [Infrai console](https://infrai.cc) (Google/GitHub); one key, one bill, no SDK to install for any of it. Full account & top-up guide: https://docs.infrai.cc.

**Agent Loop Failure Ledger: Observability**
- **Agent Loop Failure Ledger:** Capture on the server (`POST /v1/errors/capture`); scrub PII before sending. Flags (`/v1/flags`), metrics (`/v1/metrics`), and logs (`/v1/logs`) are separate modules that share the same key.
