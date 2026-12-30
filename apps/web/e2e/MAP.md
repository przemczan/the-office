# Web end-to-end tests: map

## Owns

- The Playwright tests (`*.e2e.ts`) and what they share: `serve-office.ts` (the built service on the scripted engine), `office-database.ts` (seeding what the UI can't make), `office-data.ts`, `temporary-repository.ts`, `git-host.ts` (`https://git.example.test/` via `insteadOf`).
- Also shared: `fake-github.ts`, `ssh-host.ts`, `skill-source.ts`, `fake-mcp-server.ts`, `desktop-notifications.ts`, `own-user.ts`, `e2e-user.ts`, `top-bar.ts`, `files-space.ts` (local-disk Files spaces under the Office's `files/`, their folders and files, made through the API), `shelf-tool.ts` (a Shelf tool in the service's own shape, as only an Agent makes one).
- Domains (`domains.ts`: every `*.e2e.ts` file in exactly one, which `playwright.config.ts` refuses to run without) and the launcher `run-e2e.ts`.
- Projects: `setup` (`sign-in.setup.ts`, first), `hires` (`@hires` tests of a domain run without `people.e2e.ts`), `chromium` (ignores `*.phone.e2e.ts`), `phone` (Desktop Chrome at 390x844, `hasTouch`, `isMobile`; runs `*.phone.e2e.ts`), then `queue` and `updates` alone; one config, `playwright.config.ts`, `officeRun(domain, level)`.
- `installed-apps.ts`: Installed apps made through the API; how a Server's address starts says how it answers ("set-up", "unreachable", any other has no setup).
- Also: review screenshots (`task-screenshots.ts`); screenshots (`screenshots/`, `npm run screenshots`: "Dunder Mifflin" into `docs/screenshots/`).

## Talks to

- The built service and web (`npm run build` first) through `apps/service/src/e2e.ts`, which binds the scripted engine, `ScriptedContainerRuntime`, Devices' `ScriptedAdb`, the stand-in accounts and the test-only routes (`POST /api/e2e/marks/:mark`, `/api/e2e/stats-source`, `/api/e2e/internet` for what an address answers a Shelf tool, sign-in approvals).

## Domains

- people: `people.e2e.ts`, `chat-stop-and-delete.e2e.ts`, `chat.phone.e2e.ts` (phone project; catches the message send with `page.route`, opens no session).
- work: `work.e2e.ts`, `work-engine.e2e.ts`, `task-kinds.e2e.ts`, `publish-a-branch.e2e.ts`, `slow-remote.e2e.ts` (a remote that never answers), `days.e2e.ts`, `roadmaps.e2e.ts`, `experiments.e2e.ts`, `page-requests.e2e.ts` (the most requests a load of five pages sends; only lower its limits), `now.phone.e2e.ts`, `board.phone.e2e.ts`, `task.phone.e2e.ts`, `initiative.phone.e2e.ts`.
- projects: `projects.e2e.ts`, `project-engine.e2e.ts`, `routines.e2e.ts`, `test-instances.e2e.ts`, `installed-apps.e2e.ts`, `servers.e2e.ts`, `servers.phone.e2e.ts` (phone project).
- settings: `settings.e2e.ts`, `settings.phone.e2e.ts`, `skills.e2e.ts`, `mcp-servers.e2e.ts`.
- shell: `shell.e2e.ts`, `live-view.e2e.ts`, `stats.e2e.ts`, `activity.e2e.ts`, `no-sideways-scroll.phone.e2e.ts` (phone project; opens every route at 360x800 and 390x844 and checks that nothing scrolls sideways).
- accounts: the sign-in and account files (`sign-in`, `signing-in`, `office-identity`, `users`, `passkeys`, `authenticator`, `account-notifications`).
- files: `files-spaces.e2e.ts`, `files-space-links.e2e.ts`, `files-space-editing.e2e.ts`, `files-spaces.phone.e2e.ts` (phone project); hires none.
- tools: `tool-shelf.e2e.ts`, `tool-files.e2e.ts`, `tool-shelf.phone.e2e.ts` (phone project); hires none. The Office has one tools' folder, so only `tool-files.e2e.ts` chooses it.
- queue and updates: `queue.e2e.ts` and `updates.e2e.ts`, each alone and last.

## Running

- `npm run test:e2e`: every domain's smoke tests (`@smoke`); `npm run test:e2e:full`: every test. Both retry a failing test once.
- `npm run test:e2e -- --domain <name>`: one domain's smoke tests; add `--full` for all its tests (`npm run test:e2e:full -- --domain <name>` is the same). Other arguments go to Playwright, such as `--list`.
- A domain run without `people.e2e.ts` first runs its `@hires` tests, which hire the Planner and a Developer; `accounts`, `files` and `tools` hire none (`DOMAINS_WITHOUT_HIRES`). The `setup`, `queue` and `updates` projects run with any selection, each over the selected domain's files only.
- `@smoke` is the only tag that picks tests; a smoke test in `people.e2e.ts` that opens a session is part of a prefix of the sessions, so none is left out between two (see below).

## Traps


- Pick a Project in a window with `chooseProject` (`project-picker.ts`): the e2e Office holds more than 10 Projects, so most are found by search, not tiles.
- The page scroller is `.shell-main`: the sideways-scroll sweep measures it as well as the document.
- Every new route joins the sweep's `PHONE_ROUTES` list (or is named in its file as left out, with the reason).
- `phone` runs beside `chromium` on the same Office, so a phone test narrows counts to its own data as any test does.
- One run at a time per host or run environment: ports 4390/4391, the database and `/tmp` folders are shared and cleared by `serve-office.ts`, which takes 4391 first. In a Task's run environment run e2e through `run_project_command`, never the Agent's own shell on the host. The screenshots run clears the same.
- Workers come from `idle-cpus.ts`; on one worker files run in name order on one Office, so a test names its own things in full and never assumes it is alone. Titles differ across files (`getByRole` matches substrings); counts and empty states hold only narrowed to the test's own Project.
- The scripted engine hands out `sessions.jsonl` in the order sessions open, except a script with `briefIncludes` (a Task's title), which only the session whose Brief holds it takes.
- Every session-opening test lives in `people.e2e.ts`, serial, in order, no retry, 180 s each, or takes only `briefIncludes` scripts, with no retry (`experiments.e2e.ts`); Off-board Task tests park their script and drop the Task in `finally` (`dropParkedOffBoardTask`).
- A Ready Task in Auto mode starts by itself and takes the next script: a test that marks one Ready makes it wait for another Task (`POST /api/tasks/:id/dependencies`).
- Anything the hired people start on opens a session too: shaping an Idea opens the CTO's, so other files make their Initiatives with `seedInitiative` (`seeded-initiative.ts`).
- In `people.e2e.ts` the smoke run is a prefix of the sessions: a session-opening test is left out of `@smoke` only when every one after it is too. A left-out test that opens none is safe only if no later smoke test needs what it made (the Role card edit renames the Developer to Adam, which the Gate test reads).
- A failed session names the script it replayed (`replaying the script "…"`): another test's script means the sessions before it ran differently.
- `people.e2e.ts` is the only file that hires; no test gives a duty to a non-default Role. A Task's conversation needs the Planner hired: run with `--workers=1 -g` naming both tests.
- Sign in with GitHub tests live in `office-identity.e2e.ts`'s serial describe. All files share one user: at most one wrong password in a row, then a right one; never sign out the saved device. Use `asOwnUser` for per-user settings (Notifications, authenticator, appearance).
- A script names places by placeholder, never a record id: Tasks get fixed ids through `giveTasksFixedIds`.
- A test adding an engine removes it at its end (`removeEngine`); it adds and changes engines one at a time (`POST /api/settings/engines`, `PUT /api/settings/engines/:id`), never a whole list read before, which would undo another file's engines.
- `queue.e2e.ts` seeds queued Tasks and empties the queue after each test; the fire alarm pauses every file's started Tasks.
- Only `settings.e2e.ts` saves the Office instructions and Resolve's Brief, resetting them after; only `test-instances.e2e.ts` changes `test_instance_settings` and Proxy ports (4396–4399), restoring them in `finally`; only `signing-in.e2e.ts` saves a Google client.
- Agent-only records (Consultations, Proposals, Link cards) are seeded in the service's own shape with their `thread_messages` row; a seeded Proposal sends no event, so reload.
- `serve-office.ts` starts without `OTEL_*`: telemetry follows Settings › Telemetry. Appearance is per user; seeding local storage sets nothing.
- A `FloatingMenu`'s items are `menuitem`s (`getByRole("menuitem")`), while the design system's `Menu` items are buttons.
- Playwright puts no files on the clipboard: dispatch a `ClipboardEvent("paste")` with a `DataTransfer`.
- `packages/ui`'s `Switch` has no accessible name: click its label text or the switch inside a named group. One held off is only out of the tab order and drops a click, so wait for `tabindex="0"` (its card loaded) before clicking. A `type="time"` field shows the locale: check `toHaveValue`.
- Every run is under reduced motion (`reducedMotion: "reduce"` in `playwright.config.ts`), so windows and drawers come and go at once and a box is read at its full size; a test of motion asks for `no-preference` itself (endless animations, the live dot, the Live view's walks).
- With motion, a closed window or drawer stays 300ms as an inert, `aria-hidden` copy (`packages/ui`'s `leave-animation.ts`), which `getByText` still finds.
- Live view tests set `timezoneId: "Etc/UTC"`; tests of the hours also fix the clock a day ahead.
- No e2e test connects a device over USB (relay helpers never end under `ScriptedAdb`). The Office device helper is a stand-in `office-checkout.ts` writes, never run, so no run needs Go.
- The service's log goes to `e2e-results/service.log`, rewritten each run.
- `settings.phone.e2e.ts` (settings domain, `phone` project) covers the phone folds of Projects, People, Settings and Account; the Project Engine table's box is checked through the Work tab's, which `own-box` draws the same.

## Spec

- [Testing](../../service/docs/testing.md), [2.10 Users and signing in](../../../docs/spec/2.10-users-and-signing-in.md), [2.12 Test instances](../../../docs/spec/2.12-test-instances.md), [2.11.1 The stats page](../../../docs/spec/2.11.1-the-stats-page.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Files

### ./

- `account-notifications.e2e.ts`
- `activity.e2e.ts`
- `add-a-project.ts`: chooseFolder, sourceLine, fillTheForm, addAnswering
- `authenticator.e2e.ts`
- `board.phone.e2e.ts`
- `chat-stop-and-delete.e2e.ts`
- `chat.phone.e2e.ts`
- `days.e2e.ts`
- `desktop-notifications.ts`: DesktopRecord, recordDesktopNotifications, desktopShown, focusTab
- `domains.ts`: E2E_DOMAINS, E2eDomain, E2E_DOMAIN_NAMES, E2eLevel, QUEUE_FILE, UPDATES_FILE, HIRING_FILE, DOMAINS_WITHOUT_HIRES, isDomain, domainFiles, filesWithoutDomain
- `drag-by-mouse.ts`: dragByMouse
- `e2e-user.ts`: E2E_USER, E2E_STORAGE_STATE, NOT_SIGNED_IN, signInWithPassword
- `experiments.e2e.ts`
- `fake-github.ts`: FAKE_GITHUB_URL, FAKE_GITHUB_API_URL, fakeGitHubVariables, InstalledRepository, startFakeGitHub, installApp, PullRequestControl, controlPullRequest, FakeWorkflowRun, addRun, setRun, FakeWorkflow, FakeDispatch, addWorkflow, addRef, dispatches, grantPermissions, issueUserToken, FakeIssue, addIssue
- `fake-mcp-server.ts`: FAKE_MCP_SERVER, FAKE_MCP_TOOLS, CONNECTING, addFakeMcpServer, addFakeMcpServerTurnedOn
- `files-space-editing.e2e.ts`
- `files-space-links.e2e.ts`
- `files-space.ts`: SeededFilesSpace, addLocalDiskFilesSpace, makeFolderIn, writeFileIn, deleteIntoBin
- `files-spaces.e2e.ts`
- `files-spaces.phone.e2e.ts`
- `git-host.ts`: E2E_GIT_HOST, E2E_GIT_HOST_FOLDER, gitHostVariables, serveRepository, branchOnHost
- `initiative.phone.e2e.ts`
- `installed-apps.e2e.ts`
- `installed-apps.ts`: LONG_COMMAND, addInstalledApp, setChangeCommands, addInstalledAppRead
- `live-view.e2e.ts`
- `mcp-servers.e2e.ts`
- `no-sideways-scroll.phone.e2e.ts`
- `now.phone.e2e.ts`
- `office-checkout.ts`: NEWER_SUBJECTS, createOfficeCheckout
- `office-data.ts`: E2E_OFFICE_DATA, taskWorktreePath, experimentWorktreePath
- `office-database.ts`: E2E_ENVIRONMENT, E2E_DATABASE_SERVER, E2E_DATABASE_NAME, E2E_DATABASE_URL, queryOfficeDatabase, required
- `office-identity.e2e.ts`
- `own-user.ts`: SignedInState, OwnUser, addOwnUser, asOwnUser
- `page-requests.e2e.ts`
- `passkeys.e2e.ts`
- `people.e2e.ts`
- `pipeline-picker.ts`: openPipelinePicker, pickPipeline, optionNames
- `project-engine.e2e.ts`
- `project-picker.ts`: chooseProject
- `project-pipelines.ts`: addedBasePipeline, addedProjectPipeline, flaggedBrokenBeforeUpdate
- `projects.e2e.ts`
- `publish-a-branch.e2e.ts`
- `queue.e2e.ts`
- `roadmaps.e2e.ts`
- `routines.e2e.ts`
- `run-e2e.ts`
- `seeded-initiative.ts`: seedInitiative
- `serve-office.ts`
- `servers.e2e.ts`
- `servers.phone.e2e.ts`
- `settings.e2e.ts`
- `settings.phone.e2e.ts`
- `shelf-tool.ts`: ToolFiles, SeededVersion, seedShelfTool, TIP_SPLITTER_FILES
- `shell.e2e.ts`
- `shell.phone.e2e.ts`
- `sign-in.e2e.ts`
- `sign-in.setup.ts`
- `signing-in.e2e.ts`
- `skill-source.ts`: SkillSource, SkillRelease, createSkillSource
- `skills.e2e.ts`
- `slow-remote.e2e.ts`
- `ssh-host.ts`: E2E_HOST_KEY, E2E_HOST_KEY_FINGERPRINT, hostKeyVariables
- `stage-list.ts`: asStageList
- `stats.e2e.ts`
- `task-kinds.e2e.ts`
- `task-screenshots.ts`: TASK_SCREENSHOTS, screenshotScenario
- `task.phone.e2e.ts`
- `temporary-repository.ts`: TemporaryRepository, createTemporaryRepository, TemporaryRepositoryWithRemote, createTemporaryRepositoryWithRemote, fileOnRemote, commitFiles, commitOnTaskBranch, addTaskWorktree
- `test-instances.e2e.ts`
- `tool-files.e2e.ts`
- `tool-shelf.e2e.ts`
- `tool-shelf.phone.e2e.ts`
- `top-bar.ts`: createFromTopBar, openUserMenu
- `updates.e2e.ts`
- `users.e2e.ts`
- `work-engine.e2e.ts`
- `work.e2e.ts`

### screenshots/

- `capture.ts`: SCREENSHOTS, SEEDED_NOW, prepareForShots, takeShot
- `files-spaces.ts`: SampleFilesSpaces, addedFilesSpaces
- `history.ts`: writeHistory
- `live.ts`: LiveSessions, startLiveSessions, threadOf, chatWith, chatThreadShown
- `sample-office.ts`: ProjectKey, PROJECTS, PIPELINE_NAME, designAndImplementStages, TaskStanding, TaskSpec, TASKS
- `screenshots.screenshots.ts`
- `seed.ts`: USER, GITHUB_ACCOUNT, PEOPLE, SampleOffice, seedOffice
- `shots.ts`: PageShot, pageShots, takePageShots
