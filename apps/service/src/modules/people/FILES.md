# Files of `apps/service/src/modules/people`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `engine-cascade.module.ts`: EngineCascadeModuleOptions, EngineCascadeModule
- `index.domain.ts`: authorityWithHardSwitches, heldToCap, isAuthorityGroup, Authority, AuthorityGroup, AuthorityInEffect, AuthoritySetting, AuthorityValue, DUTIES, dutyFor, DutyKey, ALWAYS_THE_USERS, AUTO_MODE_FALLBACK_DUTY, CRITICAL_CATEGORIES, DECISION_TOPICS, OTHER_TOPIC, PASSED_OVER_AS_ASKER, PASSED_OVER_AS_WORKER, PASSED_OVER_AS_NOT_A_CONSULTANT, alwaysTheUsersList, autoModeAnswerer, criticalCategoriesList, criticalCategoryFor, decisionTopicFor, decisionTopicsList, isCriticalCategory, isDecisionTopic, AutoModeAnswer, AutoModeAnswerers, CriticalCategoryKey, DecisionTopicKey, ExcludedAnswerer, PassedOverAnswerer, ASK_ME, HardSwitches, HardSwitchValue, CARETAKER, SetUpDuty, SetUpHire, RoleCard
- `index.fixtures.ts`: MCP_TOOL_DEFAULT_STAND_IN, StandInWork, EngineCascadeStandIn, DutyRepository, WorkLevelsForTests, WorkLevelsForTestsModule, DutyRepositoryForTests, OfficeSetupRepository, RoleRepository, OfficeSetupRepositoryForTests, aCardSavedBeforeAuthority, aCardToSend, aRole
- `people.module.ts`: PeopleModule

## adapters/http/

- `avatars.controller.fixtures.ts`: PNG, SVG_WITH_A_SCRIPT, expectRefused
- `avatars.controller.ts`: AvatarsController
- `duties.controller.ts`: DutiesController
- `duty-office-actions.controller.ts`: DutyOfficeActionsController
- `duty-responses.ts`: toDutyResponse
- `engine-cascade.controller.ts`: EngineCascadeController
- `memory.controller.ts`: MemoryController
- `people-office-actions.controller.ts`: PeopleOfficeActionsController
- `role-refusals.filter.ts`: RoleRefusalsFilter
- `role-responses.ts`: RoleResponseContext, roleResponseContext, toRoleResponse
- `roles.controller.ts`: RolesController
- Tests: avatars.controller.full.test.ts, avatars.controller.test.ts, duties.controller.test.ts, engine-cascade.controller.test.ts, roles.controller.test.ts

## adapters/office-actions/

- `duty-office-actions.ts`: DutyOfficeActions
- `people-office-actions.ts`: PeopleCaller, PeopleOfficeActions
- Tests: duty-office-actions.test.ts, people-office-actions.test.ts

## adapters/office-tools/

- `people-office-tools.fixtures.ts`: toolsOver
- `people-office-tools.ts`: LIST_PEOPLE, READ_ROLE, PeopleOfficeTools
- Tests: people-office-tools.full.test.ts, people-office-tools.test.ts

## adapters/postgres/

- `duties.schema.ts`: dutyAssignments
- `memory.schema.ts`: memoryNotes
- `people-earlier-records.ts`: PeopleEarlierRecords
- `postgres-duty-repository.ts`: PostgresDutyRepository, assignDuties
- `postgres-memory-repository.ts`: PostgresMemoryRepository
- `postgres-office-setup-repository.ts`: PostgresOfficeSetupRepository
- `postgres-role-repository.ts`: Transaction, PostgresRoleRepository, addRole
- `roles.schema.ts`: roles, StoredRoleCard, roleCardVersions
- Tests: change-project-settings-migration.test.ts, people-earlier-records.test.ts, postgres-duty-repository.test.ts, postgres-memory-repository.full.test.ts, postgres-memory-repository.test.ts, postgres-office-setup-repository.test.ts, postgres-role-repository.full.test.ts, postgres-role-repository.test.ts, run-environment-capability-migration.test.ts

## adapters/websocket/

- `role-web-events.ts`: RoleWebEvents

## application/

- `authority-move-over.ts`: AuthorityMoveOver
- `avatar-sources.ts`: AvatarSources
- `duties.fixtures.ts`: dutiesOver
- `duties.ts`: DutyHolder, DutyWithHolder, DutyChange, WeighedDutyChanges, Duties
- `duty-change-checks.ts`: DutyHolderSave, DutyChangeCheck, DutyChangeChecks
- `engine-cascade.ts`: EngineCascadeLocation, EngineCascadeWork, EngineAtPlace, EngineCascade
- `engine-settings-move-over.ts`: EngineSettingsMoveOver
- `memory-service.ts`: Memory, MemoryService
- `memory-task-titles.ts`: MemoryTaskTitleSource, MemoryTaskTitles
- `office-setup.ts`: OfficeSetup
- `person-avatars.ts`: OpenedAvatar, PersonAvatars
- `person-engine-moves.ts`: PersonEngineMoves
- `person-records.ts`: PersonRecords
- `pipeline-role-capability-checks.ts`: NewlyNamedRoles, TaskStagesSave, WorkLevelsChange, WorkLevelsMove, PipelineRoleCapabilityChecks
- `pipeline-role-sources.ts`: PipelineRoleSource, TaskRoleSource, PipelineRoleSources
- `project-setting-proposals-move-over.ts`: ProjectSettingProposalsMoveOver
- `role-card-checks.ts`: PersonEngineSave, RoleCardCheck, RoleCardChecks
- `role-cards.ts`: SessionRole, sessionRole, Consultant, HiredPerson, RoleCards
- `role-history.ts`: RoleHistoryEntry, roleHistory
- `role-service.ts`: RoleWithAssignments, RoleCardOptions, RoleService
- `session-people.ts`: SessionPeople
- Tests: authority-move-over.full.test.ts, duties.full.test.ts, engine-cascade.full.test.ts, engine-removal-keeps-engine-settings.full.test.ts, engine-settings-move-over.full.test.ts, memory-service.full.test.ts, office-setup.full.test.ts, person-avatars.full.test.ts, person-engine-moves.full.test.ts, person-records.full.test.ts, pipeline-role-capability-checks.full.test.ts, project-setting-proposals-move-over.full.test.ts, role-cards.full.test.ts

## domain/

- `authority-move-over.ts`: authorityMovedOver, placesAndElsewhereMovedOver, instructionsMovedOver
- `authority.ts`: AUTHORITY_GROUPS, AuthorityGroup, RETIRED_AUTHORITY_GROUPS, withoutRetiredRows, isAuthorityGroup, AuthorityValue, AuthorityValueKind, OwnAndOthers, PlacesAndElsewhere, AuthoritySetting, PLACES_AND_ELSEWHERE_GROUPS, isPlacesAndElsewhereGroup, placesAndElsewhere, Authority, AuthorityInEffect, PROPOSAL, AuthorityCap, AuthorityRow, AuthorityArea, AUTHORITY_AREAS, authorityRow, heldToCap, valuesTakenBy, FROM_SCRATCH_AUTHORITY, CARETAKER_AUTHORITY, presetAuthority, authorityInEffect, valuesOf, sidesOf, withSides, sameAuthorityValue, stricterValue, oneValueOf, sameAuthoritySetting, keptSetting, keptAuthority, withoutPresetDefaults, authorityProblems, usersAloneRowProblems, rowsAskingYouUntilHired, hardSwitchesOf, authorityWithHardSwitches
- `auto-mode-answerers.ts`: AUTO_MODE_FALLBACK_DUTY, DECISION_TOPICS, DecisionTopicKey, OTHER_TOPIC, CRITICAL_CATEGORIES, CriticalCategoryKey, ALWAYS_THE_USERS, isDecisionTopic, decisionTopicFor, isCriticalCategory, criticalCategoryFor, criticalCategoriesList, decisionTopicsList, alwaysTheUsersList, PassedOverAnswerer, PASSED_OVER_AS_ASKER, PASSED_OVER_AS_WORKER, PASSED_OVER_AS_NOT_A_CONSULTANT, ExcludedAnswerer, AutoModeAnswer, AutoModeAnswerers, autoModeAnswerer
- `avatar.ts`: AvatarMediaType, Avatar, AvatarNotFound
- `caretaker.ts`: CARETAKER_FIXED_PARTS, isBuiltIn, builtInCardProblems
- `duties.ts`: DutyFallback, Duty, DUTIES, DutyKey, DutyAssignments, DutyHolding, isDutyKey, dutyFor, hiredKeysOf, dutyHolding, dutyHoldings, dutiesHeldBy, mcpToolDefault, dutyChangeProblems
- `duty-events.ts`: DutyHolderChanged
- `duty-jobs.ts`: moreFree, jobSettingsOf, liftedFromNever, jobSettingsMissingOn, jobSettingsOfDutiesMissingOn
- `duty-refused.ts`: DutyRefused, DutyNotFound
- `engine-cascade.ts`: ENGINE_CASCADE_LEVELS, EngineCascadeLevel, WORK_CASCADE_LEVELS, WorkCascadeLevel, EngineInPlace, StandInsApplying, ProjectStandIns, NO_STAND_INS, standInsApplying, EngineInCascade, ProjectDefaultEngine, ModelAndEffort, ProjectCascadeLevels, movedProjectLevels, WorkCascadeLevels, NO_WORK_LEVELS, isOverridden, EngineCascadeLevels, engineInCascade, LandedEngine, WorkInCascadeLevels, workInCascade, ProjectWithCascadeLevels, NamedEngineInCascade, RoleEngineCascade, roleEngineCascade
- `engine-type-offers.ts`: ENGINE_TYPES, EngineTypeOption, engineTypeOptions, engineTypesOffered
- `hard-switches.ts`: HARD_SWITCH_KEYS, HardSwitchKey, HARD_SWITCH_LABELS, HardSwitchEnforcement, HARD_SWITCH_ENFORCEMENT, HardSwitchValue, HardSwitches, ALLOWED, ASK_ME, NEVER, consult, hardSwitchesProblems, hardSwitchInEffect, switchesAskingYouUntilHired, sameHardSwitchValue
- `known-roles.ts`: PLANNER, DEVELOPER, REVIEWER, CTO, DEVOPS, OFFICE_MANAGER, CARETAKER
- `mcp-tool-settings.ts`: McpToolSettings, mcpToolKey, mcpToolSetting, mcpToolSettingsFor, mcpToolSettingsProblems, noWiderThan, narrowedMcpToolSetting
- `memory-note-not-found.ts`: MemoryNoteNotFound
- `memory-note.ts`: MEMORY_NOTE_LENGTH, MemoryNoteSource, MemoryNote, MemoryNoteDraft, writeMemoryNote
- `office-setup.ts`: SetUpHire, SetUpDuty, hiredKeyOf, hireWords, setUpProblems
- `permission-profile.ts`: RUN_PERMISSIONS, RunPermission, PermissionProfile, PermissionNarrowing, narrowedPermissionProfile, PermissionNarrowingContext, permissionNarrowingProblems
- `pipeline-role-capabilities.ts`: PIPELINE_ROLE_CAPABILITIES, PipelineRoleCapability, RoleOnIncapableEngine, standInsInReach, rolesOnIncapableEngines, newlyOnIncapableEngines, IncapableEngineNames, incapableEngineProblems
- `pipeline-roles-named.ts`: NamedWhere, PipelineRolesNamed, RolesAndDuties, NO_PIPELINE_ROLES, withDutiesResolved, dutyNamedAnywhere, rolesNamedIn, rolesNamedAnywhere, namedWhere, onlyRole, mergedRolesNamed
- `presets.ts`: Preset, PRESETS, presetFor, consultableRoleKeys, dutiesSuitedTo, presetTitle
- `role-card-changes.ts`: RoleCardField, RoleCardValue, RoleCardFieldChange, roleCardChanges, authorityChanges
- `role-card-version-not-found.ts`: RoleCardVersionNotFound
- `role-card.ts`: EFFORTS, Effort, SESSION_DEFAULTS, SessionDefault, Capabilities, RoleCard, IncomingRoleCard, cardWithAuthority, NAME_LENGTH, TITLE_LENGTH, RESPONSIBILITIES_LENGTH, INSTRUCTIONS_LENGTH, trimmedRoleCard, EngineTypeSetting, PersonEngineSettings, EngineTypeOffer, EngineTypesOffered, RoleCardContext, roleCardProblems, engineSettingsProblems, personNameProblems
- `role-changes.ts`: RoleChange, hire, hireFromScratch, letGo, hireBack, changeRoleCard, personEngineMoved, EarlierEngineFields, EngineSettingsMove, moveEngineSettingsOver, engineSettingsMovedOver, authorityMovedOverOf, authorityFromDutiesHeldOf, projectSettingProposalsMovedOverOf, changeAvatar
- `role-events.ts`: RoleHired, RoleLetGo, RoleHiredBack, RoleMemoryChanged, RoleCardChanged, RoleAvatarChanged
- `role-key.ts`: roleKeyFor
- `role-not-found.ts`: RoleNotFound
- `role-refused.ts`: RoleRefused
- `role.fixtures.ts`: OFFERED_MODELS, ENGINE_TYPES_OFFERED, CARD_CONTEXT, aRoleCard, aCardToSend, aCardSavedBeforeAuthority, aRole
- `role.ts`: Role, RoleCardVersion
- `task-limit.ts`: TaskLimit, LOWEST_TASK_LIMIT, HIGHEST_TASK_LIMIT, taskLimitProblem
- `user.fixtures.ts`: ANN_LEE, BEN_ITO
- `user.ts`: UserRef
- Tests: authority-move-over.full.test.ts, authority.full.test.ts, authority.test.ts, auto-mode-answerers.test.ts, caretaker.full.test.ts, duties.full.test.ts, duty-jobs.full.test.ts, engine-cascade.full.test.ts, engine-type-offers.test.ts, hard-switches.full.test.ts, mcp-tool-settings.full.test.ts, memory-note.full.test.ts, office-setup.full.test.ts, permission-profile.test.ts, pipeline-role-capabilities.full.test.ts, presets.full.test.ts, role-card-changes.full.test.ts, role-card.full.test.ts, role-changes.full.test.ts, role-key.full.test.ts, task-limit.full.test.ts

## ports/

- `avatar-files.ts`: AvatarFiles
- `avatar-source.ts`: AvatarSource
- `duty-repository.fixtures.ts`: DutyRepositoryForTests
- `duty-repository.ts`: DutyAssignment, DutyRepository
- `known-project-levels.ts`: KnownProjectLevels
- `known-work-levels.fixtures.ts`: WorkLevelsForTests, WorkLevelsForTestsModule
- `known-work-levels.ts`: WorkLevelsOf, TaskOnWorkLevels, KnownWorkLevels
- `memory-repository.ts`: MemoryRepository
- `office-setup-repository.fixtures.ts`: OfficeSetupRepositoryForTests
- `office-setup-repository.ts`: OfficeSetupRepository
- `project-levels-saves.ts`: ProjectLevelsSave, ProjectLevelsSaves
- `role-repository.ts`: RoleUpdate, RoleRepository
- `session-people-source.ts`: SessionPeopleSource
