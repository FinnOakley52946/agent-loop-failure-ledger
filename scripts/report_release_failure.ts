const response = await fetch("http://localhost:3000/agent-events", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    kind: "release",
    status: "failed",
    run_id: "run-demo-17",
    agent: "release-agent",
    operation: "publish-cli",
    environment: "staging",
    diagnostic: "package signature did not match",
    occurred_at: new Date().toISOString(),
  }),
});

console.log(await response.json());
if (!response.ok) process.exitCode = 1;
