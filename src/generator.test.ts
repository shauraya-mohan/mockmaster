import { parseInterface } from "./parser";
import { generateMockData } from "./generator";
import * as path from "path";

const fixturesDir = path.join(__dirname, "..", "test-fixtures");

async function main() {
  console.log("\n--- Generator Test ---\n");

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("FAIL: ANTHROPIC_API_KEY is not set. Skipping generator test.");
    console.error("  Set it with: export ANTHROPIC_API_KEY=your-key");
    process.exitCode = 1;
    return;
  }

  const schema = parseInterface("UserProfile", fixturesDir);
  console.log("Parsed schema for UserProfile successfully.");
  console.log(`Properties: ${schema.properties.map((p) => p.name).join(", ")}\n`);

  console.log("Generating 5 mock records via Claude API...\n");
  const records = await generateMockData(schema, 5);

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

  test("returned an array", Array.isArray(records));
  test("correct count", records.length === 5, `got ${records.length}`);

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    test(`record[${i}] has id`, r.id !== undefined);
    test(`record[${i}] has firstName (string)`, typeof r.firstName === "string");
    test(`record[${i}] has email (string)`, typeof r.email === "string");
    test(`record[${i}] has age (number)`, typeof r.age === "number");
    test(`record[${i}] has isActive (boolean)`, typeof r.isActive === "boolean");
    test(
      `record[${i}] has valid role`,
      ["admin", "user", "moderator"].includes(r.role as string),
      `got "${r.role}"`
    );
    test(`record[${i}] has tags (array)`, Array.isArray(r.tags));
    test(
      `record[${i}] has address (object)`,
      typeof r.address === "object" && r.address !== null
    );
  }

  const emailPattern = /@/;
  const emailsValid = records.every(
    (r) => typeof r.email === "string" && emailPattern.test(r.email)
  );
  test("all emails contain @", emailsValid);

  const uniqueRoles = new Set(records.map((r) => r.role));
  test("roles have some variety", uniqueRoles.size >= 2, `only ${uniqueRoles.size} unique role(s)`);

  const uniqueNames = new Set(records.map((r) => r.firstName));
  test("firstNames are diverse", uniqueNames.size >= 3, `only ${uniqueNames.size} unique name(s)`);

  console.log(`\n${pass} passed, ${fail} failed\n`);

  console.log("Sample records:\n");
  console.log(JSON.stringify(records.slice(0, 2), null, 2));

  if (fail > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Generator test crashed:", err);
  process.exitCode = 1;
});
