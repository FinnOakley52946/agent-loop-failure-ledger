import { createServer } from "node:http";
import { ZodError } from "zod";
import { agentEventSchema, recordAgentEvent } from "./agent_failure_policy.ts";
import { createInfrai, InfraiError } from "./infrai_errors.ts";

const key = process.env.INFRAI_API_KEY;
if (!key) throw new Error("INFRAI_API_KEY is required");
const infrai = createInfrai(key);
const port = Number(process.env.PORT ?? 3000);

createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/agent-events") {
    send(response, 404, { error: "route not found" });
    return;
  }

  try {
    const event = agentEventSchema.parse(JSON.parse(await readBody(request)));
    const decision = await recordAgentEvent(event, infrai);
    send(response, 200, decision);
  } catch (error) {
    if (error instanceof ZodError || error instanceof SyntaxError) {
      send(response, 400, { error: "invalid agent event" });
      return;
    }
    if (error instanceof InfraiError) {
      const status = error.status >= 400 && error.status < 500 ? error.status : 502;
      send(response, status, { error: error.detail });
      return;
    }
    send(response, 502, { error: "diagnostic capture failed" });
  }
}).listen(port, () => console.log(`diagnostic service listening on http://localhost:${port}`));

async function readBody(request: import("node:http").IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function send(response: import("node:http").ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}
