# Files of `apps/service/src/modules/conversations`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `conversations.module.ts`: ConversationsModuleOptions, ConversationsModule
- `index.domain.ts`: CHANGE_PROJECT_SETTINGS_TOOL, RUN_ENVIRONMENT_CHECK_TOOL
- `index.fixtures.ts`: Briefs, ThreadRepository, ANN_LEE, BEN_ITO, aDecision, aThread, aUserMessage, isAllowedInToolThread, isAlwaysAskedInToolThread, answeredApproval, officeToolRulingsOver
- Tests: conversations.module.test.ts

## adapters/http/

- `contract-drawn-parts-text.ts`: ContractDrawnPartsText
- `contract-message-image-rules.ts`: ContractMessageImageRules
- `conversation-responses.ts`: toThreadResponse, toThreadSummaryResponse, toTaskThreadSummaryResponse, toPeopleWorkingResponse, toChatActivityResponse, CardRecords, toTaskConversationResponse, toMessageResponse, toProposalResponse, toDecisionResponse
- `conversations-settings-office-actions.controller.ts`: ConversationsSettingsOfficeActionsController
- `decisions.controller.ts`: DecisionsController
- `devops-chat.fixtures.ts`: NINA_ROLE_CARDS, NINA_DUTIES, aSkillName, DevopsChat
- `drawn-parts-setting.controller.ts`: DrawnPartsSettingController
- `fire-alarm-lifts.controller.ts`: FireAlarmLiftsController
- `live-view-responses.ts`: toLiveViewResponse
- `live-view.controller.ts`: LiveViewController
- `office-instructions.controller.ts`: OfficeInstructionsController
- `proposals.controller.ts`: ProposalsController
- `size-threshold.controller.ts`: SizeThresholdController
- `stage-context-limits.controller.ts`: StageContextLimitsController
- `sub-agent-and-process-responses.ts`: toSubAgentOrProcessResponse, toSubAgentResponse, toProcessResponse, toSubAgentMessageResponse, toSubAgentMessagesResponse, toOutputChunkResponse, toProcessOutputResponse
- `sub-agents-and-processes.controller.ts`: SubAgentsAndProcessesController
- `thread-refusals.filter.ts`: ThreadRefusalsFilter
- `threads.controller.ts`: THREAD_IMAGE_UPLOAD_ROUTE, ThreadsController
- Tests: conversation-responses.test.ts, live-view.controller.test.ts, sub-agents-and-processes.controller.test.ts, threads.controller.full.test.ts, threads.controller.test.ts

## adapters/office-actions/

- `conversations-settings-office-actions.ts`: ConversationsSettingsOfficeActions
- Tests: conversations-settings-office-actions.test.ts

## adapters/office-tools/

- `action-office-tools.ts`: actionInputWith
- `bug-task-office-tools.ts`: BUG_TASK_DECISION_OPENED, BugTaskOfficeTools
- `command-output-words.ts`: refusal, tailOf, fenced
- `database-query-office-tools.ts`: DatabaseQueryOfficeTools
- `decision-office-tools.ts`: DecisionOfficeTools
- `drawn-parts-office-tools.ts`: DrawnPartsOfficeTools
- `environment-check-office-tools.ts`: ENVIRONMENT_CHECK_TOOL_TIMEOUT_MS, EnvironmentCheckOfficeTools
- `link-card-office-tools.ts`: LinkCardOfficeTools
- `memory-office-tools.fixtures.ts`: Draft, SESSION, toolWith, card
- `memory-office-tools.ts`: MemoryOfficeTools
- `project-setting-office-tools.fixtures.ts`: SESSION, TASK, SECRET_VALUE, BY_NINA, SHOP, WEB_TARGET, BUILD_ACTION, RELEASE_ACTION, Change, toolsWith, ProjectSettingServices, toolsOn, runOf, checkOf, approvalLinesOf
- `project-setting-office-tools.ts`: ProjectSettingOfficeTools
- `prompt-template-office-tools.fixtures.ts`: A_GREETING, A_BRIEF, promptTemplateTools
- `prompt-template-office-tools.ts`: PromptTemplateOfficeTools
- `proposal-office-tools.ts`: ProposalOfficeTools
- `refused-to-the-agent.ts`: refusedToTheAgent
- `skill-office-tools.ts`: SkillOfficeTools
- `test-target-office-tools.ts`: targetInput, TargetInput, proposedTargets
- `thread-history-office-tool.ts`: ThreadHistoryOfficeTool
- `workstation-command-office-tools.ts`: WorkstationCommandOfficeTools
- Tests: database-query-office-tools.test.ts, drawn-parts-office-tools.test.ts, environment-check-office-tools.test.ts, memory-office-tools.full.test.ts, memory-office-tools.test.ts, project-setting-office-tools.full.test.ts, project-setting-office-tools.test.ts, project-setting-records.full.test.ts, prompt-template-office-tools.full.test.ts, prompt-template-office-tools.test.ts, proposal-office-tools.full.test.ts, workstation-command-office-tools.test.ts

## adapters/postgres/

- `changes-allowed.schema.ts`: changesAllowed, changesAllowedRequests
- `conversations-earlier-records.ts`: ConversationsEarlierRecords
- `conversations-settings.schema.ts`: conversationsSettings
- `files-space-mention-rows.ts`: mentionRowsOfMessages, mentionRowsOfDecision
- `files-space-mentions.schema.ts`: threadFilesSpaceMentions
- `fire-alarm-lifts.schema.ts`: fireAlarmLifts
- `office-instructions.schema.ts`: officeInstructionsVersions
- `postgres-changes-allowed-repository.ts`: PostgresChangesAllowedRepository
- `postgres-chat-activity-repository.fixtures.ts`: app, database, repository, threads, AT, aThreadWithAnswer, setUpEachTest
- `postgres-chat-activity-repository.ts`: PostgresChatActivityRepository
- `postgres-conversations-settings.ts`: PostgresConversationsSettings
- `postgres-database-reading.ts`: PostgresDatabaseReading
- `postgres-fire-alarm-lift-repository.ts`: PostgresFireAlarmLiftRepository
- `postgres-office-instructions-repository.fixtures.ts`: ROLLED_BACK, app, database, rolledBack, save, setUpEachTest
- `postgres-office-instructions-repository.ts`: PostgresOfficeInstructionsRepository
- `postgres-sub-agent-and-process-repository.ts`: PostgresSubAgentAndProcessRepository
- `postgres-thread-files-space-mentions.ts`: PostgresThreadFilesSpaceMentions
- `postgres-thread-repository.fixtures.ts`: app, repository, aThreadOfItsOwn, AT, setUpEachTest
- `postgres-thread-repository.ts`: PostgresThreadRepository
- `saved-decision-forms.ts`: toSavedQuestions, fromSavedQuestions, toSavedFormAnswer, fromSavedFormAnswer
- `sub-agents-and-processes.schema.ts`: subAgentsAndProcesses, subAgentMessages, processOutput
- `thread-seen.schema.ts`: threadSeen
- `threads.schema.ts`: SavedPassedOn, SavedMessage, SavedDecisionAnswerLine, SavedQuestion, SavedQuestionAnswer, SavedFormAnswer, ThreadSessionRow, threads, threadMessages, decisions, proposals
- Tests: conversations-earlier-records.test.ts, postgres-changes-allowed-repository.test.ts, postgres-chat-activity-repository.full.test.ts, postgres-chat-activity-repository.test.ts, postgres-conversations-settings.test.ts, postgres-database-reading.test.ts, postgres-office-instructions-repository.full.test.ts, postgres-office-instructions-repository.test.ts, postgres-sub-agent-and-process-repository.test.ts, postgres-thread-files-space-mentions.full.test.ts, postgres-thread-repository.full.test.ts, postgres-thread-repository.test.ts, saved-decision-forms.test.ts

## adapters/projects/

- `projects-test-targets-chat-registration.ts`: draftsTestTargetsOf, ProjectsTestTargetsChatRegistration
- Tests: projects-test-targets-chat-registration.test.ts

## adapters/prompt-templates/

- `conversations-prompt-templates.fixtures.ts`: ConversationsPromptTemplatesForTests
- `conversations-prompt-templates.ts`: ConversationsPromptTemplates
- Tests: conversations-prompt-templates.test.ts

## adapters/proposals/

- `duty-proposals.ts`: DutyProposals
- `office-instructions-proposals.ts`: OfficeInstructionsProposals
- `prompt-template-proposals.ts`: PromptTemplateProposals
- `size-threshold-proposals.ts`: SizeThresholdProposals

## adapters/session-people/

- `session-people-source.ts`: SessionPeopleForModules

## adapters/websocket/

- `live-view-web-events.ts`: LiveViewWebEvents
- `thread-web-events.ts`: ThreadWebEvents

## application/

- `action-proposals.ts`: ActionProposals
- `activity-sessions.ts`: ActivitySessions
- `allow-changes-switch.ts`: hasAllowChanges
- `allow-changes.ts`: AllowChanges
- `approval-holds.fixtures.ts`: RunEveryOfficeToolCall
- `approval-holds.ts`: HeldMcpToolCall, ApprovalHolds
- `barge-ins.ts`: BargeInMessage, BargeInsAfterTurn, BargeIns
- `brief-android-emulator-registry.ts`: BriefAndroidEmulatorRegistry
- `brief-files-space-registry.ts`: BriefFilesSpaceRegistry
- `brief-installed-app-registry.ts`: BriefInstalledAppRegistry
- `brief-routine-registry.ts`: BriefRoutineRegistry
- `briefs.ts`: Briefs
- `bug-task-decisions.ts`: BugTaskProposal, BugTaskDecisions
- `call-chains.ts`: CallChains
- `chat-activity.ts`: ThreadActivity, ChatActivity
- `chat-thread-deletions.ts`: ChatThreadDeletions
- `closed-consultation-proposals.ts`: ClosedConsultationProposals
- `consultations-on-tasks.ts`: ConsultationOnTask, ConsultationsOnTasks
- `consultations.ts`: STOPPED_BY_THE_FIRE_ALARM, Consultations
- `context-policy-settings.ts`: ContextPolicySettingsService
- `database-answer-mask-registry.ts`: DatabaseAnswerMaskRegistry
- `decision-service.ts`: DecisionWaitingOnTheUser, AutoModeRecord, OpenedDecision, DecisionService
- `drawn-parts-setting.ts`: DrawnPartsSettingService
- `duties.fixtures.ts`: DutiesStandIn, dutiesProvider
- `experiment-thread-removal.ts`: ExperimentThreadRemoval
- `files-space-mention-registry.ts`: FilesSpaceMentionRegistry
- `files-space-output-mask-registry.ts`: FilesSpaceOutputMaskRegistry
- `fire-alarm-in-threads.ts`: ThreadsFireAlarm, FireAlarmInThreads
- `fire-alarm-lifts.ts`: HELD_BY_THE_FIRE_ALARM, FireAlarmLifts
- `held-calls.fixtures.ts`: SESSION, CALL, request, Setup, heldCallsWith, anApproval, aHeldCallApproval, call
- `held-calls.ts`: HeldCallOutcome, HeldCallRequest, HeldCall, HeldCalls
- `history-records.ts`: historyRecordsOf, personWords
- `initiative-thread-setups.ts`: InitiativeThreadRequest, InitiativeThreadSetup, InitiativeThreadSource, InitiativeThreadSetups
- `interrupted-answers.ts`: InterruptedAnswers
- `link-cards.ts`: LinkCardRequest, LinkCards
- `live-sessions.ts`: SessionPhase, SessionOwner, OpeningStopped, SessionOpening, BargeInWritten, LiveSessions
- `live-view.ts`: LiveView
- `mentioned-records.ts`: MentionedRecords
- `message-images.fixtures.ts`: MessageImagesInMemory
- `message-images.ts`: StoredMessageImage, NewMessageImage, MessageImageSource, MessageImages
- `office-action-proposals.ts`: OfficeActionProposals
- `office-instructions.ts`: OfficeInstructions
- `office-tool-rulings.fixtures.ts`: officeToolRulingsOver, answeredApproval
- `office-tool-rulings.ts`: OfficeToolRulings
- `open-page-records.fixtures.ts`: openPageRecordProviders
- `project-command-proposals.ts`: ProjectCommandProposals
- `proposal-appliers.ts`: ProposalApplier, SettingProposalApplier, CreatedBugTask, BugTaskApplier, ProposalAppliers
- `proposal-service.ts`: ProposalWaitingOnTheUser, ProposalService
- `role-proposals.ts`: RoleProposals
- `sample-chat-answers.ts`: SampleAnswer, RECORDED_ANSWERS, MADE_UP_ANSWERS
- `sample-chat.ts`: SAMPLE_CHAT_TITLE, SampleChat
- `server-mention-registry.ts`: ServerMentionRegistry
- `session-carry.ts`: SessionCarry, CarriedSession, SessionCarrying, carrySessionToEngine
- `session-log.ts`: SessionEvent, SessionLogger, sessionLogLines
- `session-mcp-servers.fixtures.ts`: SessionMcpServersStandIn, HeldPreparation, sessionMcpServersStandIn
- `session-memory.fixtures.ts`: MemoryAsk, sessionMemoryProvider
- `session-memory.ts`: SessionMemory
- `session-places.ts`: SessionPlace, SessionMetric, SessionPlaces
- `session-role.fixtures.ts`: aPlannerCard
- `session-start-watch.ts`: SESSION_START_SILENCE_MS, SessionStartStep, WatchedSessionStart, SessionStartWatch
- `session-stops.ts`: SessionStops
- `session-threads.ts`: SessionThreads
- `shareable-threads.ts`: ShareableThread, ShareableThreads
- `shelf-tool-mention-registry.ts`: ShelfToolMentionRegistry
- `skill-commands.fixtures.ts`: SkillCommandsStandIn, skillCommandsProvider
- `skill-install-proposals.ts`: SkillInstallProposals
- `skill-proposals.ts`: SkillProposals
- `skill-update-proposals.ts`: SkillUpdateProposals
- `stage-decisions.ts`: StageQuestion, StageDecisionRequest, OpenedStageDecision, StageDecisions
- `stage-thread-messages.ts`: StageThreadMessages
- `stage-threads.ts`: StageSessionSettings, StageThreadRequest, StageThreadStandIn, ExperimentThreadRequest, StageSessionAhead, StageTurn, StageTurnContext, AskedDecision, StageThread, StageThreads, stageThreadTelemetry
- `stand-in-dependencies.fixtures.ts`: madeWithStandIns
- `sub-agents-and-processes.ts`: FollowedSession, SubAgentMessagesRead, ProcessOutputRead, SubAgentsAndProcesses, SessionFollowing
- `task-conversations.ts`: TaskConversations
- `task-decision-times.ts`: DecisionTimes, TaskDecisionTimes
- `task-thread-setups.ts`: TaskThreadRequest, taskThreadRequest, TaskThreadSetup, TaskThreadSource, TaskThreadSetups
- `task-tokens.ts`: EngineIdTokens, ConsultationTokens, TaskTokens
- `test-target-proposals.ts`: TestTargetProposals
- `thread-cards.ts`: ThreadCards
- `thread-contexts.ts`: ThreadReading, ThreadContexts
- `thread-history.ts`: ThreadHistoryQuery, StageRunWindow, ThreadHistory
- `thread-images.ts`: MessageImageContent, PastedImage, FOREIGN_IMAGE_PROBLEM, ThreadImages
- `thread-linked-from.ts`: ThreadLinkedFrom
- `thread-runner.ts`: ThreadStop, SkillCommandSent, SentWith, ThreadRunner, threadTelemetry
- `thread-service.ts`: ThreadService
- `thread-summaries.ts`: ThreadSummary, TaskThreadSummary, ThreadSummaries
- `threads-at-work.ts`: ThreadsAtWork
- `tool-day-limit.ts`: ToolDayLimit
- `tool-question-threads.ts`: ToolQuestionThreads
- `waiting-on-the-user.ts`: InitiativeReply, WaitingOnTheUser
- `work-records.fixtures.ts`: NO_WORK_RECORDS, taskSubjectsAs
- `work-records.ts`: WorkRecordSource, TaskSubject, ProjectWork, OwnWorkCheck, WorkRecords
- `work-thread-readings.ts`: WorkHome, WorkThread, WorkThreadMessage, WorkThreadMessages, WorkThreadReadings
- `work-threads.ts`: InitiativeThreadWaiting, InitiativeThreadOpening, TaskThreadStarting, WorkThreads
- Tests: android-emulator-brief.test.ts, briefs.full.test.ts, consultations.full.test.ts, consultations.test.ts, copilot-cli-test-project-check.test.ts, decision-service.test.ts, devops-proposals.full.test.ts, devops-skill-sources.full.test.ts, files-space-mention-registry.test.ts, files-space-output-mask-registry.test.ts, files-spaces-brief.test.ts, held-calls.full.test.ts, held-calls.test.ts, installed-apps-brief.test.ts, link-cards.full.test.ts, live-sessions.test.ts, live-view.full.test.ts, message-images-test-project-check.test.ts, missing-command-set-up-by-devops.full.test.ts, office-instructions.full.test.ts, office-instructions.test.ts, office-tool-rulings.full.test.ts, openai-compatible-api-test-project-check.test.ts, proposal-appliers.test.ts, proposal-service.full.test.ts, proposal-service.test.ts, sample-chat.test.ts, server-mention-registry.test.ts, session-log.test.ts, session-memory.full.test.ts, session-start-watch.test.ts, session-telemetry.full.test.ts, shelf-tool-mention-registry.test.ts, stage-threads.full.test.ts, stage-threads.test.ts, sub-agents-and-processes.test.ts, task-decision-times.test.ts, task-tokens.test.ts, thread-history.test.ts, thread-runner.test.ts, threads-at-work.test.ts, waiting-on-the-user.full.test.ts, work-thread-readings.test.ts

## domain/

- `activity-sessions.ts`: ActiveSessionWaitingOn, ActiveSessionSubject, ActiveSession, activeSessionsOf
- `android-emulator-tool-names.ts`: ANDROID_EMULATOR_TOOL_GROUPS, ANDROID_EMULATOR_STAGE_TOOLS
- `auto-mode-consultation-template.ts`: AUTO_MODE_CONSULTATION, autoModeConsultationPart
- `auto-mode-switch.ts`: AutoModeSwitch, AskedIn, autoModeSwitchOf
- `brief-templates.ts`: BRIEF_MEMORY, BRIEF_PROJECTS, BRIEF_LATEST_EXCHANGES, BRIEF_ANSWERED_DECISIONS, BRIEF_OPEN_DECISION, BRIEF_OPEN_DECISION_ON_INITIATIVE, NEW_CHAT_THREAD_BRIEF, FRESH_CHAT_THREAD_BRIEF, FRESH_PERSONS_THREAD_BRIEF, TASK_THREAD_BRIEF, INITIATIVE_THREAD_BRIEF, BRIEF_OFFICE_TOOLS, BRIEF_FILES_SPACES, BRIEF_INSTALLED_APPS, BRIEF_ANDROID_EMULATOR, BRIEF_ROUTINE, BRIEF_TEMPLATES
- `brief.ts`: Brief, BriefProject, CHAT_EXCHANGES_TOKENS, MEMORY_TOKENS, estimatedTokens, BriefMemoryNote, BriefMemory, NO_MEMORY, MemoryReach, selectMemory, newChatThreadBrief, freshChatThreadBrief, freshPersonsThreadBrief, TaskThreadRecord, taskThreadBrief, InitiativeThreadRecord, initiativeThreadBrief, knowledgeBaseLine, withKnowledgeBase, BriefToolArea, BriefOfficeTools, withOfficeToolAreas, BriefFilesSpacesPart, withFilesSpaces, BriefInstalledApp, withInstalledApps, withAndroidEmulator, BriefRoutine, BriefRoutineLastRun, BriefRoutineFinding, withRoutine, briefFollowedBy
- `canonical-call.ts`: canonicalCall
- `chat-activity.ts`: ChatThreadActivity, AnsweredThread, PersonChatActivity, hasAnswered, chatActivityOfPeople
- `chat-not-found.ts`: ChatNotFound
- `consult.ts`: THE_OFFICE, APPROVAL_OPTIONS, approvalQuestion, CALL_STEPS, Consult, ConsultedParty, ConsultantPerson, consultantNamed, requestToOneselfRefusal, CallChain, callChain, canCall, callProblems, PassingOnTo, passedOnTo, consultDecision, consultantAnswerProblems, consultationTitle, consultationOpening, consultationAskedLine, consultationAnswerLine, backToTheCallerWords, passedOnToTheUserWords, couldNotAnswerWords, consultantCouldNotAnswerWords, couldNotAnswerLine
- `context-policy.fixtures.ts`: NOW, MINUTE, aContinuation
- `context-policy.ts`: SessionDefault, ContextMove, ContextReason, ContextPolicySettings, DEFAULT_CONTEXT_POLICY_SETTINGS, Continuation, ContextAlternative, ContextDecision, decideContext, ContextMoveSummary, summarizeContext
- `conversation-events.ts`: ThreadStarted, ThreadRenamed, ThreadSeen, ThreadDeleted, MessagesLogged, DeliveryMarked, TurnEnded, ToolQuestionEnded, TokensCounted, ContextRead, ThreadSessionMovedToEngine, ContextOverrideChosen, DecisionOpened, DecisionAnswered, DecisionClosed, DecisionReopened, ProposalDrafted, ProposalApplied, ProposalDeclined, SizeThresholdChanged, OfficeInstructionsChanged, DrawnPartsSettingChanged, SubAgentOrProcessChanged, SubAgentMessagesKept, ProcessOutputKept, LiveViewChanged
- `conversation-tabs.ts`: TabConsultation, PlanningThreadElsewhere, ConversationTab, conversationTabs, isClosedConsultationOnTask
- `conversations-prompt-templates.ts`: CONVERSATIONS_PROMPT_TEMPLATES
- `conversations-prompts.golden-cases.fixtures.ts`: goldenCaseOutputs
- `conversations-prompts.golden.ts`: GOLDEN_OUTPUTS
- `database-reading-rules.ts`: EXCLUDED_TABLES, READABLE_SCHEMA, CALLABLE_FUNCTIONS_SCHEMA, refusedByName, queryTextProblems, planProblems
- `decision-not-found.ts`: DecisionNotFound
- `decision.fixtures.ts`: aDecision, AT, TASK_HOME, SESSION, DRAFT, THREE_QUESTIONS, WARM, refusalOf
- `decision.ts`: isApproval, Recommendation, isBugTask, DecisionKind, ProposedBugTask, BugTaskFields, BUG_TASK_OPTIONS, CREATE_THE_BUG_TASK, FIX_THE_BUG_NOW, HeldCallCard, heldCallQuestion, ChoiceQuestion, ChoiceOfSeveralQuestion, RecommendationOfSeveral, OpenQuestion, DecisionQuestion, hasOptions, recommendedOptions, DecisionDraft, bugTaskDraft, proposedBugTaskProblems, bugTaskToCreate, QuestionAnswer, DecisionAnswer, isDismissal, oneOptionAnswer, oneWordsAnswer, AtUsersRequest, AnswerGivenBy, GivenAnswer, Answerer, answerGivenBy, PassedOn, AutoModeRouting, firstPutToInAutoMode, Decision, closedDecisionRefusal, isOpen, isTheOfficesOwn, DecisionOnTask, isOnTask, onlyChoice, decisionSummary, decisionProblems, attachmentProblems, answerProblems, createsTheBugTask, fixesTheBugNow, bugTaskAnswerProblems, dismissProblems, answerForUserProblems, questionAnswerWords, formAnswerWords, OneQuestionView, oneQuestionView, OneQuestionKind, formFromOne, oneQuestionKind, OneQuestionAnswer, oneAnswerView, formAnswerFromOne
- `deletion-lock.ts`: DeletionLock, deletionLockOf, deletionLockWords
- `files-space-mention.ts`: FilesSpaceEntryKind, FilesSpaceEntryAddress, FilesSpaceMention, MentionedEntryState, MentionedFolderEntry, MentionedFolderReading, FOLDER_LINK_LISTING, MentionedFilesSpaceEntry, mentioningTextOf, eachMentionOnce, briefWithMentionedFilesSpaceEntries, withMentionedFilesSpaceEntries, MentionAuthor, mentionAuthorOf, mentionAuthorWords, ThreadMentionRecord, ThreadLinkPlace, UNTITLED_THREAD, threadLinkPlaces
- `files-space-tool-names.ts`: LIST_FILES_SPACES_TOOL, COPY_TO_WORKTREE_TOOL, SAVE_TO_FILES_SPACE_TOOL, READ_FILES_TOOL_NAMES, FILES_SPACE_ACTION_TOOL_NAMES, FILES_SPACE_TOOL_GROUPS, FILES_SPACE_STAGE_TOOLS, withWorktreeTools
- `hand-written-tool-groups.ts`: HAND_WRITTEN_TOOL_GROUPS, CORE_TOOLS_LEFT_OUT_BY_GROUP, handWrittenGroupOf, CARETAKER_LEFT_OUT_AT_DEFAULT, CARETAKER_ONLY_AT_DEFAULT, ActionTool, OfferedIn, offeredToPerson, narrowedStageTools
- `held-call.ts`: HeldCallRuling, heldCallRuling
- `installed-app-tool-names.ts`: LIST_INSTALLED_APPS_TOOL, INSTALLED_APP_TOOL_GROUPS, INSTALLED_APP_STAGE_TOOLS, RUN_COMMAND_ON_SERVER_TOOL
- `link-card.ts`: LinkedTask, linkCardNote
- `live-view.ts`: HiredPerson, LiveViewState, LiveAgent, LiveAgentEngine, LiveConsulting, LiveWaitingOnYou, LivePerson, LiveView, LiveViewRecords, liveViewOf
- `mcp-tool-call.ts`: mcpToolCallWords
- `mention.ts`: Mention, ServerMention, ShelfToolMention, MentionedRecord, briefWithMentionedRecords, withMentionedRecords, decisionRecordText
- `message-image-owner.ts`: MessageImageOwner, imageOwnerOf
- `message-not-found.ts`: MessageNotFound
- `message.ts`: Message, MessageDraft, USERS_OWN_MESSAGE_KINDS, ToolQuestionBlock, latestWriter, StageWorkClosing, StoppedByUser, stoppedByUserLine, HeldBy, UsageWindowUsedUpLine, usageWindowUsedUpWords, ModelGaveWayLine, modelGaveWayWords, StageContextLimitLine, StageSessionRestartedLine, EngineSwitchedLine, engineSwitchedWords, MessageDelivery, MessageImage, IdeaCard, OfficeStatusCard, ShelfToolVersionCard
- `office-instructions-version-not-found.ts`: OfficeInstructionsVersionNotFound
- `office-instructions.ts`: OfficeInstructionsVersion, NO_OFFICE_INSTRUCTIONS, versionAfter
- `office-tool-ruling.ts`: ToolRuling, PlacesAndElsewhereSetting, WritePlace, valueOnSubject, valueInPlaces, ownWorkValue, isOffered, toolRuling, officeToolCallWords, strictestValue, offeredTools
- `open-page.ts`: OpenPage, OpenPageRecord, OpenPageGiving, openPageToGive, sameOpenPage, briefWithOpenPageRecord, withOpenPageRecord
- `people-working.ts`: TaskPeopleWorking, worksIn, peopleWorkingOnTasks
- `proposal-changes.ts`: ProposalChange, applyProposal, declineProposal, declineProposalOnItsOwn
- `proposal-not-found.ts`: ProposalNotFound
- `proposal-out-of-date.ts`: ProposalOutOfDate
- `proposal-refused.ts`: ProposalRefused
- `proposal.fixtures.ts`: aProposedCard, aProposal
- `proposal.ts`: ProposedChanges, ProposedChangeKind, ProposedChange, RoleCardFields, IncomingCardFields, fieldsWithAuthority, ProposedHire, ProposedPresetHire, ProposedRoleChange, ProposedOfficeSetup, OfficeSettingValues, DutyHolders, OfficeSetting, ProposedSettingChange, ProposedPromptTemplateChange, ProposedInitiativeChange, InitiativeEdit, ProposedProjectCommands, ProposedTestTargetsChange, ProposedActionsChange, ProposedPipelineChange, PipelineEndPosition, ProposedStageTemplateChange, ProposedProjectPipelineChange, ProjectPipelineFields, ProposedFeatureSwitch, ProposedFeatureSwitches, ProposedProject, ProposedSkillInstall, ProposedSkillUpdate, AppliedSkillDiff, ProposedSkill, ProposedOfficeAction, PipelineStage, PipelineRoutes, ProposalDeclinedBecause, ProposalStatus, Proposal, EditedHire, proposedRoleChange, proposedChangeProblems, changeToApply, isEditableInLibraryEditor, proposalTargets, refuseUnlessOpen
- `read-the-page-tool-names.ts`: READ_THE_PAGE_TOOL_NAMES, OPERATE_THE_PAGE_TOOL_NAMES
- `session-instruction-templates.ts`: PERSON_INSTRUCTIONS, CHAT_INSTRUCTIONS, CARETAKER_INSTRUCTIONS, WORK_THREAD_INSTRUCTIONS, CONSULTATION_INSTRUCTIONS, HANDOVER_REQUEST, STAGE_SOFT_LIMIT, STAGE_HARD_LIMIT, SESSION_INSTRUCTION_TEMPLATES, chatInstructions, caretakerChatInstructions, workThreadInstructions, ConsultantSetup, consultationInstructions, handoverRequest, stageLimitMessage
- `session-instructions.ts`: SessionPerson, HeldDuties, SESSION_SHAPING_DUTIES, CONSULT_TOOL, CALLING_RULE, OPEN_DECISION_TOOL, CHAT_DECISION_RULE, DEFAULT_PERSON_CALLING_RULE, ALLOW_CHANGES_ADVICE, PROPOSE_OFFICE_SETUP_TOOL, OFFICE_SETUP_RULE, OFFICE_PROPOSALS_RULE, ENGINE_TRANSCRIPTS_RULE, OFFICE_INSTRUCTIONS_LEAD_IN, WRITING_FOR_THE_USER_RULE, READ_ROLE_TOOL, LIST_PIPELINES_TOOL, LIST_STAGE_TEMPLATES_TOOL, READ_GIT_STATE_TOOL, READING_OFFICE_TOOLS, READ_STAGE_HISTORY_TOOL, READ_THREADS_TOOL, PERSON_READING_OFFICE_TOOLS, ANSWER_DECISION_TOOL, READ_OFFICE_INSTRUCTIONS_TOOL, READ_DRAWN_PARTS_INSTRUCTIONS_TOOL, DRAWN_PARTS_RULE, LIST_PROMPT_TEMPLATES_TOOL, READ_PROMPT_TEMPLATE_TOOL, POST_LINK_CARD_TOOL, SHOW_OFFICE_STATUS_TOOL, PROPOSE_PROJECT_TOOL, LIST_SOURCE_SKILLS_TOOL, READ_SKILL_UPDATE_TOOL, RUN_ENVIRONMENT_CHECK_TOOL, RUN_WORKSTATION_COMMAND_TOOL, READ_REPOSITORY_TOOL, READ_REPOSITORY_RULE, CREATE_INITIATIVE_TOOL, QUERY_DATABASE_TOOL, CORE_READING_OFFICE_TOOLS, PERSON_OFFICE_TOOLS, CHAT_OFFICE_TOOLS, STAGE_AUTHORITY_OFFICE_TOOLS, ToolHolder, personOfficeTools, threadOfficeTools, chatOfficeTools, caretakerChatOfficeTools, ThreadRecordKind, PersonTools, personToolsRule, stageCapabilityOfficeTools, ANSWER_CONSULTATION_TOOL, ConsultationPlace, consultationOfficeTools, REMEMBER_TOOL, CHANGE_PROJECT_SETTINGS_TOOL, sessionOfficeTools, briefedMessage, briefBeforeSkillCommand, messageFromUser, LeftOutServer, withLeftOutServers, openingMessage, decisionAnswerMessage, dismissalNote, AnsweredOnTask, decisionAnswersOnTasksMessage
- `stage-answer.ts`: StageAnswer, stageAnswerOf
- `stage-context-limits.ts`: StageContextLimits, StageContextLimit, DEFAULT_STAGE_CONTEXT_LIMITS, stageLimitsWithin, limitReached
- `sub-agent-or-process-not-found.ts`: SubAgentOrProcessNotFound
- `sub-agents-and-processes.ts`: Ending, ItemState, SubAgent, Process, SubAgentOrProcess, SubAgentMessageDraft, SubAgentMessage, OutputChunk, SessionWhere, OUTPUT_KEPT_BYTES, MESSAGES_KEPT, ENDED_ITEMS_KEPT, RESTART_ENDING, SESSION_END_ENDING, stateOf, endItem, progressSubAgent, changeSubAgent, OutputTrim, outputTrim, byteLength, WholeLines
- `switch-failed.ts`: SwitchFailed
- `thread-changes.ts`: ThreadChange, DeliveryMarking, ChatPerson, startChatThread, TaskThreadStart, startTaskThread, startStageThread, ExperimentThreadStart, startExperimentThread, refuseUserInExperimentThread, ConsultationThreadStart, startConsultationThread, InitiativeThreadStart, startInitiativeThread, renameThread, logMessages, freshSession, Answering, Opening, beginAnswer, BargingIn, bargeIn, finishedFirst, markDelivery, DecisionOpening, InitiativeThreadKind, openDecision, NOBODY_ANSWERS_IN_AN_EXPERIMENT, SHAPING_DECISION_ON_A_TASK, openDecisionOf, ProposalDrafting, draftProposal, DecisionAnswering, answerDecision, keepAnswerForTurnEnd, dismissDecision, deliverWaitingAnswers, DecisionRecording, recordDecisionAnswer, closeDecision, beginOpening, beginAskingAgain, beginStageWork, StageOpening, restartStageSession, StageWorkEnding, endStageWork, TurnCount, endTurn, countRunningTurn, readRunningContext, SessionMoveToEngine, moveSessionToEngine, startSessionFreshOnEngine, putBackReplacedSession, moveSessionBack, stopAnswer, UnopenedSession, failAnswer, failDecisionAnswer, reopenDecision, putDecisionToUser, PassingOn, passDecisionOn, chooseOverride
- `thread-history-words.ts`: THREAD_HISTORY_READ_LIMIT, MESSAGE_WORDS_LIMIT, HistoryRecords, MessageInHistory, ThreadMessagesRead, messageInHistory, ThreadHistoryAnswer, threadHistoryWords
- `thread-not-found.ts`: ThreadNotFound
- `thread-refused.ts`: ThreadRefused
- `thread-title.ts`: TITLE_LENGTH, titleFrom, titleProblems
- `thread.fixtures.ts`: aThread, storedBeforeOfficeInstructions, aUserMessage
- `thread.ts`: Home, SessionCascadeLocation, cascadeLocationOf, ThreadState, TokenTotals, NO_TOKENS, addTokens, isPersonsThread, isPersonsChat, isExperimentThread, tokensSoFar, ThreadSession, SessionStandIn, ContextOverride, Consultation, StartedByTool, ToolQuestionOutcome, Thread
- `tool-activity.ts`: toolActivitySummary
- `tool-question.ts`: ToolQuestion, QUESTION_STOPPED_BY_THE_FIRE_ALARM, startToolQuestionThread, toolQuestionOpening, toolQuestionAgain, startedByToolWords, hasOpenToolQuestion, QuestionEnding, questionEnding, endToolQuestion
- `tool-thread-limits.ts`: isAllowedInToolThread, isAlwaysAskedInToolThread, offLimitsInCall, startsTasks, offLimitsToToolsWords
- `undelivered-messages.ts`: undeliveredSince, waitingMessageIds, workWithUndelivered
- `user.fixtures.ts`: ANN_LEE, BEN_ITO, ANSWERED_BY_ANN_LEE
- `user.ts`: UserRef, userWords, userWordsOpening, sameUser
- Tests: activity-sessions.test.ts, auto-mode-switch.test.ts, brief.full.test.ts, brief.test.ts, canonical-call.full.test.ts, chat-activity.full.test.ts, consult-auto-mode-gates.test.ts, consult.full.test.ts, context-policy.full.test.ts, context-policy.test.ts, conversation-tabs.full.test.ts, conversations-prompts.golden.test.ts, database-reading-rules.test.ts, decision.full.test.ts, decision.test.ts, files-space-mention.test.ts, files-space-tools.test.ts, held-call.test.ts, installed-app-tools.test.ts, live-view.full.test.ts, mention.full.test.ts, offered-office-tools.full.test.ts, office-tool-ruling.full.test.ts, open-page.full.test.ts, people-working.full.test.ts, proposal.full.test.ts, proposal.test.ts, session-instructions.full.test.ts, session-instructions.test.ts, stage-answer.test.ts, sub-agents-and-processes.test.ts, thread-changes.full.test.ts, thread-changes.test.ts, thread-history-words.test.ts, tool-activity.full.test.ts, tool-question.test.ts

## ports/

- `brief-android-emulators.ts`: BriefAndroidEmulatorSource
- `brief-files-spaces.ts`: BriefFilesSpace, BriefWorkPlace, BriefFilesSpaces, BriefFilesSpaceSource
- `brief-installed-apps.ts`: BriefInstalledAppSource
- `brief-routine.ts`: BriefRoutineSource
- `brief-work.ts`: BriefWork
- `changes-allowed-repository.ts`: ChangesAllowedOutcome, ChangesSwitchedOff, ChangesAllowedRepository
- `chat-activity-repository.ts`: SeenMark, ChatActivityRepository
- `conversations-settings.fixtures.ts`: ConversationsSettingsForTests
- `conversations-settings.ts`: ConversationsSettings
- `database-answer-mask.ts`: DatabaseAnswerMask
- `database-reading.ts`: ReadableColumn, ReadableTable, DatabaseRows, DatabaseQueryRefused, DatabaseQueryFailed, DatabaseQueryOutcome, ROWS_READ, DatabaseReading
- `drawn-parts-text.ts`: DrawnPartsText
- `files-space-mentions.ts`: MentionReader, FilesSpaceMentionSource, ThreadFilesSpaceMentions
- `files-space-output-masks.ts`: FilesSpaceOutputMasks
- `fire-alarm-lift-repository.ts`: FireAlarmLiftRepository
- `message-image-rules.ts`: MessageImageRules
- `office-instructions-repository.fixtures.ts`: OfficeInstructionsRepositoryForTests
- `office-instructions-repository.ts`: OfficeInstructionsRepository
- `project-bases.fixtures.ts`: ProjectBasesStandIn, projectBasesOver, noProjectBases
- `project-bases.ts`: InitiativeBranchReads, ProjectBases
- `project-output-masks.fixtures.ts`: ProjectOutputMasksForTests
- `project-output-masks.ts`: TextMask, NO_MASK, combinedMask, ProjectOutputMasks
- `project-record-source.ts`: ProjectRecordSource
- `server-mentions.ts`: ServerMentionSource
- `shelf-tool-mentions.ts`: ShelfToolMentionSource
- `sub-agent-and-process-repository.ts`: ItemKey, SubAgentAndProcessRepository
- `thread-repository.ts`: ThreadUpdate, LoggedMessagesRange, PersonsThreads, NewestFirstAfter, PersonsThreadsRead, TaskThreadTitle, LoggedMessage, ProposalInHome, NewestInitiativeThread, ThreadRepository
