#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { parseInterface } from "./parser";
import { generateMockData } from "./generator";
import { MockServer } from "./server";

let activeServer: MockServer | null = null;

const mcp = new McpServer(
  {
    name: "mock-master",
    version: "1.2.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

mcp.registerTool(
  "mock",
  {
    title: "Mock API",
    description:
      "Reads a TypeScript interface and spins up a local mock API server. " +
      "IMPORTANT PARAMETERS — always consider these:\n" +
      "• routePath: ALWAYS set this to match the frontend's expected endpoint (e.g. '/api/users', '/api/stats'). " +
      "If omitted, it auto-generates from the interface name which is rarely what the frontend expects.\n" +
      "• singleton: Set to true for non-collection endpoints that return a single object (e.g. /stats, /health, /config, /dashboard). " +
      "When true, GET returns a plain object (not an array), and only GET + PUT are available (no POST/DELETE/:id).\n" +
      "• wrapperKey: Set when the frontend expects responses wrapped like { users: [...] } instead of a flat array.\n" +
      "• replace: Set to true to tear down the current server and start fresh. Default false adds to existing server.\n" +
      "Can be called multiple times to add multiple interfaces (both CRUD collections and singletons) to the same server.",
    inputSchema: {
      interfaceName: z.string().describe("The name of the TypeScript interface to mock (e.g. UserProfile)"),
      count: z.number().default(10).describe("Number of mock records to generate. For singleton mode, only the first record is used."),
      sourceDir: z.string().default(".").describe("Directory to scan for TypeScript files (default: current directory)"),
      port: z.number().default(3001).describe("Port for the mock server (default: 3001, auto-increments if taken)"),
      routePath: z.string().optional().describe("Custom route path for the endpoint (e.g. '/api/users', '/api/stats'). ALWAYS set this to match what the frontend fetches. If omitted, auto-generates from the interface name."),
      wrapperKey: z.string().optional().describe("Wraps GET-list response as { count, [wrapperKey]: [...] }. Use when frontend expects named array wrapper."),
      singleton: z.boolean().default(false).describe("If true, endpoint returns a single object (not an array). Use for aggregate/config endpoints like /stats, /health, /dashboard. Only GET and PUT are available in singleton mode."),
      replace: z.boolean().default(false).describe("If true, stop any existing server and start fresh. If false (default), add to existing server."),
    },
  },
  async ({ interfaceName, count, sourceDir, port, routePath, wrapperKey, singleton, replace }) => {
    try {
      if (replace && activeServer) {
        try { await activeServer.stop(); } catch {}
        activeServer = null;
      }

      const schema = parseInterface(interfaceName, sourceDir);
      const effectiveCount = singleton ? 1 : count;
      const records = await generateMockData(schema, effectiveCount);

      if (!activeServer || !activeServer.isRunning()) {
        activeServer = new MockServer();
      }

      const info = activeServer.addResource({
        interfaceName,
        records,
        routePath,
        wrapperKey,
        singleton,
      });

      if (!activeServer.isRunning()) {
        await activeServer.start(port);
      }

      const routeList = info.endpoints
        .map((r) => `  ${r.method.padEnd(6)} ${activeServer!.url}${r.path}`)
        .join("\n");

      const allResources = activeServer.getResources();
      const resourceSummary = allResources.length > 1
        ? `\n\nAll active resources (${allResources.length}):\n` +
          allResources.map((r) => `  ${r.interfaceName} → ${r.routePath} (${r.recordCount} records)`).join("\n")
        : "";

      const modeLabel = singleton ? "singleton" : `${records.length} records`;

      return {
        content: [
          {
            type: "text" as const,
            text: [
              `Mock API is live!`,
              ``,
              `Interface: ${interfaceName} (${schema.properties.length} fields)`,
              `Mode:      ${singleton ? "singleton (single object)" : "collection (CRUD)"}`,
              `Records:   ${modeLabel}`,
              `Base URL:  ${activeServer.url}`,
              ``,
              `Endpoints:`,
              routeList,
              resourceSummary,
              ``,
              `To test: curl ${activeServer.url}${info.routePath}`,
            ].join("\n"),
          },
        ],
      };
    } catch (error: any) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error: ${error.message}`,
          },
        ],
        isError: true,
      };
    }
  }
);

mcp.registerTool(
  "mock_stop",
  {
    title: "Stop Mock Server",
    description: "Stops the currently running mock API server and all its resources.",
  },
  async () => {
    if (!activeServer || !activeServer.isRunning()) {
      return {
        content: [{ type: "text" as const, text: "No mock server is currently running." }],
      };
    }

    const url = activeServer.url;
    try {
      await activeServer.stop();
    } catch {}
    activeServer = null;

    return {
      content: [{ type: "text" as const, text: `Mock server at ${url} has been stopped.` }],
    };
  }
);

mcp.registerTool(
  "mock_status",
  {
    title: "Mock Server Status",
    description: "Shows the status and endpoints of the currently running mock API server.",
  },
  async () => {
    if (!activeServer || !activeServer.isRunning()) {
      return {
        content: [{ type: "text" as const, text: "No mock server is currently running." }],
      };
    }

    const resources = activeServer.getResources();
    const lines = resources.flatMap((r) => [
      `${r.interfaceName} → ${r.routePath} (${r.recordCount} records)`,
      ...r.endpoints.map((e) => `  ${e.method.padEnd(6)} ${activeServer!.url}${e.path}  — ${e.description}`),
      "",
    ]);

    return {
      content: [
        {
          type: "text" as const,
          text: [`Mock server running at ${activeServer.url}`, ``, ...lines].join("\n"),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await mcp.connect(transport);
}

main().catch((error) => {
  console.error("Failed to start Mock-Master MCP server:", error);
  process.exit(1);
});
