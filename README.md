# mockmaster

> Your TypeScript interface, but it's a real REST API. In one command.

```
/mock UserProfile 20
```

That's it. Mockmaster reads `UserProfile` from your codebase, asks Claude for 20 realistic records, and spins up `http://localhost:3001/user-profiles` with full CRUD. Now your frontend has a backend. You're welcome.

[![npm](https://img.shields.io/npm/v/@shaurayam/mockmaster.svg)](https://www.npmjs.com/package/@shaurayam/mockmaster)
[![license](https://img.shields.io/npm/l/@shaurayam/mockmaster.svg)](LICENSE)
[![node](https://img.shields.io/node/v/@shaurayam/mockmaster.svg)](package.json)

---

## The pain you already know

Your designer just shipped the new dashboard. Your PM is asking for a demo Friday. Your backend teammate is "almost done" with the API. So you do the dance:

1. Write a TypeScript interface for the data shape
2. Open Claude, beg for some fake JSON
3. Paste it into `mock.json`
4. Wire up `json-server` and pray it picks the right port
5. Two days later, the schema changes — start over from step 1

Five steps. Every. Single. Time.

Mockmaster collapses all of it into one line. The interface is the source of truth. The data is contextually believable (Priya Sharma's email actually looks like priya.sharma@gmail.com, not `user1@test.com`). The server boots in under a second. When you change the interface, you re-run one command and you're good.

## 30-second demo

You have this in your codebase:

```typescript
interface UserProfile {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  role: "admin" | "user" | "moderator";
  bio?: string;
  createdAt: Date;
}
```

You ask Claude (or Cursor) to mock it. A second later:

```bash
$ curl http://localhost:3001/user-profiles | jq '.[0]'
{
  "id": 1,
  "firstName": "Priya",
  "lastName": "Sharma",
  "email": "priya.sharma@gmail.com",
  "role": "admin",
  "bio": "Frontend engineer who actually likes CSS.",
  "createdAt": "2025-08-14T09:23:00Z"
}
```

GET, POST, PUT, DELETE all work. State sticks for the session. Refresh your dashboard.

## Install

```bash
npm install -g @shaurayam/mockmaster
```

The binary is `mockmaster` — that's what you type to run it. The scoped name is just how npm knows where to fetch it.

## Wire it into your AI tool

Mockmaster is an MCP server. Plug it into anything that speaks MCP — Claude Code, Cursor, Claude Desktop, etc.

### Cursor

Settings → Tools & MCP → Add Custom MCP, paste:

```json
{
  "mcpServers": {
    "mockmaster": {
      "command": "mockmaster",
      "env": {
        "ANTHROPIC_API_KEY": "sk-ant-..."
      }
    }
  }
}
```

### Claude Code

Add to `.claude/mcp.json`:

```json
{
  "mcpServers": {
    "mockmaster": {
      "command": "mockmaster"
    }
  }
}
```

Claude Code already has your Anthropic key, so you can skip the `env` block.

### Slash command (optional, Claude Code)

If you want `/mock UserProfile 20` to work as a slash command:

```bash
mkdir -p .claude/commands
curl -o .claude/commands/mock.md https://raw.githubusercontent.com/shauraya-mohan/mockmaster/main/slash-command/mock.md
```

(That's the GitHub repo, which is just `mockmaster` — no scope on GitHub.)

## Cookbook

Ask Claude (or whatever's holding the MCP) for these in plain English. The tool figures out the parameters.

### "I just want a list"

> Mock the `UserProfile` interface from `./src/types.ts` with 10 records.

You get `GET /user-profiles` returning an array. Done.

### "My API has stats / config / health endpoints"

These return a single object, not a list. Pass `singleton: true`.

> Mock `DashboardStats` as a singleton at `/api/stats`.

`GET /api/stats` now returns a plain object. No `id` injected. Frontend `response.totalUsers` works.

### "My API wraps things in `{ data: [...] }`"

Set a `wrapperKey`.

> Mock `Comment` at `/api/comments` with wrapperKey `"comments"`.

Now `GET /api/comments` returns `{ count: 10, comments: [...] }`.

### "I have a real API with multiple resources"

Just call `mock` repeatedly. Each call adds another resource to the same server, on the same port.

> 1. Mock `User` at `/api/users` with 25 records
> 2. Mock `Post` at `/api/posts` with 100 records, wrapperKey "posts"
> 3. Mock `AppConfig` at `/api/config` as a singleton

One server, three endpoints, all live.

### "Throw it all away and start over"

> Replace the current mock with a fresh `UserProfile` mock.

Pass `replace: true` and the existing server gets stopped before the new one starts.

### "Where's it actually serving?"

Ask for `mock_status`. Or just `curl http://localhost:3001/` to get a directory listing.

## What it understands

Mockmaster parses your TypeScript with `ts-morph` (real AST, not regex). It handles:

- Primitives — `string`, `number`, `boolean`, `Date`
- Arrays — `string[]`, `MyType[]`, even `MyType[][]`
- Nested objects and interface references
- Enums (string and numeric)
- Union literals — `"admin" | "user" | "moderator"`
- Optional properties — `bio?: string`
- Nullable unions — `string | null`, `MyType | null`
- `Record<string, T>` — yes, even when `T` is another interface
- Utility types — `Partial<T>`, `Pick<T, "x" | "y">`, etc.

If you've got a type that doesn't work, open an issue. We treat that as a bug.

## The data is actually good

Claude generates with a 60-line system prompt that includes things like:

- "If `firstName: 'Priya'`, the email should be `priya.sharma@...`, not `john123@yahoo.com`"
- "If `createdAt` and `updatedAt` both exist, `updatedAt >= createdAt`"
- "Distribute enum values realistically — don't just alternate"
- "Names should reflect a global user base, not just one country"
- "Avoid `test@test.com`, `user1@example.com` patterns"
- "Money values like `$24.99`, not always `$100.00`"

Result: fake data your eyes don't reject. You can demo with this.

## MCP tool reference

| Tool | What it does |
|------|--------------|
| `mock` | Parse an interface, generate data, mount the routes |
| `mock_stop` | Tear down the server |
| `mock_status` | List active resources and URLs |

### `mock` parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `interfaceName` | string | required | The TypeScript interface name |
| `count` | number | `10` | How many records (ignored in singleton mode) |
| `sourceDir` | string | `"."` | Where to scan for `.ts` files |
| `port` | number | `3001` | Auto-increments if taken |
| `routePath` | string | auto | Custom path like `/api/users`. Default kebab-cases the interface name. |
| `wrapperKey` | string | none | Wraps list as `{ count, [key]: [...] }` |
| `singleton` | boolean | `false` | Returns a single object. Use for `/stats`, `/config`, `/health` |
| `replace` | boolean | `false` | Stop the existing server before starting fresh |

## Try it without an LLM

You don't strictly need Claude/Cursor to call this. The package ships a CLI:

```bash
ANTHROPIC_API_KEY=sk-ant-... mockmaster
```

This launches the MCP server on stdio. You can talk to it directly with JSON-RPC if you like pain. Most people just use it through an LLM tool.

## Tech stack

- **ts-morph** — TypeScript AST parsing
- **@anthropic-ai/sdk** — Claude for the data
- **Express** + **lowdb** — local REST server, in-memory state
- **@modelcontextprotocol/sdk** — MCP plumbing
- **Zod** — input validation

## Roadmap / known limits

Honest stuff:

- **Nullable null generation is flaky.** Claude has a strong bias toward populating fields, so `T | null` types often come back fully populated when they should sometimes be `null`. Workaround: ask explicitly for "nulls in some records" in the prompt.
- **Singleton PUT is a shallow merge.** Nested objects get replaced, not deep-merged.
- **No persistence.** Restart the server, lose your changes. By design — these are mocks.
- **No CI yet.** Tests run locally (`npm test`, 92 passing) but there's no GitHub Actions workflow.

If any of these block you, open an issue and tell me. Real usage drives priorities.

## Testing

```bash
npm test                # parser + server + MCP integration (no API key needed)
npm run test:generator  # full Claude generation test (needs ANTHROPIC_API_KEY)
```

There's also a tiny `test-ui/index.html` you can open in a browser to poke a running mock server with buttons.

## Contributing

PRs welcome. The codebase is small (under 1k lines) and the test coverage is decent. Easy stuff to start with: better nullable generation, a CHANGELOG, GitHub Actions CI, more utility-type coverage.

## License

MIT. See [LICENSE](LICENSE).

---

Built by [Shauraya Mohan](https://github.com/shauraya-mohan). Powered by Claude. Designed to delete itself when you don't need it anymore.
