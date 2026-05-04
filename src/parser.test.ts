import { parseInterface } from "./parser";
import * as path from "path";

const fixturesDir = path.join(__dirname, "..", "test-fixtures");

let pass = 0;
let fail = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    pass++;
  } catch (e: any) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${e.message}`);
    fail++;
    process.exitCode = 1;
  }
}

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(msg);
}

console.log("\n--- Parser Tests ---\n");

// ---- Original UserProfile tests ----

test("parses UserProfile interface", () => {
  const schema = parseInterface("UserProfile", fixturesDir);
  assert(schema.name === "UserProfile", `Expected name "UserProfile", got "${schema.name}"`);
  assert(schema.properties.length === 11, `Expected 11 properties, got ${schema.properties.length}`);
});

test("detects correct types", () => {
  const schema = parseInterface("UserProfile", fixturesDir);
  const byName = Object.fromEntries(schema.properties.map((p) => [p.name, p]));

  assert(byName.id.type === "number", `id should be number, got ${byName.id.type}`);
  assert(byName.firstName.type === "string", `firstName should be string, got ${byName.firstName.type}`);
  assert(byName.email.type === "string", `email should be string, got ${byName.email.type}`);
  assert(byName.isActive.type === "boolean", `isActive should be boolean, got ${byName.isActive.type}`);
  assert(byName.createdAt.type === "date", `createdAt should be date, got ${byName.createdAt.type}`);
});

test("detects optional properties", () => {
  const schema = parseInterface("UserProfile", fixturesDir);
  const byName = Object.fromEntries(schema.properties.map((p) => [p.name, p]));

  assert(byName.bio.optional === true, "bio should be optional");
  assert(byName.id.optional === false, "id should not be optional");
});

test("detects array types", () => {
  const schema = parseInterface("UserProfile", fixturesDir);
  const tags = schema.properties.find((p) => p.name === "tags")!;

  assert(tags.type === "array", `tags should be array, got ${tags.type}`);
  assert(tags.items?.type === "string", `tags items should be string, got ${tags.items?.type}`);
});

test("detects enum types", () => {
  const schema = parseInterface("UserProfile", fixturesDir);
  const role = schema.properties.find((p) => p.name === "role")!;

  assert(role.type === "enum", `role should be enum, got ${role.type}`);
  assert(role.values?.includes("admin") === true, `role values should include "admin"`);
  assert(role.values?.includes("user") === true, `role values should include "user"`);
  assert(role.values?.includes("moderator") === true, `role values should include "moderator"`);
});

test("detects nested object types", () => {
  const schema = parseInterface("UserProfile", fixturesDir);
  const address = schema.properties.find((p) => p.name === "address")!;

  assert(address.type === "object", `address should be object, got ${address.type}`);
  assert(address.properties !== undefined, "address should have nested properties");
  assert(address.properties!.length === 5, `address should have 5 properties, got ${address.properties!.length}`);

  const cityProp = address.properties!.find((p) => p.name === "city");
  assert(cityProp?.type === "string", "address.city should be string");
});

test("throws on missing interface", () => {
  let threw = false;
  try {
    parseInterface("NonExistent", fixturesDir);
  } catch {
    threw = true;
  }
  assert(threw, "Should throw for missing interface");
});

// ---- Record<K,V> tests ----

test("parses Record<string, MetricEntry> as record type", () => {
  const schema = parseInterface("DashboardData", fixturesDir);
  const metrics = schema.properties.find((p) => p.name === "metrics")!;

  assert(metrics.type === "record", `metrics should be record, got ${metrics.type}`);
  assert(metrics.valueSchema !== undefined, "metrics should have valueSchema");
  assert(metrics.valueSchema!.type === "object", `metrics valueSchema should be object, got ${metrics.valueSchema!.type}`);
  assert(metrics.valueSchema!.properties !== undefined, "metrics valueSchema should have properties");

  const valueProps = metrics.valueSchema!.properties!;
  const propNames = valueProps.map((p) => p.name).sort();
  assert(JSON.stringify(propNames) === '["change","label","value"]', `expected [change,label,value], got ${propNames}`);
});

test("parses Record<string, string> as record with string values", () => {
  const schema = parseInterface("DashboardData", fixturesDir);
  const tags = schema.properties.find((p) => p.name === "tags")!;

  assert(tags.type === "record", `tags should be record, got ${tags.type}`);
  assert(tags.valueSchema !== undefined, "tags should have valueSchema");
  assert(tags.valueSchema!.type === "string", `tags valueSchema should be string, got ${tags.valueSchema!.type}`);
});

// ---- Nullable union tests ----

test("detects nullable primitive (number | null)", () => {
  const schema = parseInterface("Comment", fixturesDir);
  const parentId = schema.properties.find((p) => p.name === "parentId")!;

  assert(parentId.type === "number", `parentId should be number, got ${parentId.type}`);
  assert(parentId.nullable === true, "parentId should be nullable");
});

test("detects nullable string (string | null)", () => {
  const schema = parseInterface("Comment", fixturesDir);
  const editedAt = schema.properties.find((p) => p.name === "editedAt")!;

  assert(editedAt.type === "string", `editedAt should be string, got ${editedAt.type}`);
  assert(editedAt.nullable === true, "editedAt should be nullable");
});

test("detects nullable object (Address | null)", () => {
  const schema = parseInterface("Comment", fixturesDir);
  const metadata = schema.properties.find((p) => p.name === "metadata")!;

  assert(metadata.type === "object", `metadata should be object, got ${metadata.type}`);
  assert(metadata.nullable === true, "metadata should be nullable");
  assert(metadata.properties !== undefined, "metadata should have properties when non-null");
});

test("non-nullable fields dont have nullable flag", () => {
  const schema = parseInterface("Comment", fixturesDir);
  const text = schema.properties.find((p) => p.name === "text")!;

  assert(!text.nullable, "text should not be nullable");
});

// ---- Summary ----

console.log(`\n${pass} passed, ${fail} failed\n`);

console.log("DashboardData schema:\n");
console.log(JSON.stringify(parseInterface("DashboardData", fixturesDir), null, 2));

console.log("\nComment schema:\n");
console.log(JSON.stringify(parseInterface("Comment", fixturesDir), null, 2));
