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

## Domain events

- `websocket/event-stream.fixtures.ts`: LampLit, LampDimmed, LampLitFor

## HTTP routes (under `/api`)

- `GET /health`: HealthController.report

## Files

### ./

- `office-day.ts`: OFFICE_DAY_PATTERN, officeDayOf, OfficeDayBounds, officeDayBounds
- Tests: office-day.test.ts

### config/

- `address-to-open.ts`: addressToOpen
- `github-site.ts`: GitHubSite, GITHUB_SITE, gitHubSshHostOf, gitHubMetaUrlOf
- `invalid-office-config-error.ts`: ConfigProblem, InvalidOfficeConfigError
- `office-config.fixtures.ts`: port, databaseUrl, officeDataDirectory, defaultOfficeDataDirectory, platformDefaults, readProblems
- `office-config.ts`: OfficeConfig, OfficeConfigDefaults, EnvironmentVariables, readOfficeConfig, readDatabaseUrl, isOfficeOwnVariable
- `office-env-file.ts`: OFFICE_ENV_FILE
- Tests: office-config.full.test.ts, office-config.test.ts

### database/

- `database-health.ts`: DatabaseState, DatabaseHealth
- `database-lifecycle.ts`: DatabaseLifecycle
- `database-pool.ts`: DATABASE_POOL, DATABASE_QUERY_OBSERVER, DatabaseQueryObserver, createDatabasePool
- `database.module.ts`: DatabaseOptions, DatabaseModule
- `database.ts`: Database, DATABASE
- `dedicated-connections.ts`: DedicatedConnections
- `drizzle-calls.ts`: drizzleCall, captureCall, captureDrizzleCalls, missingDrizzleMethods
- `fan-out.ts`: READS_AT_ONCE, readEach, onceByKey
- `migrations.ts`: runPendingMigrations
- `page-sql.ts`: afterCursor, newestFirst
- `query-count.ts`: QueryCount, startCountingQueries, queryCountOfCaller
- `read-scope.ts`: inReadScope, startInReadScope, readOnce, readKey, forgettingReads
- `retried-transaction.ts`: DatabaseTransaction, retriedTransaction, isRetriedFailure
- `root-cause-message.ts`: rootCauseMessage, failureMessage, stackWithRootCause
- Tests: database-pool.test.ts, database.module.test.ts, drizzle-calls.test.ts, fan-out.test.ts, read-scope.test.ts, retried-transaction.test.ts, root-cause-message.test.ts

### earlier-records/

- `earlier-records.module.ts`: EarlierRecordsModule
- `earlier-records.ts`: EarlierRecordsClaim, EarlierRecords

### events/

- `domain-event.ts`: DomainEvent, DomainEventClass
- `event-bus.ts`: EventHandler, Unsubscribe, EventBus
- `events.module.ts`: EventsModule
- `tool-behind.ts`: ToolBehind, runWithToolBehind, toolBehind, toolWrittenAfter
- Tests: event-bus.test.ts

### external-calls/

- `call-outcome.ts`: CallFailureReason, CallOutcome, ANSWERED, ABORTED, failedCall, outcomeOfError, outcomeOfHttp, outcomeOfProgram
- `external-call-names.ts`: EXTERNAL_CALLS, ExternalService, ExternalOperation, ExternalCallName
- `external-calls.fixtures.ts`: externalCallsForTests, RecordedCall, recordingExternalCalls
- `external-calls.module.ts`: ExternalCallsModule
- `external-calls.ts`: ProjectHint, ProjectNameLookup, ExternalCall, NamedExternalCall, ExternalCallRecorder, SayOutcome, ExternalCalls
- Tests: external-calls.test.ts

### file-reading/

- `lines-part.ts`: linesPartOf, wholeOf
- `pdf-text.ts`: pdfTextOf, pdfPagesOf
- `reading-answers.ts`: TOOL_ANSWER_BUDGET, LINES_HEADING_ROOM, ZIP_ENTRY_HEADING_ROOM, ReadingRefused, READING_INPUT_SHAPE, ReadingAsked, lineReading, linesBudget, zipEntryLinesBudget, linesWords, pdfTextWords, zipEntriesWords, zipEntryOpening, NO_PDF_TEXT, UNREADABLE_FILE, fileCountWords, baseNameOf, MODEL_PICTURE_MEDIA_TYPES
- `text-lines.ts`: DEFAULT_LINE_COUNT, MAX_LINE_COUNT, DEFAULT_CONTEXT_LINES, MAX_CONTEXT_LINES, LineReading, LinesPart, LineReader, lineReader, lineCountWords, wholeCharactersIn
- `text-part.ts`: TextPart, textPartOf
- `zip-reading.ts`: ZipEntry, ZipUnreadable, zipEntryLine, zipEntriesOf, zipEntryOf
- Tests: text-lines.full.test.ts, text-part.test.ts

### files/

- `byte-ranges.ts`: ByteRange, RangeAsked, RangeNotSatisfiable, resolveRange, parseRangeHeader
- `owner-only-files.ts`: ownerOnlyFolder, restrictExistingToOwner, writeOwnerOnlyFile, replaceOwnerOnlyFile
- `read-log-from.ts`: LogSlice, readLogFrom
- `resolved-inside.ts`: ResolvedInside, resolvedInside
- Tests: owner-only-files.test.ts, resolved-inside.test.ts

### health/

- `health.controller.ts`: HealthController
- `health.module.ts`: HealthModule
- Tests: health.controller.test.ts

### http/

- `api-path.ts`: apiRoutePathOf, isApiPath, isAmbiguousPath
- `configure-http.ts`: HTTP_APPLICATION_OPTIONS, configureHttp
- `content-disposition.ts`: dispositionOf
- `contract-pipe.ts`: ContractPipe
- `fetch-failure.ts`: fetchFailure
- `idle-connections.ts`: IDLE_CONNECTION_TIMEOUT_MS, HEADERS_TIMEOUT_MS, keepIdleConnectionsOpen
- `local-requests.ts`: RequestAddressing, AddressKind, RequestAddress, localRequestRefusal, requestAddressOf, addressingOf
- `office-action-routes.ts`: OfficeActionRoutes, officeActionRoutes
- `office-addresses.ts`: OfficeAddresses
- `page-cursors.ts`: cursorText, toPageResponse, pageRequested, cursorFrom
- `query-text.ts`: textOrUndefined
- `ranged-content.ts`: RangeNotSatisfiableFilter, answerRange
- `reads-per-request.ts`: readOncePerRequest
- `request-access.module.ts`: RequestAccessOptions, RequestAccessModule
- `request-access.ts`: refuseNonLocalRequests, refuseAmbiguousPaths, identifySignedIn
- `requests-per-address.ts`: RequestsPerAddress, addressKeyOf
- `sandboxed-html.ts`: OWN_ORIGIN_CONNECTIONS_ONLY, SANDBOXED_HTML_CONTENT_SECURITY_POLICY, SANDBOXED_HTML_HEADERS
- `security-headers.ts`: SECURITY_HEADERS, securityHeaders
- `sign-in-guard.ts`: OpenWithoutSignIn, SignInGuard
- `signed-in-requests.fixtures.ts`: SIGNED_IN_FOR_TESTS, ANOTHER_SIGNED_IN_FOR_TESTS, signedInAs, EveryoneSignedIn, everyoneSignedIn
- `signed-in-requests.ts`: SignedInUser, SignedIn, userOf, SignedInRequests, rememberSignedIn, rememberSignInUnchecked, signedInOfRequest, isSignInUnchecked, SIGN_IN_FIRST
- `upload-body.ts`: uploadBody, uploadedBytes
- Tests: configure-http.test.ts, content-disposition.full.test.ts, contract-pipe.test.ts, idle-connections.test.ts, local-requests.test.ts, requests-per-address.test.ts

### images/

- `image-content.ts`: imageContent
- `image-folder.ts`: ImageFolder
- `image-rules.ts`: IMAGE_MEDIA_TYPES, ImageMediaType, IMAGE_SIZE_LIMIT, IMAGE_TOO_LARGE, ImageReading, readImage, mediaTypeOf, pictureMediaTypeOf
- Tests: image-rules.full.test.ts

### knowledge-base/

- `knowledge-base.module.ts`: KnowledgeBaseModule
- `knowledge-base.ts`: KnowledgeBase
- Tests: knowledge-base.test.ts

### locks/

- `keyed-locks.ts`: OnWait, KeyedLocks
- Tests: keyed-locks.test.ts

### mcp/

- `fake-mcp-servers.fixtures.ts`: FAKE_STDIO_MCP_SERVER, FAKE_STDIO_MCP_TOOLS, fakeStdioMcpServer, FAKE_HTTP_MCP_TOOLS, FakeHttpMcpServer, startFakeHttpMcpServer
- `fake-stdio-mcp-server.fixtures.ts`
- `mcp-client.module.ts`: McpClientModule
- `mcp-client.ts`: McpServerLaunch, McpTool, McpToolContent, McpToolResult, McpRequestOptions, McpConnection, McpClient, McpServerFailure
- `program-stdio-transport.ts`: ProgramStdioTransport
- `sdk-mcp-client.ts`: SdkMcpClient
- Tests: sdk-mcp-client.full.test.ts, sdk-mcp-client.test.ts

### office-data/

- `office-data-directory.ts`: OfficeDataFolder, OfficeDataDirectory
- `office-data.module.ts`: OfficeDataModule
- `owner-only-office-data.ts`: OwnerOnlyOfficeData
- Tests: owner-only-office-data.test.ts

### office-reach/

- `office-reach-config.ts`: OfficeReachConfig
- `office-reach.module.ts`: OfficeReachModule

### os/

- `codex-build.ts`: codexBuild
- `current-operating-system.ts`: currentOperatingSystem, processorArchitecture
- `linux-processes.ts`: LinuxProcess, hasEnded, processFromStat, runningInGroup, runningDescendants, hasProcessEnded
- `linux.ts`: linux
- `operating-system.ts`: OperatingSystem, FileOwner, SshPrograms, UserEnvironment
- `owner-only.fixtures.ts`: isOwnerOnly
- `path-rules.ts`: PathRules, PathEntry, PathLimits, pathLengthProblem
- `print-file-command.ts`: printFileCommand, shQuoted
- `process-trees.fixtures.ts`: isRunning, processMark, isMarkedRunning, commandLinesHolding
- `process-trees.ts`: RunningProcess, StartedProcess, startedProcess, ProcessTrees
- `program.ts`: Program, startProgram, isOnPath
- `shell.ts`: ShellProgram, Shell, ShellInvocation, FailedShellCommand
- Tests: codex-build.test.ts, current-operating-system.full.test.ts, current-operating-system.test.ts, linux-processes.full.test.ts, linux.full.test.ts, linux.test.ts, program.full.test.ts, program.test.ts

### paging/

- `page.ts`: PageCursor, PageRequest, Page, pageOf, mapPage

### schedule/

- `schedule.fixtures.ts`: ManualSchedule
- `schedule.module.ts`: ScheduleModule
- `schedule.ts`: ScheduledJob, Wait, Schedule
- `timer-schedule.ts`: TimerSchedule
- Tests: timer-schedule.full.test.ts, timer-schedule.test.ts

### streams/

- `async-channel.ts`: AsyncChannel
- Tests: async-channel.test.ts

### system-health/

- `call-site.ts`: callSiteOf
- `duration-histogram.ts`: DurationHistogram
- `last-hour-table.ts`: LastHourFigures, LastHourTable
- `office-process.ts`: EventLoopDelay, OfficeProcess, NodeOfficeProcess
- `request-recording.ts`: RequestRecords, recordRequests
- `statement-shape.ts`: READ_LENGTH, StatementShape, statementShapeOf
- `system-health-recorder.ts`: HEALTH_READING_INTERVAL_MS, HEALTH_READINGS_KEPT, HEALTH_READING_JOB, HealthReading, SlowestRoute, SlowestQuery, SlowestExternalCall, SystemHealthLastHour, QueryListener, RequestListener, ExternalCallListener, SystemHealthRecorder
- `system-health.fixtures.ts`: FakeOfficeProcess, START, RecorderForTests, recorderForTests, queriesOfRequest
- `system-health.module.ts`: SystemHealthModule
- Tests: call-site.test.ts, request-recording.test.ts, statement-shape.full.test.ts, statement-shape.test.ts, system-health-recorder-cost.test.ts, system-health-recorder.full.test.ts, system-health-recorder.test.ts

### telemetry/

- `export-timeout.ts`: BUNDLED_EXPORT_TIMEOUT_MILLISECONDS, exportTimeoutMilliseconds
- `office-logger.fixtures.ts`: setUp
- `office-logger.ts`: OfficeLogger
- `request-traces-sampler.ts`: requestTracesSampler
- `saved-telemetry-setting.ts`: SavedTelemetrySetting
- `start-telemetry.ts`: StartedTelemetry, startTelemetry
- `system-health-metrics.module.ts`: SystemHealthMetricsModule
- `system-health-metrics.ts`: observeSystemHealth, SystemHealthMetrics
- `telemetry-choice.ts`: ChoiceToSave, choiceToSave, savedChoiceOf
- `telemetry-file.ts`: TELEMETRY_FILE, telemetryFilePath, TelemetryFileReading, readTelemetryFile, writeTelemetryFile
- `telemetry-in-effect.ts`: rememberTelemetryInEffect, RunningTelemetrySettings
- `telemetry-setting.module.ts`: TelemetrySettingModule
- `telemetry-settings-view.ts`: TelemetrySettingsView
- `telemetry-settings.ts`: TELEMETRY_VARIABLES, TelemetryInEffect, TELEMETRY_OFF, telemetrySetByEnvironment, telemetrySettingsFrom, isSetByEnvironment, runningTelemetryOf, sameTelemetry
- `telemetry.fixtures.ts`: CollectingMetricReader, setUp
- `telemetry.module.ts`: TelemetryModule
- `telemetry.ts`: TelemetryAttributes, TelemetrySpan, TokenUsage, TraceRoot, TELEMETRY_SCOPE, UsageWindowAttribute, Telemetry
- Tests: export-timeout.full.test.ts, office-logger.full.test.ts, office-logger.test.ts, request-traces-sampler.test.ts, start-telemetry.test.ts, system-health-metrics.test.ts, telemetry-settings.test.ts, telemetry.full.test.ts, telemetry.test.ts

### telemetry/bundled-grafana/

- `bundled-grafana-keeper.ts`: BundledGrafanaKeeper
- `bundled-grafana.ts`: BUNDLED_GRAFANA_IMAGE, BUNDLED_GRAFANA_PROJECT, BUNDLED_GRAFANA_READ_ADDRESS, BundledGrafanaRunState, BundledGrafanaProblem, BundledGrafanaFailed, problemWords, BundledGrafana
- `docker-compose-bundled-grafana.ts`: COMPOSE_FILE, UP_WAIT_SECONDS, UP_TIMEOUT_MS, STOP_TIMEOUT_MS, READ_TIMEOUT_MS, DockerCall, DockerOutcome, RunDocker, DockerComposeBundledGrafana, bundledGrafanaComposeFile, problemOf, runStateOf, runDockerProgram
- `scripted-bundled-grafana.ts`: BundledGrafanaCall, ScriptedBundledGrafana
- Tests: bundled-grafana-keeper.test.ts, docker-compose-bundled-grafana.full.test.ts, docker-compose-bundled-grafana.test.ts

### test-instance/

- `office-test-instance.module.ts`: OfficeTestInstanceModule
- `office-test-instance.ts`: OFFICE_TEST_INSTANCE, OfficeTestInstance

### web-app/

- `built-web-app.ts`: BuiltWebApp
- `page-script-allowance.ts`: PageScriptAllowance, NoPageScripts
- `unbuilt-web-app-warning.ts`: UnbuiltWebAppWarning
- `vite-web-app.ts`: ViteWebApp
- `web-app-build.ts`: WebAppBuild, webAppBuildOf
- `web-app-directory.ts`: WEB_APP_DIRECTORY
- `web-app-policy.ts`: WEB_APP_FORM_TARGETS, inlineScriptHashesOf, webAppContentSecurityPolicy
- `web-app.module.ts`: WebAppSource, WebAppOptions, WebAppModule
- Tests: built-web-app-scripts.test.ts, web-app.module.full.test.ts, web-app.module.test.ts

### websocket/

- `event-stream.fixtures.ts`: LampLit, LampDimmed, LampLitFor, OutputPrinted, SubAgentWrote, ThreadLampLit, THREAD_A, THREAD_B, lampLitSchema, lampDimmedSchema, messageSchema, Message, forwardThreadEvents, changeSubscription, DevicesForTests, devicesForTests
- `event-stream.module.ts`: EventStreamModule
- `event-stream.ts`: SIGNED_OUT, SIGNED_IN_CHECK_EVERY_MS, EventStream
- `web-event-forwarding.ts`: ToWebEvent, WebEventForwarding
- `websocket-routes.ts`: WebSocketRouteHandler, WebSocketRoutes
- Tests: event-stream.full.test.ts, event-stream.test.ts

### workstation/

- `cpu-temperature.ts`: CpuTemperatureSensor
- `cpu-use.ts`: CoreTimes, coreTimesOf, cpuUseBetween
- `workstation.fixtures.ts`: GIB, FakeWorkstation
- `workstation.module.ts`: WorkstationModule
- `workstation.ts`: Workstation, NodeWorkstation
- Tests: cpu-temperature.full.test.ts, cpu-use.full.test.ts
