/* eslint-disable @typescript-eslint/no-require-imports -- agy starts this file with plain node */
// The allow list of an Antigravity (agy) run: agy runs this before every tool (PreToolUse hook) and the app uses the same
// rule to check the run's stream, because agy's hooks fail OPEN. Plain CommonJS with no imports outside node: agy starts it
// with `node`. Anything not named here is denied.
const fs = require("node:fs");
const path = require("node:path");

const READS = ["read_file", "view_file", "list_dir", "grep_search", "find_by_name", "find"];
const WRITES = ["write_file", "write_to_file", "edit_file", "replace_file_content", "multi_replace_file_content"];

function under(run, file, dirs) {
  if (typeof file !== "string" || !file) return false;
  const p = path.resolve(run, file);
  return dirs.some((d) => p === d || p.startsWith(d + path.sep));
}

/** policy: { run, read[], noRead[], write[], noWrite[], mcp[], search }, all paths absolute. */
function allowed(policy, name, args) {
  const a = args || {};
  const file = a.Path ?? a.SearchPath ?? a.DirectoryPath ?? a.SearchDirectory ?? a.TargetFile ?? a.AbsolutePath;
  if (READS.includes(name)) return under(policy.run, file, policy.read) && !under(policy.run, file, policy.noRead);
  if (WRITES.includes(name)) return under(policy.run, file, policy.write) && !under(policy.run, file, policy.noWrite);
  if (name === "call_mcp_tool") return policy.mcp.includes(a.ServerName);
  if (name === "search_web") return policy.search === true;
  return name === "finish";
}

module.exports = { allowed };

if (require.main === module) {
  let ok = false;
  try {
    const { toolCall } = JSON.parse(fs.readFileSync(0, "utf8"));
    ok = allowed(JSON.parse(fs.readFileSync(process.argv[2], "utf8")), toolCall.name, toolCall.args);
  } catch {
    // unreadable input or policy: deny
  }
  process.stdout.write(JSON.stringify(ok ? { decision: "allow" } : { decision: "deny", reason: "not allowed in this app" }));
}
