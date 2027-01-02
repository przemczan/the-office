# Projects surface: map

## Owns

- The Projects page (`projects-page.tsx`: list beside the open Project in the shell's `SectionLayout`, a select in the Project's head at 1224px and under, `NoProjectOpen`), Add a Project (`add-project-dialog.tsx`, `add-project-source.ts`, `repository-clone-step.tsx`, `github-repository-picker.tsx`, `project-details-step.tsx`), and asking Devops to onboard (`AskDevopsButton`).
- A Project's page and sections: Overview (`overview/`, tiles), Files and the Repository file browser (`repository-files/`, `file-preview.tsx`), onboarding (`onboarding-block.tsx`, `OffBoardTaskStatus`), Commands, Environment (with the Environment check, the Workstation commands block, `workstation-commands-block.tsx`, and the Git operations block, `git-operations-block.tsx`), Run environment.
- More sections: Engine (`engine-stand-ins.tsx`, `engine-people.tsx`), Pipelines (`pipelines/`, with the Pipeline for publishing a branch), Features (`features-block.tsx`), Devices (`devices-block.tsx`, `android-emulator-block.tsx`), Test targets and Test instances, Actions (`actions/`, `run-window.tsx`), GitHub issues, Appearance, Skills, Server values, Project space (`project-space-block.tsx`).
- Routines (`routines/`): the list, an open one and its editor (`routine-editor-dialog.tsx`, whose draft is `routine-draft.ts`), its runs and Run now (`routine-runs.tsx`); its Overview tile.
- Installed apps (`installed-apps/`): the list with its removed apps, Add, and an open app (`installed-app-page.tsx`: head, one note, tabs as routes, `?run=<id>` over any of them); its Overview tile. Back up, Restart and Update ask in `change-dialogs.tsx`, then open their run (`run-window.tsx`).
- Installed apps, what Agents may do: `permissions-tab.tsx`; the Shelf tools that may read one: `tools-reading-card.tsx`. Full access: its windows (`full-access-dialogs.tsx`) and its cards on Server setup (`full-access-cards.tsx`).
- CI: the two CI failure settings (`ci-failures-block.tsx`).
- Run environment words (`run-environment-words.ts`) and, in its section, the Shared cache (`shared-cache-block.tsx`); under Test instances, the build cache volume (`build-cache-block.tsx`).

## Talks to

- The service through `src/api/` (see [the web app's map](../../MAP.md)); the shell's Pipelines kit, test-instance and device parts, `ImportIssuesDialog`, `StandInEngineRows`, engine words.

## Traps

- Project space: `ProjectSpaceSet` reaches the web only as `files-space.changed`, so the block refreshes the Projects and Files spaces itself after a set, an Unset or Try again.
- `/projects` is the parent route of every Project's (the list stays beside the open one); Overview has no redirect (it would drop `?chat=…&thread=…`); `.project-page` is the `page` container; `ProjectPage` shows `Missing` for an unknown Project.
- Add a Project lays out by its own `add-project` container (the window sits on the body).
- `off-board-task.fixtures.tsx` waits for reads in a second `act`, as reads start once the first render commits.
- The Run environment tab hides while Off; turning it On is Features' row.
- The design system's `SegmentedControl` can't disable a segment: Test targets' unbuilt kinds are dimmed and ignored by `onChange`.
- A test target's Secret value is kept under its name: renaming loses it until typed. The variables editor is keyed on the saved environment; another tab's save resets it.
- The GitHub issues block reads `GET /projects/:id/issues` with `retry: false` under `OPEN_ISSUES`, never the Projects' key.
- A `Switch` with a `label` doesn't name it and flips on any click in the label: rows use bare `Switch`es in a `role="group"` named by the row; `design-system/` stays as exported.
- Commands may be blank ("Not set"); a set one can't be cleared and a key never changes (the pencil never offers it). The before and after publishing lines are the exception: blank clears.
- The force needs a Project default: going back to "Office's default" sends `default` and `force` null together after asking; a new engine type sends the force fitted (`forceOnType`).
- `NameCard` (in Appearance) and `AppearanceBlock` hold a draft only while it differs from the saved mark; How it looks draws `.appearance-sample-item`, never `.project-head` (tests find the real ones). Pass `ProjectMark` the whole record (it shows the Icon only with `id` and `icon`).
- No event follows Server values: a save puts the answer in the query, under the Project's key.
- `skill.used` refetches that Project's skills by exact key only.
- The Action editor keeps one draft across kinds and sends only the chosen kind's; Leaves the workstation is kept as sent.
- Devices: a pairing's end is learned only from `project-device.changed`, never the Pair answer.
- Android emulator: the card reads the workstation without its Project and words a gone version itself; the read for a Project says that first and hides what else is missing.
- The Pull requests tile's Publish a branch… button opens the shell's window with the Project fixed, held by the Overview like the Run window, as crossing a breakpoint re-parents the tiles; the Branch picker lives in the shell (`shell/branch-picker/`).
- `useLaneCount` is undefined on the first render: tiles placed by a guess would move lanes, mounting anew and sending every read twice.
- Recent activity reads `projectQueries.settingChanges` under the Projects' key, and merges in `projectQueries.gitStateOperations` by when each started (the Git operations block's read).
- Installed apps: opening the list, an app or its Logs posts `readings/…` with `onlyIfOld` once per app (`useReadIfOld`), its refusal silent; the tile must read nothing on a Server.
- `readings/…` answers a run that may not have started; the newest shown is the newest that ran, so why a reading failed comes from the answer (`useNewestReading`), and Status's from `statusFailure` too.
- The Permissions tab's draft goes as soon as it equals what is saved, so a save clears it by the app read again, never by itself.
- An open Installed app's tabs share names with the Project's (Overview, Commands): a test scopes to `.installed-app-tabs`.
- On a phone the top bar's Back (the Project page's `parent`) replaces `‹ All Projects`; the Engine and Actions history tables are `narrow="own-box"`.

## Spec

- [2.1.1 Projects](../../../../../docs/spec/2.1.1-projects.md), [screens/projects.md](../../../../../docs/spec/screens/projects.md), [screens/project-page.md](../../../../../docs/spec/screens/project-page.md), [2.15 Actions](../../../../../docs/spec/2.15-actions.md), [2.20 Routines](../../../../../docs/spec/2.20-routines.md), [2.18 Installed apps](../../../../../docs/spec/2.18-installed-apps.md)
- [2.12 Test instances](../../../../../docs/spec/2.12-test-instances.md), [2.13 Connected devices](../../../../../docs/spec/2.13-connected-devices.md), [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/web/src`: InstalledAppCommandsTab, InstalledAppLogsTab, InstalledAppNotesTab, InstalledAppOverviewTab, InstalledAppPage, InstalledAppPermissionsTab, InstalledAppRecordTab, InstalledAppServerSetupTab, NoProjectOpen, ProjectActionsSection, ProjectAppearanceSection, ProjectCiSection, ProjectCommandsSection, ProjectDevicesSection, ProjectEngineSection, ProjectEnvironmentSection, ProjectFeaturesSection, ProjectFilesSection, ProjectInstalledAppsSection, ProjectIssuesSection, ProjectOverviewSection, ProjectPage, ProjectPipelinesSection, ProjectProjectSpaceSection, ProjectRoutinesSection, ProjectRunEnvironmentSection, ProjectServerValuesSection, ProjectSkillsSection, ProjectTestTargetsSection, ProjectsPage, projectFilesSearchOf

## Files

[FILES.md](FILES.md) lists every file with what it exports.
