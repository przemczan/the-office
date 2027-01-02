# Contracts: map

## Owns

- The HTTP and WebSocket contract as zod schemas and their types, one file per area (`work.ts`, `work-states.ts`, `projects.ts`, `pipelines.ts`, `stages.ts`, `conversations.ts`, `people.ts`, `engines.ts`, `users.ts`, `devices.ts`, `activity.ts`, `days.ts`, `live-view.ts`, `prompt-templates.ts`, `telemetry.ts`, `run-environments.ts`, `events.ts`, `git-state.ts`, `git-state-operations.ts`, …).
- The Files space's reading shapes, web events, Defaults and Notification kinds (`files-spaces.ts`), with the upload bodies, the bin's deletions and the Office actions of Files space › Write files; the upload routes are `noAction` and emptying the bin and delete-for-good `usersAlone` in `write-routes.ts`.
- Changing a Files space's storage: `files` when the place changes, `copy` and `lastCopy` on the Files space, progress on `files-space.changed`; the cancel route is `usersAlone`.
- The Files space's hand-written Office tools by name (`FILES_SPACE_TOOL_NAMES`), and Write files' setting kind with a value in the work's places and one elsewhere (`places-and-elsewhere` in `authority.ts`, its rows marked `placesAndElsewhere`).
- `SET_PROJECT_SPACE_ACTION` (Project settings, in `files-spaces.ts`) and the Project's nullable `projectSpace` (`projects.ts`).
- Office action declarations (`office-actions.ts`, `officeAction`, `OFFICE_ACTIONS` in `office-action-list.ts`) and the write-route register (`write-routes.ts`).
- Rules both sides read: record links (`record-links.ts`), the Open page (`open-page.ts`), the Project filter (`project-filter.ts`), `messageCommand` (`commands.ts`), message image rules (`message-images.ts`), `engineIdFor`, `usageWindowWords`, mark colours.
- Device frames (`device-frames.ts`, plain bytes, `FrameReader`) and control payloads (`device-control.ts`).
- CI failures: what came of a run and a Task's runs (`ci-runs.ts`), the Project's settings and `CHANGE_CI_FAILURE_SETTINGS_ACTION` (`projects.ts`).
- The page bridge (`page-bridge.ts`): the shared-tab socket's messages, the request kinds and their result schemas; `READ_THE_PAGE_TOOLS` is the list Conversations' `read-the-page-tool-names.ts` repeats.
- Drawn parts (`drawn-parts.ts`): the `drawn` block's schema, its limits, and its words as plain text, read by the web and by Conversations' adapter; `markdown-fences.ts` finds the blocks; `drawn-parts-instructions.ts` is how people are told to write one, worded as measured.

## Talks to

- Nothing: the service's adapters and the web import it. Only the service's adapters import it (the application never does).

## Traps

- A fetch waits for the repository's lock and can take minutes, and each request it holds takes one of the browser's 6 connections, shared by its tabs. A list a page reads answers what is known here and fetches only with `?fetch=1` (`fetchQuerySchema`), asked once as the user opens what needs it.
- A time a user sees in a plain text is a time mark (`timeMark`, `time-marks.ts`) the browser words in its own zone, never worded by the service; the service's domain layers can't import the contracts, so `engine/domain/time-marks.ts` mirrors the form and its test holds the two together.
- Every new action on a record is an Office action declared once here (route and tool derived from it; the web calls `callOfficeAction`); `officeAction` throws for a path parameter its input lacks, a DELETE with a body, or no covering duty.
- A write route that isn't an Office action goes in `WRITE_ROUTE_REGISTER` (`usersAlone` with its heading, or `noAction`); never add to `knownGaps`: `KNOWN_GAPS_LEFT` only goes down; `app.module.test.ts` fails a route in none.
- An event the web sees needs its schema in the union the web parses and the service's WebSocket adapter forwarding it ([module template](../../../apps/service/docs/module-template.md)). A `THREAD_SCOPED_EVENT_TYPES` type reaches only subscriptions scoped to its `threadId`, so its events carry one.
- Files import each other without a cycle: Task and Initiative states live in `work-states.ts` (`work.ts` imports `engines.ts`); a Stage's schema and `stageProblemSchema` live in `stages.ts` (`pipelines.ts` imports `conversations.ts`); `effortSchema` lives in `engines.ts`; run environments in `run-environments.ts`.
- `work.ts` and `stats.ts` read a Files space entry's kind and Unreachable from `files-space-links.ts`.
- Mirrors kept equal by hand or test: `dutyKeySchema` ↔ People's `DUTIES` (in order), `engineIdFor` and `ENGINE_TYPE_EFFORTS` ↔ Engine's, `usageWindowWords` ↔ Engine's, `device-frames.ts` ↔ `tools/device-helper/frames.go`, `PROJECT_FEATURES` ↔ Projects' registry, `PALETTE_IDS`/`DENSITY_IDS` ↔ `packages/ui`.
- `FrameReader` keeps chunks as a list until a frame is whole (joining at every chunk went quadratic); a pushed chunk must not change after `push`.
- A reader takes Notifications one by one (`openNotificationListSchema`, `notificationRaisedEnvelopeSchema` then `notificationSchema`), leaving out a kind or pointer it doesn't know; `notificationListSchema` is strict, for the service's and e2e tests.
- Every new input field is optional or defaulted, so older clients and stored Saved views still parse; the read model always carries it.
- Commands are `installCommand` plus a `commands` list by key (never fixed build/lint/test fields); `install` and `publish` are reserved keys; a change sends name, kind and line whole by key.
- A Stage's `routes` and `place` are optional only for Stage templates; `optional` and a run's `skipped` stay for the previous release. Problems are located by `stageKey` and `at`, never by index.
- A Project's `icon`/`logo` are never null (`{ light, dark }`); `repositoryFolderQuerySchema` turns comma-joined `extensions` into a list.
- `pairingCode` is carried by no response, event or record.
- `promptTemplateDomainSchema` is a closed list: adding a domain is a deliberate contract change.
- The board's Kind filter shares the name `kind` with the Archive's `?kind=initiatives`.
- Users and Authors: `user: userRefSchema.nullable()`, null on records from before users existed; secrets in settings schemas are `secretSet`, never the secret (an empty secret keeps the saved one).

## Spec

- [5.3 Modules](../../../docs/spec/5.3-modules.md), [5.4 The engine](../../../docs/spec/5.4-the-engine.md) (Office actions), [5.4.1 Engine kinds](../../../docs/spec/5.4.1-engine-kinds.md), [2.13 Connected devices](../../../docs/spec/2.13-connected-devices.md)
- [2.4 Conversations](../../../docs/spec/2.4-conversations.md), [2.3 Pipelines](../../../docs/spec/2.3-pipelines.md), [2.10 Users and signing in](../../../docs/spec/2.10-users-and-signing-in.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

all of ./activity.js, all of ./android-emulators.js, all of ./api.js, all of ./authority.js, all of ./build-caches.js, all of ./ci-runs.js, all of ./commands.js, all of ./conversations.js, all of ./days.js, all of ./device-control.js, all of ./device-frames.js, all of ./devices.js, all of ./drawn-parts.js, all of ./drawn-parts-instructions.js, all of ./engines.js, all of ./events.js, all of ./files-space-names.js, all of ./files-spaces.js, all of ./git-state.js, all of ./git-state-operations.js, all of ./github.js, all of ./health.js, all of ./images.js, all of ./installed-apps.js, all of ./installed-app-levels.js, all of ./live-view.js, all of ./markdown-fences.js, all of ./mcp-servers.js, all of ./message-images.js, all of ./notifications.js, all of ./office-action-list.js, all of ./office-actions.js, all of ./office-identity.js, all of ./office-updates.js, all of ./open-page.js, all of ./page-bridge.js, all of ./paging.js, all of ./passkeys.js, all of ./people.js, all of ./pipelines.js, all of ./project-filter.js, all of ./projects.js, all of ./prompt-templates.js, all of ./pull-requests.js, all of ./record-links.js, all of ./roadmaps.js, all of ./run-environments.js, all of ./servers.js, all of ./shared-caches.js, all of ./shelf-tool-access-given.js, all of ./shelf-tool-access-list.js, all of ./shelf-tool-background.js, all of ./shelf-tool-calls.js, all of ./shelf-tool-creates.js, all of ./shelf-tool-files.js, all of ./shelf-tool-installed-apps.js, all of ./shelf-tool-notifications.js, all of ./shelf-tool-questions.js, all of ./shelf-tool-reads.js, all of ./shelf-tool-repository.js, all of ./shelf-tool-requests.js, all of ./shelf-tool-schedule.js, all of ./shelf-tool-threads-and-attachments.js, all of ./shelf-tool-work-changes.js, all of ./shelf-tools.js, all of ./skills.js, all of ./stage-context-limits.js, all of ./stages.js, all of ./stats.js, all of ./task-timeline.js, all of ./telemetry.js, all of ./test-instances.js, all of ./test-targets.js, all of ./time-marks.js, all of ./actions.js, all of ./action-runs.js, all of ./routine-words.js, all of ./routines.js, all of ./experiment-tries.js, all of ./experiments.js, all of ./users.js, all of ./work.js, all of ./workstation.js, all of ./write-routes.js

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src/modules/actions`
- `apps/service/src/modules/activity`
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
- `apps/service/src/platform`
- `apps/web/e2e`
- `apps/web/src`
- `apps/web/src/surfaces/account`
- `apps/web/src/surfaces/files-spaces`
- `apps/web/src/surfaces/live-view`
- `apps/web/src/surfaces/now`
- `apps/web/src/surfaces/people`
- `apps/web/src/surfaces/projects`
- `apps/web/src/surfaces/servers`
- `apps/web/src/surfaces/settings`
- `apps/web/src/surfaces/sign-in`
- `apps/web/src/surfaces/stats`
- `apps/web/src/surfaces/tool-shelf`
- `apps/web/src/surfaces/work`

## Files

[FILES.md](FILES.md) lists every file with what it exports.
