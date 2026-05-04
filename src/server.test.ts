import { startMockServer, MockServerInfo } from "./server";
import http from "http";

const SAMPLE_RECORDS = [
  {
    id: 1,
    firstName: "Priya",
    lastName: "Sharma",
    email: "priya.sharma@gmail.com",
    age: 28,
    isActive: true,
    role: "admin",
    tags: ["typescript", "react"],
    address: { street: "123 Queen St", city: "Toronto", state: "ON", zipCode: "M5H 2N2", country: "Canada" },
    createdAt: "2025-01-15T10:30:00Z",
  },
  {
    id: 2,
    firstName: "Marcus",
    lastName: "Chen",
    email: "marcus.chen@outlook.com",
    age: 34,
    isActive: false,
    role: "user",
    tags: ["python"],
    address: { street: "456 King St", city: "Vancouver", state: "BC", zipCode: "V6B 1A1", country: "Canada" },
    createdAt: "2024-11-20T14:00:00Z",
  },
  {
    id: 3,
    firstName: "Aiko",
    lastName: "Tanaka",
    email: "aiko.tanaka@icloud.com",
    age: 22,
    isActive: true,
    role: "moderator",
    bio: "Full-stack dev based in Tokyo",
    tags: ["rust", "wasm", "go"],
    address: { street: "1-2-3 Shibuya", city: "Tokyo", state: "Tokyo", zipCode: "150-0002", country: "Japan" },
    createdAt: "2025-03-01T08:00:00Z",
  },
];

function fetch(url: string, options: { method?: string; body?: string; headers?: Record<string, string> } = {}): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: options.method ?? "GET",
        headers: {
          "Content-Type": "application/json",
          ...options.headers,
        },
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode ?? 0, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode ?? 0, data: body });
          }
        });
      }
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

let server: MockServerInfo;
let pass = 0;
let fail = 0;

function test(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  PASS: ${name}`);
    pass++;
  } else {
    console.error(`  FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
    fail++;
  }
}

async function main() {
  console.log("\n--- Server Tests ---\n");

  server = await startMockServer({
    interfaceName: "UserProfile",
    records: SAMPLE_RECORDS,
    port: 4567,
  });

  console.log(`Server running at ${server.url}\n`);

  // Test: info endpoint
  const info = await fetch(`${server.url}/`);
  test("GET / returns info", info.status === 200);
  test("info has resources array", Array.isArray(info.data.resources) && info.data.resources.length === 1);
  test("resource shows correct interface", info.data.resources?.[0]?.interface === "UserProfile");

  // Test: list all
  const all = await fetch(`${server.url}/user-profiles`);
  test("GET /user-profiles returns 200", all.status === 200);
  test("returns all 3 records", all.data.length === 3);

  // Test: get by id
  const one = await fetch(`${server.url}/user-profiles/1`);
  test("GET /user-profiles/1 returns 200", one.status === 200);
  test("returns correct record", one.data.firstName === "Priya");

  // Test: 404 for missing
  const missing = await fetch(`${server.url}/user-profiles/999`);
  test("GET /user-profiles/999 returns 404", missing.status === 404);

  // Test: create
  const created = await fetch(`${server.url}/user-profiles`, {
    method: "POST",
    body: JSON.stringify({ firstName: "New", lastName: "User", email: "new@test.com", age: 25 }),
  });
  test("POST /user-profiles returns 201", created.status === 201);
  test("created record has auto id", created.data.id === 4);

  // Verify count increased
  const allAfterCreate = await fetch(`${server.url}/user-profiles`);
  test("count increased to 4 after POST", allAfterCreate.data.length === 4);

  // Test: update
  const updated = await fetch(`${server.url}/user-profiles/1`, {
    method: "PUT",
    body: JSON.stringify({ firstName: "PriyaUpdated" }),
  });
  test("PUT /user-profiles/1 returns 200", updated.status === 200);
  test("record was updated", updated.data.firstName === "PriyaUpdated");

  // Test: delete
  const deleted = await fetch(`${server.url}/user-profiles/1`, { method: "DELETE" });
  test("DELETE /user-profiles/1 returns 200", deleted.status === 200);
  test("delete response confirms deletion", deleted.data.deleted === true);

  const allAfterDelete = await fetch(`${server.url}/user-profiles`);
  test("count decreased to 3 after DELETE", allAfterDelete.data.length === 3);

  // Test: delete missing
  const deleteMissing = await fetch(`${server.url}/user-profiles/1`, { method: "DELETE" });
  test("DELETE missing returns 404", deleteMissing.status === 404);

  await server.stop();
  console.log("Basic CRUD server stopped.\n");

  // ---- Custom route path test ----
  console.log("--- Custom Path Tests ---\n");

  const customServer = await startMockServer({
    interfaceName: "UserProfile",
    records: SAMPLE_RECORDS.slice(0, 2),
    port: 4568,
    routePath: "/api/users",
  });

  const customAll = await fetch(`${customServer.url}/api/users`);
  test("custom path: GET /api/users returns 200", customAll.status === 200);
  test("custom path: returns records", customAll.data.length === 2);

  const customOne = await fetch(`${customServer.url}/api/users/1`);
  test("custom path: GET /api/users/1 works", customOne.status === 200);
  test("custom path: correct record", customOne.data.firstName === "Priya");

  await customServer.stop();
  console.log("Custom path server stopped.\n");

  // ---- Wrapper key test ----
  console.log("--- Wrapper Key Tests ---\n");

  const wrapperServer = await startMockServer({
    interfaceName: "UserProfile",
    records: SAMPLE_RECORDS,
    port: 4569,
    wrapperKey: "users",
  });

  const wrapped = await fetch(`${wrapperServer.url}/user-profiles`);
  test("wrapper: GET returns 200", wrapped.status === 200);
  test("wrapper: response has count", wrapped.data.count === 3);
  test("wrapper: response has wrapperKey array", Array.isArray(wrapped.data.users));
  test("wrapper: array has correct length", wrapped.data.users?.length === 3);

  const unwrappedOne = await fetch(`${wrapperServer.url}/user-profiles/1`);
  test("wrapper: GET /:id still returns flat object", unwrappedOne.data.firstName === "Priya");

  await wrapperServer.stop();
  console.log("Wrapper key server stopped.\n");

  // ---- Multi-interface test ----
  console.log("--- Multi-Interface Tests ---\n");

  const { MockServer: MS } = require("./server");
  const multi = new MS();
  multi.addResource({
    interfaceName: "UserProfile",
    records: SAMPLE_RECORDS.slice(0, 2),
    routePath: "/api/users",
  });
  multi.addResource({
    interfaceName: "Comment",
    records: [
      { id: 1, text: "Great post!", author: "alice" },
      { id: 2, text: "Thanks", author: "bob" },
    ],
    routePath: "/api/comments",
  });
  await multi.start(4570);

  const multiUsers = await fetch(`http://localhost:4570/api/users`);
  test("multi: GET /api/users returns 200", multiUsers.status === 200);
  test("multi: users has 2 records", multiUsers.data.length === 2);

  const multiComments = await fetch(`http://localhost:4570/api/comments`);
  test("multi: GET /api/comments returns 200", multiComments.status === 200);
  test("multi: comments has 2 records", multiComments.data.length === 2);

  const multiInfo = await fetch(`http://localhost:4570/`);
  test("multi: info lists 2 resources", multiInfo.data.resources?.length === 2);

  await multi.stop();
  console.log("Multi-interface server stopped.\n");

  // ---- Singleton mode tests ----
  console.log("--- Singleton Tests ---\n");

  const singletonServer = await startMockServer({
    interfaceName: "DashboardStats",
    records: [
      {
        total_users: 1423,
        active_sessions: 87,
        daily_breakdown: { mon: 120, tue: 140, wed: 135 },
        last_updated: "2025-06-15T10:00:00Z",
      },
    ],
    port: 4571,
    routePath: "/api/stats",
    singleton: true,
  });

  const singleGet = await fetch(`${singletonServer.url}/api/stats`);
  test("singleton: GET returns 200", singleGet.status === 200);
  test("singleton: returns plain object (not array)", !Array.isArray(singleGet.data) && typeof singleGet.data === "object");
  test("singleton: has expected field total_users", singleGet.data.total_users === 1423);
  test("singleton: has nested object daily_breakdown", typeof singleGet.data.daily_breakdown === "object");
  test("singleton: no id injected", singleGet.data.id === undefined);

  // PUT update on singleton
  const singlePut = await fetch(`${singletonServer.url}/api/stats`, {
    method: "PUT",
    body: JSON.stringify({ active_sessions: 92 }),
  });
  test("singleton: PUT returns 200", singlePut.status === 200);
  test("singleton: PUT merges fields", singlePut.data.active_sessions === 92);
  test("singleton: PUT preserves other fields", singlePut.data.total_users === 1423);

  // Verify GET reflects the update
  const singleGetAfterPut = await fetch(`${singletonServer.url}/api/stats`);
  test("singleton: GET after PUT shows update", singleGetAfterPut.data.active_sessions === 92);

  // POST should not exist (404 or method not allowed)
  const singlePost = await fetch(`${singletonServer.url}/api/stats`, {
    method: "POST",
    body: JSON.stringify({ total_users: 9999 }),
  });
  test("singleton: POST not available", singlePost.status === 404);

  // Info endpoint shows singleton flag
  const singleInfo = await fetch(`${singletonServer.url}/`);
  test("singleton: info shows singleton=true", singleInfo.data.resources?.[0]?.singleton === true);
  test("singleton: info shows only 2 endpoints", singleInfo.data.resources?.[0]?.endpoints?.length === 2);

  await singletonServer.stop();
  console.log("Singleton server stopped.\n");

  // ---- Singleton with wrapperKey ----
  console.log("--- Singleton + WrapperKey Tests ---\n");

  const singleWrapServer = await startMockServer({
    interfaceName: "AppConfig",
    records: [{ theme: "dark", language: "en", notifications: true }],
    port: 4572,
    routePath: "/api/config",
    singleton: true,
    wrapperKey: "config",
  });

  const singleWrap = await fetch(`${singleWrapServer.url}/api/config`);
  test("singleton+wrapper: GET returns 200", singleWrap.status === 200);
  test("singleton+wrapper: has wrapper key", singleWrap.data.config !== undefined);
  test("singleton+wrapper: wrapped value is an object", typeof singleWrap.data.config === "object" && !Array.isArray(singleWrap.data.config));
  test("singleton+wrapper: has expected field", singleWrap.data.config.theme === "dark");

  await singleWrapServer.stop();
  console.log("Singleton+wrapper server stopped.\n");

  // ---- Conditional ID injection tests ----
  console.log("--- Conditional ID Tests ---\n");

  const noIdRecords = [
    { name: "Alice", score: 95 },
    { name: "Bob", score: 88 },
  ];
  const noIdServer = await startMockServer({
    interfaceName: "Player",
    records: noIdRecords,
    port: 4573,
    routePath: "/api/players",
  });

  const noIdAll = await fetch(`${noIdServer.url}/api/players`);
  test("conditional-id: records without id get id injected", noIdAll.data[0].id === 1);
  test("conditional-id: second record gets id 2", noIdAll.data[1].id === 2);

  const withIdRecords = [
    { id: "uuid-001", name: "Alice", score: 95 },
    { id: "uuid-002", name: "Bob", score: 88 },
  ];
  const withIdServer = await startMockServer({
    interfaceName: "Player",
    records: withIdRecords,
    port: 4574,
    routePath: "/api/players-existing",
  });

  const withIdAll = await fetch(`${withIdServer.url}/api/players-existing`);
  test("conditional-id: records with existing id keep original", withIdAll.data[0].id === "uuid-001");
  test("conditional-id: second record keeps original id", withIdAll.data[1].id === "uuid-002");

  await noIdServer.stop();
  await withIdServer.stop();
  console.log("Conditional ID servers stopped.\n");

  // ---- Combined: singleton + CRUD on same server ----
  console.log("--- Combined Singleton + CRUD Tests ---\n");

  const { MockServer: MS2 } = require("./server");
  const combo = new MS2();
  combo.addResource({
    interfaceName: "UserProfile",
    records: SAMPLE_RECORDS.slice(0, 2),
    routePath: "/api/users",
  });
  combo.addResource({
    interfaceName: "DashboardStats",
    records: [{ total_users: 500, revenue: 12345.67 }],
    routePath: "/api/stats",
    singleton: true,
  });
  await combo.start(4575);

  const comboUsers = await fetch(`http://localhost:4575/api/users`);
  test("combo: CRUD endpoint returns array", Array.isArray(comboUsers.data));
  test("combo: CRUD has 2 records", comboUsers.data.length === 2);

  const comboStats = await fetch(`http://localhost:4575/api/stats`);
  test("combo: singleton returns plain object", !Array.isArray(comboStats.data) && typeof comboStats.data === "object");
  test("combo: singleton has expected field", comboStats.data.total_users === 500);

  const comboInfo = await fetch(`http://localhost:4575/`);
  test("combo: info lists 2 resources", comboInfo.data.resources?.length === 2);
  const crudResource = comboInfo.data.resources?.find((r: any) => r.interface === "UserProfile");
  const singleResource = comboInfo.data.resources?.find((r: any) => r.interface === "DashboardStats");
  test("combo: CRUD resource has singleton=false", crudResource?.singleton === false);
  test("combo: singleton resource has singleton=true", singleResource?.singleton === true);

  await combo.stop();
  console.log("Combined server stopped.\n");

  // ---- Route collision tests ----
  console.log("--- Route Collision Tests ---\n");

  const { MockServer: MS3 } = require("./server");
  const collide = new MS3();
  collide.addResource({
    interfaceName: "UserProfile",
    records: SAMPLE_RECORDS.slice(0, 1),
    routePath: "/api/users",
  });
  let collisionThrown = false;
  let collisionMsg = "";
  try {
    collide.addResource({
      interfaceName: "Comment",
      records: [{ id: 1, text: "x" }],
      routePath: "/api/users",
    });
  } catch (e: any) {
    collisionThrown = true;
    collisionMsg = e.message;
  }
  test("collision: throws when same routePath registered twice", collisionThrown);
  test("collision: error message mentions existing interface", collisionMsg.includes("UserProfile"));
  test("collision: error message mentions the path", collisionMsg.includes("/api/users"));

  // ---- String ID tests ----
  console.log("\n--- String ID Tests ---\n");

  const stringIdServer = await startMockServer({
    interfaceName: "Document",
    records: [
      { id: "doc-abc", title: "Spec" },
      { id: "doc-xyz", title: "Notes" },
    ],
    port: 4576,
    routePath: "/api/docs",
  });

  const stringIdAll = await fetch(`${stringIdServer.url}/api/docs`);
  test("string-id: existing string ids preserved", stringIdAll.data[0].id === "doc-abc");

  // Reach a string id via the find-by-id route
  const stringIdOne = await fetch(`${stringIdServer.url}/api/docs/doc-abc`);
  test("string-id: GET /:id resolves string id", stringIdOne.status === 200 && stringIdOne.data.title === "Spec");

  // POST should produce a string-style id, not numeric 1
  const stringIdPost = await fetch(`${stringIdServer.url}/api/docs`, {
    method: "POST",
    body: JSON.stringify({ title: "New doc" }),
  });
  test("string-id: POST returns 201", stringIdPost.status === 201);
  test("string-id: POSTed record has string id", typeof stringIdPost.data.id === "string");
  test("string-id: POSTed record id is not numeric 1", stringIdPost.data.id !== 1);

  await stringIdServer.stop();
  console.log("String ID server stopped.\n");

  console.log(`\n${pass} passed, ${fail} failed\n`);

  if (fail > 0) process.exitCode = 1;
}

main().catch(async (err) => {
  console.error("Server test crashed:", err);
  process.exitCode = 1;
});
