# Service platform: map

## Owns

- The shared plumbing below every module: config (`GitHubSite`, `addressToOpen`), database (pool with a query observer, `DedicatedConnections` outside the pool for SQL The Office didn't write, `drizzle-calls.ts`, `query-count.ts`, the read scope, fan-out, page SQL), domain events (`EventBus`), earlier-records claims.
- HTTP (`configureHttp`, `OfficeAddresses`, `securityHeaders`, `refuseAmbiguousPaths`, `SignInGuard`, `officeActionRoutes`, `ContractPipe`, `uploadBody`), the event stream and `WebSocketRoutes`.
- The Office data directory, `OfficeTestInstance` (`test-instance/`), `KeyedLocks`, the `Schedule` (`TimerSchedule`, tests' `ManualSchedule`).
- Images rules (`images/`, `imageContent`), files (`resolvedInside`, `byte-ranges.ts`), reading a file for an Office tool (`file-reading/`: lines, slices and searches, a PDF's text, a zip's files, the answers' words and budget, shared by `read_attachment` and `read_files_space_file`), the office day (`office-day.ts`), the MCP client (`mcp/`, `McpClient`, `startProgram`, `ProgramStdioTransport`).
- The workstation (`workstation/`), the knowledge base (`knowledge-base/`), OS differences (`os/`), telemetry (`telemetry/`, `BundledGrafana`), System health (`system-health/`), the web app's serving.
- Patterns other maps point to:
  - Paging (`paging/page.ts`, `http/page-cursors.ts`, `database/page-sql.ts`): newest first by `(at, id)`, `PAGE_SIZE` 30, read one past the page (`pageOf`), opaque base64url cursor as `?after=`, an index on `(…, at desc, id desc)`, `{ rows, next, total }`.
  - The read scope (`database/read-scope.ts`): `readOnce(readKey(…), read)` shares one read per key within a GET/HEAD request (`readOncePerRequest`) or `inReadScope`; `forgettingReads(write)` drops the scope's reads.
  - Fan-out (`database/fan-out.ts`): `readEach` reads at most `READS_AT_ONCE` (4) at a time; `onceByKey` shares what items share.

## Talks to

- Nothing above it: modules use it. What a module may use is in the [module template](../../docs/module-template.md). Operating-system differences live only in `os/`.

## Traps

- The real server's idle timeouts (`http/idle-connections.ts`) are set in `office.ts`'s `createApp`; the e2e app's own `createApp` sets its longer one, so never set them in `serve`, which runs after both.
- `EventBus.publish` waits for async handlers (a failing one stops neither the others nor the publisher): a long reaction runs in the background.
- `web-app/`'s `PageScriptAllowance` is a port the composition root binds to the page bridge's `SharedTabs`: only an app address of an allowed signed-in device gets `'unsafe-eval'`; the platform never imports the module.
- A new fan-out over an unbounded collection goes through `readEach`, never a bare `Promise.all`; a fan-out within each item runs one at a time.
- Reads through `readOnce` are shared: never change one. Every writer of a table read through it (a new writer too) runs through `forgettingReads`. Work a request leaves running inherits its scope until the response closes. A read in a transaction never uses the scope.
- Holds of several rows take them in one order (by id); `retriedTransaction` runs again after a deadlock or serialization failure.
- The pool wrap times only `connect` (wrapping `pool.query` counts twice). `pool.query` sends from `connect`'s callback, in the async context of whoever released the client: take what belongs to the caller (its stack, its `query-count.ts` count) at the call. drizzle-orm is pinned exactly: `drizzle-calls.ts` patches its builders, `drizzle-calls.test.ts` fails when an upgrade moves one.
- A `WebSocketRoutes` handler owns its client's messages; a throw closes it with 1011. A thread-scoped type reaches only subscriptions scoped to its payload's `threadId`; unscoped gets nothing, silently.
- The sign-in guard judges by the route Nest matched, never the path; open routes are `@OpenWithoutSignIn()`.
- Start a user-named program through `startProgram`, never the SDK's stdio transport; `ProgramStdioTransport` ends the tree and waits for `close` (at most 2 s). A local MCP server gets no Office variables. Test MCP servers are `mcp/fake-*.fixtures.ts`.
- A tree is ended by the `startedProcess` noted as `spawn` returns, never a bare id, so an id an ended process had is never another's tree.
- An AsyncLocalStorage lives at module level, one per concern, never one per instance: on Node 22 each stays enabled and every promise copies its store (`locks/keyed-locks.ts`).
- A test checking a process ended later than right after uses `isMarkedRunning` with a `processMark`.
- `TimerSchedule` waits for a running job in `beforeApplicationShutdown`, before the database closes. `OFFICE_UPDATE_FOLDER` is set by the launcher alone.
- The bundled Grafana starts or stops only from `office.ts` and the telemetry routes; tests bind `ScriptedBundledGrafana`. It touches only `the-office-grafana`; without its compose file `state()` is `absent` with no Docker call.
- Own endpoint's Grafana address and token apply at once, outside `TelemetryInEffect`.
- Most requests' traces aren't kept, and a span inside a request goes with it: work whose trace must be kept uses `Telemetry.inTrace` or `inKeptSpan`, never `inSpan` (spec §5.2, Which traces are kept).
- Metric attributes are names with few values, never ids (spec §5.2). A test reading a log record's trace after an await needs `AsyncLocalStorageContextManager`.
- `resolvedInside` is how a folder's file is read: a link an Agent planted never reads as the folder's own.
- A secret file or folder goes through `files/owner-only-files.ts`, never a bare `mode: 0o600`, and the restriction is set before the secret is written (spec §6, Owner-only files). `OwnerOnlyOfficeData` restricts the engines' and sessions' folders at each start; tests check with `isOwnerOnly`.
- A call to another machine goes through `ExternalCalls.run`, never `Telemetry.inSpan`, which puts an error's message (git's stderr, a URL) on the span. A returned failure needs `sayOutcome`; names come only from `external-call-names.ts`.
- `officeDayOf`/`officeDayBounds` are the one definition of the office day.
- A `ToWebEvent` may give undefined, keeping an event inside the service. The web app's files are served by middleware (System health counts them Unmatched).
- `KnowledgeBaseModule` is global, held by `AppModule` and every test app.

## Spec

- [5.1 Shape](../../../../docs/spec/5.1-shape.md), [5.2 Stack](../../../../docs/spec/5.2-stack.md), [5.3 Modules](../../../../docs/spec/5.3-modules.md), [2.10 Users and signing in](../../../../docs/spec/2.10-users-and-signing-in.md), [2.11.3 System health](../../../../docs/spec/2.11.3-system-health.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`
- `apps/service/src/modules/actions`
- `apps/service/src/modules/activity`
- `apps/service/src/modules/busy-work`
- `apps/service/src/modules/conversations`
- `apps/service/src/modules/devices`
- `apps/service/src/modules/engine`
- `apps/service/src/modules/experiments`
- `apps/service/src/modules/files`
- `apps/service/src/modules/github`
- `apps/service/src/modules/installed-apps`
- `apps/service/src/modules/mcp-servers`
- `apps/service/src/modules/notifications`
- `apps/service/src/modules/office-identity`
- `apps/service/src/modules/office-updates`
- `apps/service/src/modules/page-bridge`
- `apps/service/src/modules/people`
- `apps/service/src/modules/pipelines`
- `apps/service/src/modules/projects`
- `apps/service/src/modules/prompt-templates`
- `apps/service/src/modules/routines`
- `apps/service/src/modules/run-environments`
- `apps/service/src/modules/shelf-tools`
- `apps/service/src/modules/skills`
- `apps/service/src/modules/telemetry`
- `apps/service/src/modules/test-instances`
- `apps/service/src/modules/users`
- `apps/service/src/modules/work`
- `apps/service/src/modules/workstation`

## Domain events

- `websocket/event-stream.fixtures.ts`: LampLit, LampDimmed, LampLitFor

## HTTP routes (under `/api`)

- `GET /health`: HealthController.report

## Files

[FILES.md](FILES.md) lists every file with what it exports.
