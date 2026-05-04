You have access to these tools from the mock-master MCP server: `mock`, `mock_stop`, `mock_status`.

## Argument Parsing

The user invoked: `/mock $ARGUMENTS`

Parse `$ARGUMENTS` as follows:
- `/mock <InterfaceName> [count]` → start a mock server (or add to existing one)
- `/mock <InterfaceName> [count] --path /api/whatever` → use a custom route path
- `/mock <InterfaceName> [count] --wrap <key>` → wrap list responses as `{ count, [key]: [...] }`
- `/mock <InterfaceName> [count] --singleton` → return a single object (not an array). Use for aggregate/config endpoints like /stats, /health, /dashboard
- `/mock <InterfaceName> [count] --replace` → stop any existing server first
- `/mock stop` → stop the running server
- `/mock status` → check server status
- `/mock` (no arguments) → ask the user which interface they want to mock

If `count` is not provided, default to **10**.
If `$ARGUMENTS` is empty, ask: *"Which interface would you like to mock, and how many records? (e.g. `UserProfile 20`)"* — do not call any tool yet.

## Starting a Mock Server

Call `mock` with:
- `interfaceName`: the exact interface name as typed
- `count`: the parsed integer count
- `sourceDir`: the root directory of the current project
- `routePath`: custom path if `--path` was used (omit otherwise)
- `wrapperKey`: the key name if `--wrap` was used (omit otherwise)
- `singleton`: true if `--singleton` was used (omit otherwise). When singleton, only GET (returns object) and PUT (updates object) are available — no POST, DELETE, or /:id routes
- `replace`: true if `--replace` was used (omit otherwise)

Do not explain what you're about to do. Just call the tool.

**On success**, display exactly this format — nothing more:

For CRUD (default):
```
Mock server running at http://localhost:3001

  GET    /[resource]
  GET    /[resource]/:id
  POST   /[resource]
  PUT    /[resource]/:id
  DELETE /[resource]/:id

[count] records seeded from [InterfaceName]
```

For singleton:
```
Mock server running at http://localhost:3001

  GET    /[resource]      (returns single object)
  PUT    /[resource]      (update the object)

1 record seeded from [InterfaceName] (singleton)
```

Use the actual resource path from the response. Keep it scannable — the developer wants to copy-paste a URL immediately.

If multiple resources are active, list them all.

**On failure**, show the error clearly and suggest a fix if you can infer one (e.g. "Interface `UserProfil` not found — did you mean `UserProfile`?").

## Stopping the Server

Call `mock_stop`. On success, confirm with one line: `Mock server stopped.`

## Status Check

Call `mock_status`. Display the URL and endpoint list if running, or `No mock server is currently running.` if not.

## General Rules

- Never explain what you're doing before calling a tool — just call it
- Never show raw JSON from tool responses
- If the interface name has a typo or isn't found, suggest the closest match from what the tool returns
- Keep all output tight — developers using this are in flow state
