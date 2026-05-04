import Anthropic from "@anthropic-ai/sdk";
import { ParsedSchema } from "./parser";

const SYSTEM_PROMPT = `You are a seed data generator for local mock APIs used during frontend development. You return ONLY valid JSON arrays — no markdown fences, no explanation, no extra text.`;

function buildUserPrompt(schema: ParsedSchema, count: number): string {
  const schemaJson = JSON.stringify(schema.properties, null, 2);

  return `You are generating seed data for a local mock API used during frontend development.

Generate exactly ${count} records conforming to this TypeScript interface:

Interface: ${schema.name}
Schema:
${schemaJson}

The schema uses this format: each property has \`name\`, \`type\`, and \`optional\`. Types include:
- \`string\`, \`number\`, \`boolean\`, \`date\` — primitives
- \`enum\` — has a \`values\` array of allowed values
- \`array\` — has \`items\` describing the element type
- \`object\` — has nested \`properties\` array
- \`record\` — a key-value map where keys are strings and values match \`valueSchema\`. Generate as a JSON object with 3-7 realistic string keys (e.g. date strings, slugs, category names — infer from context) mapping to values of the described shape.

## Output Requirements
Return ONLY a valid JSON array of exactly ${count} objects. No markdown, no explanation, no extra text.

## Data Quality Standards

**Realism over randomness.** Each record should feel like it came from a real production database — not a test fixture. A developer will be staring at this data in their UI all day.

**Cross-field consistency is non-negotiable.**
- If a record has \`firstName: "Priya"\` and \`lastName: "Sharma"\`, then \`email\` should be something like \`priya.sharma@gmail.com\`, not \`john123@yahoo.com\`
- If \`createdAt\` and \`updatedAt\` both exist, \`updatedAt\` must be >= \`createdAt\`
- If \`status: "inactive"\` then \`lastLoginAt\` should be older, not recent
- If \`country: "Japan"\` then \`currency\`, \`timezone\`, or \`phone\` should match
- Age fields should align with \`birthDate\` if both exist
- Nested objects must be consistent with their parent (e.g., address.country should match phone format)

**Semantic field awareness.**
- \`id\`: sequential integers starting at 1 (unless the interface clearly expects UUIDs — then use realistic v4 UUIDs)
- Email: realistic format, avoid \`test@test.com\`, \`user1@example.com\` patterns
- Names: diverse — include names from different cultures and backgrounds
- Passwords/tokens: use realistic-looking hashed strings (bcrypt-style \`$2b$10$...\` or hex), never plaintext
- URLs: use plausible slugs and domains, not \`https://example.com/1\`
- Phone numbers: use correct format for the country if known, otherwise E.164
- Addresses: use real-sounding city/state/zip combinations
- Enums: distribute values purposefully — don't just alternate; cluster some values as a real distribution would
- Money/prices: avoid round numbers exclusively; use realistic pricing like \`$24.99\`, not \`$100.00\` every time
- Scores/ratings: skew slightly positive (users who rate tend to rate higher), not uniform distribution
- Text fields: scale length to the field name — \`bio\` is 1-3 sentences, \`title\` is 3-8 words, \`description\` is a short paragraph, \`note\` is brief

**Diversity across the dataset.**
- Vary record "age" — some created today, some from 18 months ago
- Mix active and dormant records
- Include edge cases: a record with a very long name, one with a minimal optional set, one that's clearly a power user
- Names, locations, and demographics should reflect a realistic global user base

**Optional fields:** include in ~70% of records, but don't drop them uniformly — some records should have all optional fields, others very few.

**Arrays:** 1–5 items, but vary the count. Don't make every record have exactly 2 items.

**Numbers:** use domain-appropriate ranges — \`age\` is 18–75, \`rating\` is 1–5, \`price\` won't be negative. Avoid suspiciously round numbers.

**Dates:** ISO 8601 strings. Keep within a realistic window — don't use dates from 1970 or 2099 unless the field name implies it (e.g. \`expiresAt\` can be future-dated).

**CRITICAL — Nullable fields.** Any property in the schema with \`"nullable": true\` MUST be set to \`null\` (the literal JSON null, not the string "null") in approximately 20-30% of records. This is non-negotiable — the frontend is testing null-state UI and needs real nulls in the data. Distribute nulls naturally: don't cluster them all in the first or last records. Some records should have all their nullable fields populated, others should have several nulls.`;
}

function extractJsonArray(text: string): string {
  const trimmed = text.trim();

  if (trimmed.startsWith("[")) {
    return trimmed;
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }

  const bracketStart = trimmed.indexOf("[");
  const bracketEnd = trimmed.lastIndexOf("]");
  if (bracketStart !== -1 && bracketEnd > bracketStart) {
    return trimmed.slice(bracketStart, bracketEnd + 1);
  }

  return trimmed;
}

export async function generateMockData(
  schema: ParsedSchema,
  count: number
): Promise<Record<string, unknown>[]> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY environment variable is not set. " +
        "If you're using Claude Code, this should already be available. " +
        "Otherwise, set it: export ANTHROPIC_API_KEY=your-key"
    );
  }

  const client = new Anthropic({ apiKey });

  const message = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 8192,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: buildUserPrompt(schema, count),
      },
    ],
  });

  const textBlock = message.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("No text response received from Claude API");
  }

  const rawJson = extractJsonArray(textBlock.text);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (e: any) {
    throw new Error(
      `Failed to parse Claude's response as JSON: ${e.message}\n` +
        `Raw response (first 500 chars): ${rawJson.slice(0, 500)}`
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`Expected a JSON array, got ${typeof parsed}`);
  }

  if (parsed.length !== count) {
    console.warn(
      `Warning: requested ${count} records but received ${parsed.length}`
    );
  }

  return parsed as Record<string, unknown>[];
}
