import { z } from "zod";
import type { CapturePayload, CaptureResult } from "./infrai_errors.ts";

const common = {
  run_id: z.string().min(1),
  agent: z.string().min(1),
  operation: z.string().min(1),
  diagnostic: z.string().min(1),
  occurred_at: z.iso.datetime(),
};

export const agentEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("build"), status: z.literal("failed"), ...common }),
  z.object({ kind: z.literal("release"), status: z.literal("failed"), environment: z.string().min(1), ...common }),
  z.object({ kind: z.enum(["build", "release"]), status: z.literal("succeeded"), ...common }),
]);

export type AgentEvent = z.infer<typeof agentEventSchema>;
export type DiagnosticDecision = {
  run_id: string;
  action: "continue" | "retry" | "halt";
  event_id?: string;
};

export interface ErrorCapture {
  capture(payload: CapturePayload, idempotencyKey: string): Promise<CaptureResult>;
}

export async function recordAgentEvent(event: AgentEvent, errors: ErrorCapture): Promise<DiagnosticDecision> {
  if (event.status === "succeeded") return { run_id: event.run_id, action: "continue" };

  const action = event.kind === "release" ? "halt" : "retry";
  const result = await errors.capture({
    title: `${event.agent} ${event.kind} failed`,
    message: event.diagnostic,
    level: event.kind === "release" ? "error" : "warning",
    fingerprint: ["agent-loop", event.agent, event.kind, event.operation],
    exception: { type: `${event.kind}Failure`, value: event.diagnostic },
    context: {
      run_id: event.run_id,
      agent: event.agent,
      operation: event.operation,
      occurred_at: event.occurred_at,
      action,
      ...(event.kind === "release" ? { environment: event.environment } : {}),
    },
  }, `agent-event:${event.run_id}:${event.kind}:${event.operation}`);

  return { run_id: event.run_id, action, event_id: result.event_id };
}
