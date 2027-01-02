# Settings surface: map

## Owns

- Settings (`settings-page.tsx`, the shell's `SectionLayout`): Pipelines and Stage templates (`pipelines/`), Skills (`skills/`), MCP servers (`mcp-servers/`), Engines (`engines/`: Defaults, Stand-in Engines, each kind's fields, accounts, models, Window starts, removal), Office limits (`office-limits/`: tabs At once, Usage, Context policy, Services, Keeping, in `?tab=`).
- Files spaces (`files-spaces/`): the list, a Files space's head and state, its Storage card per kind, the change-storage window, the copy card, Project spaces here, Remove.
- Tool shelf (`tool-shelf/`): the tools' folder and its choice, every tool's own folder, the ask before they move, the move while it runs or ended with some left, and what it couldn't remove.
- Also: Duties (`duties/`), Office instructions, with the Drawn parts switch (`office-instructions/`), Prompt templates (`prompt-templates/`), Drop reasons (`drop-reasons/`), Office identity (`office-identity/`), Users (`users/`), Signing in (`signing-in/`), Telemetry (`telemetry/`), Updates (`updates/`), and First-run setup (`first-run-setup/`, drawn outside the shell at `/setup`).

## Talks to

- The service through `src/api/` (see [the web app's map](../../MAP.md)); the shell's Pipelines kit and flow editor, `OfficeProposalOnFlow`, `EngineTypeAccountFields`, `StandInEngineRows`, `secret-value-input.tsx`, engine and duty words.
- The tools' folder's routes through `api/shelf-tools-folder.ts`, whose marks also tell the Remove window of a Files space how many tools keep files in it. The folder is picked in the shell's Files space picker (`set-tools-folder`).

## Traps

- Tool shelf: the picker hands its folder over and closes while a tool has a folder, as the move is asked first; with none (or only gone ones) it sets the folder itself. Each write's answer replaces the cached read (`useToolsFolderChange`).
- Tool shelf: a Files space's state shows there too, so it reads again on `files-space.changed`; the folder's reads sit below the Tool shelf's key, so a tool's change reads them again.
- Each read of an MCP server's review starts or calls the server: `mcpServerQueries.review` sits outside the library's key, is read once per open review and dropped on close; only `mcp-server.changed` refreshes an open one.
- The grid's rows are levels of the service's kinds tree, keyed as the service keys them: a kind added there needs its row here.
- The library's check gives problems (hold Save) and flags (don't); the Pipeline rows' warning comes from one library check (`GET /pipelines/library/needs-fixing`).
- A Save, Duplicate or Remove awaits only the list (`refreshPipelineList`, exact): awaiting the `["pipelines"]` prefix would hold the address behind every check.
- Saving a Stage template changes no Stage; applying its edit does, to the ticked linked Stages; the dialog decides what changed from the template as it opened (`fieldsChanged`).
- `skill.used` refetches the library list alone, by exact key.
- Secrets and keys never come back: drafts leave them out (keeping them) unless typed or removed.
- Files spaces: a changed place (kind, or a setting but `accessKeyId`, `userName`, `domain`, or the root folder; as the service's `changesPlace`) opens the change-storage window before sending, since the service refuses it without `files` and has no check-only route.
- Every 422 of a Files space's storage shows as "The storage didn't pass the check" with the service's reasons. A rename saves first, then the storage, stopping at a refusal.
- Engines are edited as one draft; Save sends only what changed, one request per engine or setting (`saveStepsOf`, stopping at a refusal), and every re-read rebases the draft (`rebasedDraft`), so the user's changes stay and another person's show. `engine.window-start-changed` and `engine.account-changed` re-read exactly.
- A saved default model no longer listed stays as "<model> · No longer offered".
- Drop reasons: the list's order is the service's (last used first); `drop-reasons.changed` re-reads it, and the Drop window's pick follows a rename and lets go of a removal.
- Test instance ports are checked with contracts' `testInstanceSettingsSchema` before sending; refusals mark their field.
- Office limits: the run environments' limits, the test instances' settings and the Android emulators' are each saved whole by one route, their fields on two tabs (At once, Services); every change builds its set from the query cache as it sends (`whole-set-saves.ts`), never from what its card drew, and both cards wait while either sends.
- Office limits › Usage: a measure saves as it is ticked; each engine's caps save on their own (`engineCapsSaveOf`, only the kinds changed). The drafts live in the section (`useEngineCapsDrafts`), so they stay and mark the tab while another is open; each read rebases them (`rebasedDrafts`), and a Save resets only its engine (`draftsAfterSave`).
- Settings is a `SectionLayout` that folds on a phone: `showingOpen` is true off `/settings`, and the bare address shows the menu alone (`OpensFirstSection`); tables use `DataTable narrow="stacked-rows"`.

## Spec

- [screens/settings.md](../../../../../docs/spec/screens/settings.md), [screens/pipeline-flow-editor.md](../../../../../docs/spec/screens/pipeline-flow-editor.md), [2.3.5 Library](../../../../../docs/spec/2.3.5-library.md), [2.6 Skills](../../../../../docs/spec/2.6-skills.md)
- [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md), [5.4.6 Stand-in Engines](../../../../../docs/spec/5.4.6-stand-in-engines-and-usage-windows.md), [2.10 Users and signing in](../../../../../docs/spec/2.10-users-and-signing-in.md), [2.17 Storage](../../../../../docs/spec/2.17-files-space.md#storage)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/web/src`: DropReasonsSection, DutiesSection, EnginesSection, FilesSpacesSection, FirstRunSetupPage, FirstRunSetupStep, McpServersSection, OfficeIdentitySection, OfficeInstructionsSection, OfficeLimitsSection, PipelinesSection, PromptTemplatesSection, SettingsPage, SigningInSection, SkillsSection, TelemetrySection, ToolShelfSection, UpdatesSection, UsersSection, firstRunSetupStepOf, officeLimitsSearchOf

## Files

[FILES.md](FILES.md) lists every file with what it exports.
