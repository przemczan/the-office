# Conversations: module map

## Owns

- Threads, each one engine session (`threads`, `thread_messages`), Mentions (`thread_files_space_mentions`), and The Office's message log; the session runners `ThreadRunner` (people's Threads) and `StageThreads` (Stage Threads), whose session lives `LiveSessions` owns.
- Decisions (`decisions`: forms, approvals, requests, bug-task), Consultations and calls (`Consultations`, `CallChains`), Proposals (`proposals`, generic over `ProposedChange`, applied through the `ProposalAppliers` registry), Link cards, Idea and Office status cards (`ThreadCards`).
- The Context policy and its settings (`conversations_settings`, Stage context limits), the Office instructions (`office_instructions_versions`), Allow changes (`changes_allowed`), fire alarm lifts (`fire_alarm_lifts`), what the user has seen (`thread_seen`).
- Sub-agents and Processes (`sub_agents_and_processes`, `sub_agent_messages`, `process_output`, `SessionFollowing`), images in messages, tokens per Thread and Task, the Live view's read model, people on Tasks, `read_threads`.
- Each session's place, Brief and Office tools (`SessionPlaces`, `Briefs`, `HAND_WRITTEN_TOOL_GROUPS`, `OfficeToolRulings`, `HeldCalls`), `run_environment_check`, `change_project_settings`, `CONVERSATIONS_PROMPT_TEMPLATES`.
- `change_project_settings` applies its sections in spec 6's order and refuses a bad publishing Pipeline before holding the call.
- Threads a Shelf tool starts (`ToolQuestionThreads`, `threads.started_by_tool`), each ended once by `ToolQuestionEnded`.
- The sample chat (`SampleChat`); drawn parts as plain text (`DrawnPartsText`), `DrawnPartsSettingService`.

## Talks to

- Engine (sessions, `OfficeToolRegistry`, `carrySession`, `EngineSessions.standInFor`/`usedUpUntil`), People (`RoleCards`, `Duties`, `EngineCascade` for engine, model and effort at `cascadeLocationOf`; `EngineCascadeModule` through `register`'s `imports`).
- Skills (session skills, `SkillCommands`), MCP servers (`SessionMcpServers`), Prompt templates (`PromptTemplates.textsOf`), Busy work (`BusyWork` for background Sub-agents).
- Projects: `ProjectBases`→`BaseCheckouts`, `ProjectRecordSource`→`ProjectRecords`, `ProjectOutputMasks`→`ProjectService`, `EnvironmentChecks.check`, `RunEnvironmentSwitchRegistry` (filled by Run environments); fills `TestTargetsChatThreads`.
- Work fills `TaskThreadSetups`, `InitiativeThreadSetups`, `WorkRecords`, `FireAlarmInThreads`, `MessageImages` and Bug-task/Initiative/Project appliers; Work and Pipelines reach Conversations through ports bound to `StageThreads`, `StageDecisions`, `ThreadRunner`, `WorkThreads`, `SessionThreads`, `DecisionService`.
- In `src/*-registration.ts` Files fills `FilesSpaceOutputMaskRegistry`, `BriefFilesSpaceRegistry`, `FilesSpaceMentionRegistry`; Installed apps `BriefInstalledAppRegistry`, `DatabaseAnswerMaskRegistry`, `ServerMentionRegistry`; Routines `BriefRoutineRegistry`; Devices `BriefAndroidEmulatorRegistry`. `ThreadLinkedFrom` fills Files' links
- `SessionThreads` alone tells a session's Thread (Work, Pipelines, Devices, Routines); People, Projects, Skills by `SessionPeopleForModules`. `ThreadService` is the Threads page.
- Notifications: `WaitingInConversations`→`WaitingOnTheUser`; Activity: `ActivitySessions`; Telemetry: `ThreadsAtWork.sessionsWorking()`; Pipelines: `ConsultationsOnTasks`→`TaskConsultations`, `TaskDecisionTimes`→`TimelineDecisions`, `StageThreadMessages`.

## Traps

- `MessagesLogged.threadChanged`: a change altering the Thread with its log passes the stored Thread as `before` to `logMessages`, or the web only reads the log on.
- `conversations-prompts.golden.ts` is never edited; parts render first as text (`renderedPart`, `flagField`, `optionLines`). Test apps providing `SessionPlaces`, `Briefs`, `StageThreads` or `ThreadRunner` import `ConversationsPromptTemplatesForTests`.
- Those test apps also provide `DrawnPartsText`, `MessageImages`, `ThreadImages`, `MessageImageRules`, `skillCommandsProvider()`, `OfficeInstructions` over `OfficeInstructionsRepositoryForTests`, bind `ConversationsSettingsForTests` and import `ScheduleModule`.
- `MessageImages` throws while nothing is registered: tests with some provide `MessageImagesInMemory`.
- A session never resumes on another engine (`engine-changed` starts fresh), but a stand-in counts as its own; under `Continuation.forced` no stand-in list applies.
- Moving a Stage session to a stand-in is only `StageThread.switchTo`/`carrySessionToEngine`: end, copy, persist the move, resume; a failed resume moves it back (`moveSessionBack`).
- `LiveSessions`' `end` waits for `settle`: never call it inside an opening's own chain (use `endSession`). An opening checks `SessionOpening.check` after each await.
- `StageThreads` reads a session with one reader for life; `endSession` waits for it. Stage sessions run `subAgentsInForeground`.
- A session on an Initiative works in `ProjectBases.folder` though it reads the Initiative's branch: Claude Code keys transcripts by folder. Its Brief is read before `ready()`: `listOnInitiative` must not fetch.
- An Agent Stage's session starts and resumes in `StageThreads`, never through `SessionPlaces`: what a Task's session reads (the bases as a readable folder) is set in both. It never awaits `ProjectBases.refresh` (a git sweep).
- A Task without a folder reads checkouts (`checkoutsPlace`).
- Process output is masked by whole lines (`WholeLines`, `HELD_LINE_MS`); a Task session's text is masked in `sessionLogLines` before it is stored or sent; sessions without a Project use `NO_MASK`.
- A running session can't change its Office tools: `ThreadRunner.answer` resumes one whose tools changed; changed duties start fresh (`duties-changed`), as an Allow changes switch does (`changes-switched`); a queued one applies in `ThreadRunner.change`/`opening` behind a sync `hasAllowChanges`.
- Tools offered follow the Authority alone (`offeredToPerson`); instructions follow held duties (`HeldDuties`). The Caretaker's unset rows are narrowed by `CARETAKER_LEFT_OUT_AT_DEFAULT`/`CARETAKER_ONLY_AT_DEFAULT`.
- `combinedMask` joins the Project's mask and Files spaces' credential masks; chats get the latter too.
- Write files ignores own work; Read files Never drops `list_files_spaces`. An Agent Stage's list is narrowed by `narrowedStageTools`.
- File Mentions go in each message's and Decision's transaction; with no source they read unresolved.
- `read_stage_history` and `read_threads` go in `PERSON_READING_OFFICE_TOOLS`, never `READING_OFFICE_TOOLS` (Agent Stages start from it). Test apps lacking Pipelines stub its list tools; lacking Files, add `FilesSpaceToolStandIns`.
- A held call never waits in the tool call: it opens an approval Decision; the identical repeat runs once (`approval_spent_at`). A chat has no Decision to wait in outside the inline form. `heldToCap` rules the tool's own row and `holdForGroup`'s value: past a cap, or a Proposal on a row without one, it holds as Ask me.
- Only `thread-runner.test.ts` leaves Threads answering.
- A Decision with `putTo` is out of `openDecisions()` and raises no Notification; `unansweredOn` keeps it; a chat's is in neither (`openInToolThreads()` has a tool's Thread's).
- `answer_decision` records `atUsersRequest`, never `answeredBy` (the Consultant's).
- `decisions.attachmentIds` have no foreign key: `open_decision` checks them.
- Bug-task answers hold the Decision's id (`KeyedLocks`) while Work creates the Task, with no transaction held; only The Office sets `createdTaskId`.
- Applying a Proposal holds its row (`updateProposal`); `office-instructions` and `duties` refuse a stale `from` in `apply` only. A `change` keeps only its rewritten fields and merges onto the card as it is.
- Rollback: `decisions` keeps the one-question columns filled (`oneQuestionView` …), Proposal Role cards keep `hardSwitches` beside `authority`; Proposals of unknown kinds map to `{kind: "unknown"}`.
- The generic `office-action` Proposal's fingerprint is rechecked at apply (`ProposalOutOfDate`); it isn't one transaction with the handler.
- A message counts as answered unless its kind is in `USERS_OWN_MESSAGE_KINDS`: a new user-made kind goes there.
- A list row (`ThreadSummary`) reads once per page, never a Brief or log; tests count queries.
- The controller alone reads a skill command (`messageCommand`).
- `LiveView` rereads only when a busy state flips.
- Metrics carry no ids.
- `sizeThreshold` goes through `readOnce`; writes through `forgettingReads`.
- Deleting a chat Thread has the engine remove its files (`forgetSession`) before its skills folder goes; Stats and `test_targets_chats` keep rows.
- `StageDecisions.open` with an `id` it has already answers that Decision and starts its Consultation if it hadn't (`walkDecisionId`). On a Task with no Thread it opens the Plans holder's (`TaskThreadSetups.planner()`) first.
- `ConversationsEarlierRecords` claims users only where JSON null.
- Auto mode's pass-on follows `Decision.autoMode`, not the Task's.
- In a Thread a tool started, a hand-written Office tool not in `tool-thread-limits.ts` is refused; `app.module.test.ts` lists those allowed.

## Spec

- [2.4 Conversations](../../../../../docs/spec/2.4-conversations.md), [2.4.1 Threads](../../../../../docs/spec/2.4.1-threads.md), [2.4.2 Decisions](../../../../../docs/spec/2.4.2-decisions.md), [2.4.3 Consultations](../../../../../docs/spec/2.4.3-consultations.md)
- [2.4.4 Messages](../../../../../docs/spec/2.4.4-messages.md), [2.4.5 Stopping and restarts](../../../../../docs/spec/2.4.5-stopping-and-restarts.md), [2.4.6 Reading records](../../../../../docs/spec/2.4.6-reading-records.md), [2.5 Context policy](../../../../../docs/spec/2.5-context-policy.md)
- [2.9 Sub-agents and Processes](../../../../../docs/spec/2.9-sub-agents-and-processes.md), [5.4.6 Stand-in Engines](../../../../../docs/spec/5.4.6-stand-in-engines-and-usage-windows.md), [6 Permissions](../../../../../docs/spec/6-permissions-and-safety.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

ContextPolicySettingsService, StageContextLimits, DecisionService, DecisionWaitingOnTheUser, ConsultationsOnTasks, ConsultationOnTask, InitiativeThreadSetups, InitiativeThreadRequest, InitiativeThreadSetup, InitiativeThreadSource, InitiativeBranchReads, FireAlarmInThreads, ThreadsFireAlarm, InterruptedAnswers, SubAgentsAndProcesses, ProposalAppliers, BugTaskApplier, CreatedBugTask, ProposalApplier, SettingProposalApplier, BugTaskFields, TaskDecisionTimes, StageDecisions, StageDecisionRequest, stageAnswerOf, StageAnswer, decisionSummary, StageThreads, StageSessionSettings, ExperimentThreadRequest, StageThread, StageThreadRequest, StageTurn, SwitchFailed, StageThreadMessages, StageRunWindow, TaskTokens, TaskThreadSetups, TaskThreadRequest, TaskThreadSetup, TaskThreadSource, ThreadRunner, SessionStops, SessionThreads, BriefFilesSpaceRegistry, FilesSpaceMentionRegistry, ServerMentionRegistry, ServerMentionSource, ShelfToolMentionRegistry, ShelfToolMentionSource, ServerMention, DatabaseAnswerMaskRegistry, FilesSpaceOutputMaskRegistry, FilesSpaceOutputMasks, ThreadLinkedFrom, FilesSpaceMentionSource, MentionReader, FilesSpaceEntryAddress, MentionedEntryState, MentionedFolderEntry, MentionedFolderReading, ThreadLinkPlace, FILES_SPACE_STAGE_TOOLS, BriefFilesSpace, BriefFilesSpaceSource, BriefFilesSpaces, BriefWorkPlace, BriefAndroidEmulatorRegistry, BriefInstalledAppRegistry, BriefRoutineRegistry, BriefRoutineSource, BriefInstalledAppSource, BriefWork, ANDROID_EMULATOR_STAGE_TOOLS, INSTALLED_APP_STAGE_TOOLS, ShareableThreads, ShareableThread, ThreadCards, ActivitySessions, ActiveSession, ActiveSessionSubject, ActiveSessionWaitingOn, ThreadsAtWork, AllowChanges, ExperimentThreadRemoval, ThreadService, WaitingOnTheUser, InitiativeReply, WorkThreadReadings, WorkHome, WorkThread, WorkThreadMessages, WorkThreads, InitiativeThreadOpening, TaskThreadStarting, WorkRecords, ProjectWork, TaskSubject, WorkRecordSource, MessageImageOwner, MessageImages, MessageImageSource, NewMessageImage, StoredMessageImage, ConversationsModule, PlanningThreadElsewhere, APPROVAL_OPTIONS, DecisionAnswered, DecisionClosed, DecisionOpened, DecisionReopened, DeliveryMarked, MessagesLogged, ProposalApplied, ProposalDeclined, ProposalDrafted, ThreadSeen, ThreadSessionMovedToEngine, ThreadDeleted, ThreadStarted, TokensCounted, ToolQuestionEnded, TurnEnded, ProposalService, PipelineStage, ProjectPipelineFields, ProposedInitiativeChange, ProposedPipelineChange, ProposedFeatureSwitches, ProposedProject, ProposedProjectPipelineChange, ProposedSettingChange, ProposedStageTemplateChange, CALLING_RULE, CHANGE_PROJECT_SETTINGS_TOOL, LIST_PIPELINES_TOOL, LIST_STAGE_TEMPLATES_TOOL, PROPOSE_PROJECT_TOOL, PERSON_READING_OFFICE_TOOLS, READ_REPOSITORY_TOOL, READ_STAGE_HISTORY_TOOL, READ_THREADS_TOOL, READING_OFFICE_TOOLS, RUN_ENVIRONMENT_CHECK_TOOL, ProposalRefused, ChatNotFound, ThreadNotFound, ThreadRefused, ToolDayLimit, ToolQuestionThreads, ToolQuestion, StartedByTool, ToolQuestionOutcome

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: ActivitySessions, BriefAndroidEmulatorRegistry, BriefFilesSpaceRegistry, BriefInstalledAppRegistry, ConsultationsOnTasks, ContextPolicySettingsService, ConversationsModule, DecisionService, FilesSpaceMentionRegistry, FilesSpaceMentionSource, FilesSpaceOutputMaskRegistry, InterruptedAnswers, MentionedEntryState, ProposalService, SessionThreads, StageDecisions, StageThreadMessages, StageThreads, SubAgentsAndProcesses, TaskDecisionTimes, TaskTokens, ThreadCards, ThreadLinkedFrom, ThreadRunner, ThreadsAtWork, WaitingOnTheUser, WorkThreads
- `apps/service/src/modules/activity`: DecisionAnswered, DecisionClosed, DecisionOpened, DecisionReopened, DeliveryMarked, MessagesLogged, ThreadSeen, ThreadStarted, TurnEnded
- `apps/service/src/modules/experiments`: ContextPolicySettingsService, ExperimentThreadRemoval, READING_OFFICE_TOOLS, SessionThreads, StageThread, StageThreads, StageTurn, WorkRecords
- `apps/service/src/modules/installed-apps`: APPROVAL_OPTIONS, ChatNotFound, DatabaseAnswerMaskRegistry, DecisionAnswered, ProposalRefused, ServerMention, ServerMentionRegistry, ServerMentionSource, SessionStops, SessionThreads, ThreadRefused, ThreadService
- `apps/service/src/modules/notifications`: DecisionAnswered, DecisionClosed, DecisionOpened, DecisionReopened, MessagesLogged, ProposalApplied, ProposalDeclined, ProposalDrafted, TokensCounted, TurnEnded, decisionSummary
- `apps/service/src/modules/page-bridge`: SessionStops, SessionThreads, ShareableThreads
- `apps/service/src/modules/pipelines`: ANDROID_EMULATOR_STAGE_TOOLS, CHANGE_PROJECT_SETTINGS_TOOL, DecisionAnswered, FILES_SPACE_STAGE_TOOLS, INSTALLED_APP_STAGE_TOOLS, LIST_PIPELINES_TOOL, LIST_STAGE_TEMPLATES_TOOL, PipelineStage, ProposalAppliers, ProposalRefused, ProposedPipelineChange, ProposedProjectPipelineChange, ProposedStageTemplateChange, READING_OFFICE_TOOLS, READ_STAGE_HISTORY_TOOL, RUN_ENVIRONMENT_CHECK_TOOL, stageAnswerOf
- `apps/service/src/modules/routines`: BriefRoutineRegistry, SessionThreads
- `apps/service/src/modules/shelf-tools`: AllowChanges, SessionThreads, ShelfToolMentionRegistry, ShelfToolMentionSource, ThreadCards, ThreadDeleted, ThreadNotFound, ThreadService, TokensCounted, ToolDayLimit, ToolQuestionEnded, ToolQuestionThreads, TurnEnded, WorkHome, WorkThreadReadings
- `apps/service/src/modules/work`: BugTaskFields, CALLING_RULE, CreatedBugTask, FireAlarmInThreads, InitiativeBranchReads, InitiativeThreadRequest, InitiativeThreadSetup, InitiativeThreadSetups, InitiativeThreadSource, MessageImageOwner, MessageImageSource, MessageImages, NewMessageImage, PlanningThreadElsewhere, ProjectWork, ProposalAppliers, ProposalRefused, ProposedFeatureSwitches, ProposedInitiativeChange, ProposedProject, ProposedSettingChange, READING_OFFICE_TOOLS, StoredMessageImage, TaskSubject, TaskThreadRequest, TaskThreadSetup, TaskThreadSetups, TaskThreadSource, ThreadsAtWork, ThreadsFireAlarm, WorkRecordSource, WorkRecords

## Domain events

- `domain/conversation-events.ts`: ThreadStarted, ThreadRenamed, ThreadSeen, ThreadDeleted, MessagesLogged, DeliveryMarked, TurnEnded, ToolQuestionEnded, TokensCounted, ContextRead, ThreadSessionMovedToEngine, ContextOverrideChosen, DecisionOpened, DecisionAnswered, DecisionClosed, DecisionReopened, ProposalDrafted, ProposalApplied, ProposalDeclined, SizeThresholdChanged, OfficeInstructionsChanged, DrawnPartsSettingChanged, SubAgentOrProcessChanged, SubAgentMessagesKept, ProcessOutputKept, LiveViewChanged

## HTTP routes (under `/api`)

- `GET /decisions/open`: DecisionsController.listOpen
- `GET /tasks/:taskId/decisions/unanswered`: DecisionsController.listUnansweredOn
- `POST /decisions/:id/answer`: DecisionsController.answer
- `GET /settings/drawn-parts`: DrawnPartsSettingController.read
- `GET /fire-alarm/lifts`: FireAlarmLiftsController.list
- `PUT /fire-alarm/lifts/:threadId`: FireAlarmLiftsController.lift
- `DELETE /fire-alarm/lifts/:threadId`: FireAlarmLiftsController.takeBack
- `GET /live-view`: LiveViewController.read
- `GET /settings/office-instructions`: OfficeInstructionsController.read
- `GET /proposals/open`: ProposalsController.listOpen
- `GET /proposals/:id`: ProposalsController.read
- `POST /proposals/:id/apply`: ProposalsController.apply
- `POST /proposals/:id/decline`: ProposalsController.decline
- `GET /settings/size-threshold`: SizeThresholdController.read
- `GET /settings/stage-context-limits`: StageContextLimitsController.read
- `GET /threads/:id/sub-agents-and-processes`: SubAgentsAndProcessesController.list
- `GET /threads/:id/sub-agents/:callId/messages`: SubAgentsAndProcessesController.messages
- `GET /threads/:id/processes/:callId/output`: SubAgentsAndProcessesController.output
- `GET /chats/activity`: ThreadsController.activityInChats
- `GET /people-working`: ThreadsController.peopleWorking
- `GET /chats/:roleKey/threads`: ThreadsController.listInChat
- `POST /chats/:roleKey/threads`: ThreadsController.startInChat
- `POST /chats/:roleKey/threads/delete`: ThreadsController.deleteInChat
- `GET /tasks/:taskId/threads`: ThreadsController.listOnTask
- `GET /tasks/:taskId/conversation`: ThreadsController.conversation
- `GET /tasks/:taskId/conversation/:roleKey/brief`: ThreadsController.firstBrief
- `POST /tasks/:taskId/conversation/:roleKey/thread`: ThreadsController.openPersonsThread
- `GET /initiatives/:initiativeId/threads`: ThreadsController.listOnInitiative
- `GET /experiments/:experimentId/threads`: ThreadsController.listOnExperiment
- `GET /roles/:roleKey/task-threads`: ThreadsController.listOnTasksWith
- `GET /threads/:id`: ThreadsController.read
- `PUT /threads/:id/title`: ThreadsController.rename
- `PUT /threads/:id/context-override`: ThreadsController.chooseOverride
- `PUT /threads/:id/allow-changes`: ThreadsController.allow
- `DELETE /threads/:id/allow-changes`: ThreadsController.switchOff
- `POST /threads/:id/stop`: ThreadsController.stop
- `PUT /threads/:id/seen`: ThreadsController.markSeen
- `GET /threads/:id/messages`: ThreadsController.messages
- `POST /threads/:id/messages`: ThreadsController.send

## Tables

- `adapters/postgres/changes-allowed.schema.ts`: changes_allowed, changes_allowed_requests
- `adapters/postgres/conversations-settings.schema.ts`: conversations_settings
- `adapters/postgres/files-space-mentions.schema.ts`: thread_files_space_mentions
- `adapters/postgres/fire-alarm-lifts.schema.ts`: fire_alarm_lifts
- `adapters/postgres/office-instructions.schema.ts`: office_instructions_versions
- `adapters/postgres/sub-agents-and-processes.schema.ts`: sub_agents_and_processes, sub_agent_messages, process_output
- `adapters/postgres/thread-seen.schema.ts`: thread_seen
- `adapters/postgres/threads.schema.ts`: threads, thread_messages, decisions, proposals

## Files

[FILES.md](FILES.md) lists every file with what it exports.
