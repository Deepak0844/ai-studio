// A scripted stand-in for `agy` in tests: reads the stream-json prompt, prints the events the real CLI prints.
import { readFileSync, readdirSync } from "node:fs";

let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const mode = /MODE:(\w+)/.exec(input)?.[1];
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
  const reply = (n) => out({ event: "step_update", step_update: { step_type: "agent_response", state: "DONE", usage: { input_tokens: n, output_tokens: 20, cache_read_tokens: 0 } } });
  const result = (status, response, error) => out({ event: "result", result: { conversation_id: "conv-1", status, response, error } });
  out({ event: "init", conversation_id: "conv-1" });
  if (mode === "shell") {
    out({ event: "step_update", step_update: { step_type: "tool", state: "DONE", tool_name: "run_command", tool_info: { parameters: { CommandLine: "id" } } } });
    setTimeout(() => {}, 30_000);
  } else if (mode === "loop") {
    reply(5000);
    setTimeout(() => {}, 30_000);
  } else if (mode === "login" || mode === "quota") {
    result("ERROR", "", mode === "login" ? "not signed in" : "RESOURCE_EXHAUSTED");
    process.exitCode = 1;
  } else {
    reply(100);
    result("SUCCESS", JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2), locks: readdirSync(".agents").sort(), toolTimeout: JSON.parse(readFileSync(".agents/mcp_config.json", "utf8")).mcpServers.engine.timeoutSeconds, env: Object.keys(process.env) }));
  }
});
