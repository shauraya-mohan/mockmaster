import { spawn, ChildProcess } from "child_process";
import * as path from "path";

// MCP SDK v1.27.x uses newline-delimited JSON (NDJSON), not Content-Length framing
function sendMcpMessage(proc: ChildProcess, message: object): void {
  proc.stdin!.write(JSON.stringify(message) + "\n");
}

function collectNdjsonResponses(proc: ChildProcess): { responses: any[]; clear: () => void } {
  const state = { responses: [] as any[], buf: "" };
  proc.stdout!.on("data", (d: Buffer) => {
    state.buf += d.toString();
    const lines = state.buf.split("\n");
    state.buf = lines.pop() || "";
    for (const line of lines) {
      if (line.trim()) {
        try { state.responses.push(JSON.parse(line)); } catch {}
      }
    }
  });
  return {
    get responses() { return state.responses; },
    clear: () => { state.responses.length = 0; },
  };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("\n--- MCP Server Tests ---\n");

  const serverPath = path.join(__dirname, "..", "dist", "index.js");
  const child = spawn("node", [serverPath], { stdio: ["pipe", "pipe", "pipe"] });

  let stderr = "";
  child.stderr!.on("data", (d: Buffer) => { stderr += d.toString(); });

  const collector = collectNdjsonResponses(child);

  await wait(500);

  // Initialize
  sendMcpMessage(child, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test-client", version: "1.0.0" },
    },
  });

  await wait(1500);

  let pass = 0;
  let fail = 0;
  function test(name: string, condition: boolean, detail?: string) {
    if (condition) { console.log(`  PASS: ${name}`); pass++; }
    else { console.error(`  FAIL: ${name}${detail ? ` — ${detail}` : ""}`); fail++; }
  }

  test("initialize returned a response", collector.responses.length >= 1, `got ${collector.responses.length}. stderr: ${stderr}`);

  if (collector.responses.length > 0) {
    const initResp = collector.responses[0];
    test("response id is 1", initResp.id === 1);
    test("serverInfo name is mock-master", initResp.result?.serverInfo?.name === "mock-master");
    test("protocol version matches", initResp.result?.protocolVersion === "2025-11-25");
    test("has tool capabilities", !!initResp.result?.capabilities?.tools);
  }

  // Send initialized notification
  sendMcpMessage(child, { jsonrpc: "2.0", method: "notifications/initialized" });
  await wait(300);

  // List tools
  collector.clear();
  sendMcpMessage(child, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  await wait(1500);

  test("tools/list returned a response", collector.responses.length >= 1, `got ${collector.responses.length}`);

  if (collector.responses.length > 0) {
    const toolsResp = collector.responses[0];
    const tools: any[] = toolsResp.result?.tools ?? [];
    const toolNames = tools.map((t) => t.name);
    test("has 3 tools", tools.length === 3, `got ${tools.length}: ${toolNames.join(", ")}`);
    test("has mock tool", toolNames.includes("mock"));
    test("has mock_stop tool", toolNames.includes("mock_stop"));
    test("has mock_status tool", toolNames.includes("mock_status"));

    const mockTool = tools.find((t) => t.name === "mock");
    if (mockTool) {
      test("mock tool has description", !!mockTool.description);
      test("mock tool has inputSchema", !!mockTool.inputSchema);
      test("interfaceName is required", mockTool.inputSchema?.required?.includes("interfaceName") === true);
    }
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);

  child.kill();
  if (fail > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("MCP test crashed:", err);
  process.exitCode = 1;
});
