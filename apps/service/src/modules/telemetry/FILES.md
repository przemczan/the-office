# Files of `apps/service/src/modules/telemetry`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `stats.module.ts`: StatsModuleOptions, StatsModule

## adapters/grafana/

- `fake-grafana.fixtures.ts`: TakenRequest, FakeAnswer, FakeGrafana, closedPort
- `grafana-data-sources.ts`: GrafanaDataSources, NamedDataSource, GrafanaDataSourceCache, checkDataSources
- `grafana-frames.ts`: dsQueryAnswerSchema, FramePoint, FrameSeries, QueryResults, NOT_GRAFANA, resultsOf, refusalWords, labelOf, lastValueOf
- `grafana-http.ts`: GRAFANA_TIMEOUT_MS, GrafanaHttpAnswer, callGrafana, unansweredWords
- `grafana-queries.ts`: PROMETHEUS_TYPE, LOKI_TYPE, DEFAULT_PROMETHEUS_UID, DEFAULT_LOKI_UID, LABELS, SPLIT_LABELS, REF, DataSourceRef, DsQuery, DsQueryBody, usageQueryBody, windowsQueryBody, costliestTopQueryBody, costliestBreakdownQueryBody, systemHealthQueryBodies, alternatives
- `grafana-scenario.fixtures.ts`: SCENARIO, ScenarioCall, SCENARIO_CALLS, countedTokensOf, RecordedAnswer, RecordingName, recorded, rerecord, recordedRange
- `grafana-stats-source.ts`: GrafanaStatsSource
- `histogram-quantile.ts`: Bucket, boundOf, histogramQuantile
- Tests: grafana-stats-source.full.test.ts, grafana-stats-source.live.test.ts, grafana-stats-source.system-health.test.ts, grafana-stats-source.test.ts, histogram-quantile.test.ts

## adapters/http/

- `stats-responses.ts`: toBasicStatsResponse, toEstimatesResponse, toFullStatsResponse, toSystemHealthResponse, toFilesSpacesHealthResponse
- `stats.controller.ts`: StatsController
- `telemetry-office-actions.controller.ts`: TelemetryOfficeActionsController
- `telemetry-settings.controller.ts`: TelemetrySettingsController
- Tests: stats.controller.test.ts, telemetry-settings.controller.test.ts

## adapters/office-actions/

- `telemetry-office-actions.ts`: TelemetryCaller, TelemetryOfficeActions
- Tests: telemetry-office-actions.test.ts

## adapters/platform/

- `settings-grafana-in-use.ts`: SettingsGrafanaInUse
- Tests: settings-grafana-in-use.test.ts

## adapters/scripted/

- `scripted-stats-source.ts`: ScriptedStatsFailure, ScriptedStats, ScriptedStatsCall, ScriptedStatsSource

## application/

- `basic-stats.ts`: BasicStatsRead, BasicStats
- `estimates-against-used.ts`: EstimatesAgainstUsedRead, EstimatesAgainstUsed
- `full-stats.ts`: FullStatsQuery, FullStatsFigures, FullStatsRead, FullStats
- `grafana-check.ts`: GrafanaDataSourceKind, GrafanaCheckAnswer, GrafanaCheck
- `grafana-reads.ts`: GrafanaUnread, readFromGrafana, answered, isRead, failedRead
- `system-health.ts`: LoadNow, HealthReadingsRead, SystemHealthRead, SystemHealth
- Tests: full-stats.test.ts, grafana-check.test.ts, system-health.test.ts

## domain/

- `basic-stats.ts`: STATS_DAYS, TOP_TASKS, StatsTokens, StatsProjectFilter, StatsStageRun, StatsTask, TopTask, WeekStats, countedTokens, weekStartOf, weekStatsOf, isShown
- `estimates.ts`: EstimatesRange, estimatesSince, StatsDoneTask, EstimateBasis, EstimatedTask, LeftOutTasks, estimatedTasksOf, TaskTokensUsed, usedTokensByTask
- `full-stats.ts`: FullStatsRange, FullStatsSplit, Spend, SeriesPoint, NamedSeries, UsageSeries, StageRunSpend, TaskSpend, InitiativeTaskSpend, InitiativeSpend, CostliestSpend, UsageWindowName, WindowSeries, StatsStageRunSpan, StatsInitiative, StatsNamedEngine, StatsStageRunEngines, StatsEngineName, StatsProjectName, COSTLIEST, FullStatsSpan, fullStatsSpanOf, stepStartOf, stepEndOf, stepsOf, UsageBucket, usageBucketsOf, RanOn, REMOVED_ENGINE, StageTry, StageSpend, CostliestTask, CostliestInitiative, CostliestInitiativeTask, Costliest, costliestOf, WindowPoint, WindowsOverTime, StatsEngineWithWindows, windowsOverTimeOf, RunningStageRun, runningOf, holdsNoData
- `system-health.ts`: SystemHealthRange, GrafanaHealthRange, HEALTH_BLOCKS, HealthBlock, HEALTH_READING_STEP_SECONDS, HealthSpan, healthSpanOf, HealthHourReading, SlowestFigures, SlowestRoute, SlowestQuery, SlowestExternalCall, HealthHour, ResponsivenessSeries, CpuAndMemorySeries, RequestsSeries, DatabaseSeries, ExternalCallsSeries, HealthSeries, HealthPoint, HealthFigures, lastHourFiguresOf, grafanaFiguresOf, holdsNoHealthData
- Tests: basic-stats.full.test.ts, basic-stats.test.ts, full-stats.test.ts, system-health.test.ts

## ports/

- `browser-connections.ts`: BrowserConnections
- `day-tokens.ts`: StatsDay, DayTokens
- `engine-windows.ts`: StatsUsageWindow, StatsEngineWindows, StatsEngine, EngineWindows
- `files-spaces-health.ts`: StatsFilesSpaceKind, StatsFilesSpaceHealth, FilesSpacesHealth
- `grafana-in-use.ts`: GrafanaNow, GrafanaInUse
- `health-readings.ts`: HealthReadings
- `office-initiatives.ts`: OfficeInitiatives
- `office-tasks.ts`: OfficeTasks
- `pipeline-names.ts`: PipelineNames
- `project-names.ts`: ProjectNames
- `running-stage-runs.ts`: RunningStageRuns
- `sessions-running.ts`: SessionsRunning
- `stage-run-engines.ts`: StageRunEngines
- `stage-run-totals.ts`: StageRunTotals
- `stage-runs-running.ts`: StageRunsRunning
- `stats-source.ts`: GrafanaAccess, SteppedRange, ProjectNamesFilter, UsageQuery, CostliestQuery, StatsSourceAnswer, HealthSeriesRead, DataSourcesFound, StatsSource
- `task-estimates.ts`: TaskEstimates
