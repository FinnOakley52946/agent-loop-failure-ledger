import assert from "node:assert/strict";
import test from "node:test";
import { recordAgentEvent, type ErrorCapture } from "../src/agent_failure_policy.ts";

test("a release failure halts the loop and carries release diagnostics", async () => {
  const calls: Array<{ payload: Parameters<ErrorCapture["capture"]>[0]; key: string }> = [];
  const errors: ErrorCapture = {
    async capture(payload, key) {
      calls.push({ payload, key });
      return { event_id: "evt_release_42" };
    },
  };

  const decision = await recordAgentEvent({
    kind: "release",
    status: "failed",
    run_id: "run-42",
    agent: "ship-agent",
    operation: "publish-cli",
    environment: "staging",
    diagnostic: "package signature did not match",
    occurred_at: "2026-09-04T09:30:00.000Z",
  }, errors);

  assert.deepEqual(decision, { run_id: "run-42", action: "halt", event_id: "evt_release_42" });
  assert.deepEqual(calls[0]?.payload.fingerprint, ["agent-loop", "ship-agent", "release", "publish-cli"]);
  assert.equal(calls[0]?.payload.context.action, "halt");
  assert.equal(calls[0]?.key, "agent-event:run-42:release:publish-cli");
});

test("a build failure remains retryable", async () => {
  const errors: ErrorCapture = { async capture() { return { event_id: "evt_build_9" }; } };
  const decision = await recordAgentEvent({
    kind: "build",
    status: "failed",
    run_id: "run-9",
    agent: "compile-agent",
    operation: "typecheck",
    diagnostic: "generated declaration check failed",
    occurred_at: "2026-09-04T09:31:00.000Z",
  }, errors);
  assert.equal(decision.action, "retry");
});
