# People: module map

## Owns

- Roles hired from presets or from scratch (`roleKeyFor`, never a preset's key), Role cards and their versions (`roles`, `role_card_versions`, `proposed_by`, `saved_by`), let go and hire back, Avatars, Memory notes.
- The Authority (`domain/authority.ts`: a setting per Office tool area, group or tool; capped rows (trust anchor, users alone, destructive: Ask me or Never only), rows with `onlyValues` (no Proposal) and followed rows; `heldToCap`, `valuesTakenBy`; the four Hard switches as named groups, `hardSwitchesOf`), capabilities, Task limits, each person's engine settings per engine type.
- Write files' setting, always a pair in the work's places · elsewhere (`PLACES_AND_ELSEWHERE_GROUPS`, `placesAndElsewhere`); its Never is Never on both halves.
- The duties (`domain/duties.ts`, `DUTIES`; `duty_assignments`; `Duties`: `holderOf`, `heldBy`, `holders`, `changeAll`, `DutyChangeChecks`), the Caretaker (`CARETAKER`, seeded by migration 0087), the office set-up (`OfficeSetup`).
- The engine and model cascades (`EngineCascade`, `EngineCascadeModule`, `standInsApplying`) and the capability check (`PipelineRoleCapabilityChecks`, `PipelineRoleSources`, `newlyNamedRolesProblems`).
- Move-overs at start (`AuthorityMoveOver`, `giveDutiesJobs`, `ProjectSettingProposalsMoveOver`), Office actions (`PeopleOfficeActions`: `hire_role`, `change_role_card`, `let_go_role`, `hire_back_role`, `delete_memory_note`, `set_avatar_from_attachment`, `remove_avatar`).

## Talks to

- Engine (`EngineModels`, `EngineModelLists.refreshStale`, `EngineReferenceLock`, `EngineSettingsChecks`), Skills (a Role's skills), MCP servers (`RoleMcpServers`).
- Work and Pipelines read cards through `KnownPeople`→`RoleCards`; Conversations reads the index and applies Role Proposals through `RoleService`.
- Ports: `KnownProjectLevels`→`ProjectService`, `ProjectLevelsSaves`→Projects' `EngineLevelsChecks`, `KnownWorkLevels`→`WorkEngineLevelsModule`; registries others fill: `AvatarSources`, `SessionPeople`, `MemoryTaskTitles` (Work, Conversations call People). People never imports Projects. Bindings in [app.module.ts](../../app.module.ts).
- Other domains take its pure values from `index.domain.ts` (`DUTIES`, `ASK_ME`, `CARETAKER`, `heldToCap`, `isAuthorityGroup`, `authorityWithHardSwitches`), never `index.ts`.

## Traps

- Rollback shims: the stored card keeps `roleOverride`, `effort` and `hardSwitches` written in step with `authority`, marked `ROLLBACK SHIM (Authority)` / `ROLLBACK SHIM (engine settings)` (grep it, here and in Conversations); each comes out in the first release after the one that ships its change, never the same one. A missing `changeProjectSettings` switch reads Ask me.
- `PostgresRoleRepository` reads Authority as stored `authority` with stored Hard switches over it; strips retired rows (`RETIRED_AUTHORITY_GROUPS`, `withoutRetiredRows`); reads Write files stored as one value as the preset's work's places value and that value elsewhere (`placesAndElsewhereMovedOver`), in cards and history alike, never writing a version.
- `keptSetting` collapses an own and others' pair of equal sides, never a places · elsewhere pair; where People needs one value of that pair it takes the stricter (`oneValueOf`, `stricterValue`).
- The Caretaker's card (capabilities, profile, Task limit) is fixed and refused by `builtInCardProblems`; after move-overs it is at version 3, so tests don't count its versions.
- Test cards: `aRoleCard` (domain), `aCardToSend` (HTTP), `aCardSavedBeforeAuthority` (stored by the release before). Only `adapters/http/roles.controller.test.ts` hires from presets (fixed keys, [testing](../../../docs/testing.md)).
- Every test file shares `duty_assignments`: tests use `DutyRepositoryForTests`/`dutiesOver`; office set-up tests bind `OfficeSetupRepositoryForTests`. Stand-ins for People's cascade use `EngineCascadeStandIn`; for `SessionRole`, `MCP_TOOL_DEFAULT_STAND_IN`.
- `EngineCascade.of` throws `NoEngineListed` while no engine is listed; `applying` gives none.
- A let-go person keeps the key (`letGoAt`): `RoleCards.find` treats them as not filling it; a duty naming them falls back.
- `DutyHolderChanged` is published only on the user's setting; hire, let go and hire back change holders without it, so subscribers hear those too.
- Which Stand-in list a place weighs comes only from `standInsApplying`; an override weighs none. Duties named by Stages are weighed by their holder's Role (`withDutiesResolved`).
- `changeCard` and `hireFromScratch` hold `EngineReferenceLock`, publishing after release.
- An Avatar's file is written before the row names it and removed after; it saves no card version.
- The MCP tool default follows the duty: with Devops not hired an unset tool reads Ask me.
- Auto mode's answerers, topics, critical categories and what always reaches the user are defined once in `domain/auto-mode-answerers.ts` (`autoModeAnswerer`, `Duties.answererInAutoMode`); prompts, tool inputs, cards and a spec test read them, so add a topic or category there only.
- `PostgresRoleRepository`/`PostgresDutyRepository` reads go through platform `readOnce`; writes through `forgettingReads`.

## Spec

- [2.2 People](../../../../../docs/spec/2.2-people.md), [6 Permissions](../../../../../docs/spec/6-permissions-and-safety.md) (Authority), [5.4.5 Engines and cascade](../../../../../docs/spec/5.4.5-engines-and-cascade.md), [screens/people.md](../../../../../docs/spec/screens/people.md)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

RoleCards, sessionRole, Consultant, HiredPerson, SessionRole, RoleService, PersonRecords, Duties, DutyChange, DutyWithHolder, DutyRefused, OfficeSetup, hiredKeyOf, SetUpDuty, SetUpHire, dutiesSuitedTo, DutyChangeChecks, DutyChangeCheck, DutyHolderSave, DUTIES, dutyFor, DutyHolding, DutyKey, ALWAYS_THE_USERS, AUTO_MODE_FALLBACK_DUTY, CRITICAL_CATEGORIES, DECISION_TOPICS, OTHER_TOPIC, PASSED_OVER_AS_ASKER, PASSED_OVER_AS_WORKER, PASSED_OVER_AS_NOT_A_CONSULTANT, alwaysTheUsersList, autoModeAnswerer, criticalCategoriesList, criticalCategoryFor, decisionTopicFor, decisionTopicsList, isCriticalCategory, isDecisionTopic, AutoModeAnswer, AutoModeAnswerers, CriticalCategoryKey, DecisionTopicKey, ExcludedAnswerer, PassedOverAnswerer, DutyHolderChanged, EngineCascade, EngineAtPlace, EngineCascadeLocation, EngineCascadeWork, KnownWorkLevels, TaskOnWorkLevels, WorkLevelsOf, PipelineRoleCapabilityChecks, NewlyNamedRoles, PipelineRoleSources, PipelineRoleSource, TaskRoleSource, PipelineRolesNamed, EngineCascadeLevel, EngineInCascade, WorkCascadeLevel, ProjectCascadeLevels, ProjectStandIns, StandInsApplying, WorkCascadeLevels, MemoryService, AvatarSources, SessionPeople, AvatarSource, SessionPeopleSource, MemoryTaskTitles, MemoryTaskTitleSource, RoleCardChanged, RoleHired, RoleHiredBack, RoleLetGo, ASK_ME, hardSwitchInEffect, HARD_SWITCH_LABELS, HardSwitches, HardSwitchKey, HardSwitchValue, authorityInEffect, authorityRow, authorityWithHardSwitches, hardSwitchesOf, heldToCap, sidesOf, Authority, isAuthorityGroup, AuthorityGroup, AuthorityInEffect, AuthoritySetting, AuthorityValue, CARETAKER, mcpToolSettingsFor, narrowedMcpToolSetting, McpToolSettings, narrowedPermissionProfile, permissionNarrowingProblems, PermissionNarrowing, cardWithAuthority, EngineTypeSetting, IncomingRoleCard, PersonEngineSettings, RoleCard, RoleNotFound, RoleRefused, PeopleModule, EngineCascadeModule

## Domain events

- `domain/duty-events.ts`: DutyHolderChanged
- `domain/role-events.ts`: RoleHired, RoleLetGo, RoleHiredBack, RoleMemoryChanged, RoleCardChanged, RoleAvatarChanged

## HTTP routes (under `/api`)

- `POST /roles/:key/avatar`: AvatarsController.change
- `GET /roles/:key/avatar/:imageId/content`: AvatarsController.content
- `GET /settings/duties`: DutiesController.list
- `GET /roles/:key/engine-cascade`: EngineCascadeController.ofRole
- `GET /roles/:key/memory`: MemoryController.read
- `POST /roles/:key/memory`: MemoryController.write
- `DELETE /roles/:key/memory`: MemoryController.clear
- `GET /presets`: RolesController.presets
- `GET /role-card-options`: RolesController.cardOptions
- `GET /roles`: RolesController.list
- `GET /roles/:key`: RolesController.read
- `GET /roles/:key/changes`: RolesController.history

## Tables

- `adapters/postgres/duties.schema.ts`: duty_assignments
- `adapters/postgres/memory.schema.ts`: memory_notes
- `adapters/postgres/roles.schema.ts`: roles, role_card_versions

## Files

### ./

- `engine-cascade.module.ts`: EngineCascadeModuleOptions, EngineCascadeModule
- `index.domain.ts`: authorityWithHardSwitches, heldToCap, isAuthorityGroup, Authority, AuthorityGroup, AuthorityInEffect, AuthoritySetting, AuthorityValue, DUTIES, dutyFor, DutyKey, ALWAYS_THE_USERS, AUTO_MODE_FALLBACK_DUTY, CRITICAL_CATEGORIES, DECISION_TOPICS, OTHER_TOPIC, PASSED_OVER_AS_ASKER, PASSED_OVER_AS_WORKER, PASSED_OVER_AS_NOT_A_CONSULTANT, alwaysTheUsersList, autoModeAnswerer, criticalCategoriesList, criticalCategoryFor, decisionTopicFor, decisionTopicsList, isCriticalCategory, isDecisionTopic, AutoModeAnswer, AutoModeAnswerers, CriticalCategoryKey, DecisionTopicKey, ExcludedAnswerer, PassedOverAnswerer, ASK_ME, HardSwitches, HardSwitchValue, CARETAKER, SetUpDuty, SetUpHire, RoleCard
- `index.fixtures.ts`: MCP_TOOL_DEFAULT_STAND_IN, StandInWork, EngineCascadeStandIn, DutyRepository, WorkLevelsForTests, WorkLevelsForTestsModule, DutyRepositoryForTests, OfficeSetupRepository, RoleRepository, OfficeSetupRepositoryForTests, aCardSavedBeforeAuthority, aCardToSend, aRole
- `people.module.ts`: PeopleModule

### adapters/http/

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

### adapters/office-actions/

- `duty-office-actions.ts`: DutyOfficeActions
- `people-office-actions.ts`: PeopleCaller, PeopleOfficeActions
- Tests: duty-office-actions.test.ts, people-office-actions.test.ts

### adapters/office-tools/

- `people-office-tools.fixtures.ts`: toolsOver
- `people-office-tools.ts`: LIST_PEOPLE, READ_ROLE, PeopleOfficeTools
- Tests: people-office-tools.full.test.ts, people-office-tools.test.ts

### adapters/postgres/

- `duties.schema.ts`: dutyAssignments
- `memory.schema.ts`: memoryNotes
- `people-earlier-records.ts`: PeopleEarlierRecords
- `postgres-duty-repository.ts`: PostgresDutyRepository, assignDuties
- `postgres-memory-repository.ts`: PostgresMemoryRepository
- `postgres-office-setup-repository.ts`: PostgresOfficeSetupRepository
- `postgres-role-repository.ts`: Transaction, PostgresRoleRepository, addRole
- `roles.schema.ts`: roles, StoredRoleCard, roleCardVersions
- Tests: change-project-settings-migration.test.ts, people-earlier-records.test.ts, postgres-duty-repository.test.ts, postgres-memory-repository.full.test.ts, postgres-memory-repository.test.ts, postgres-office-setup-repository.test.ts, postgres-role-repository.full.test.ts, postgres-role-repository.test.ts, run-environment-capability-migration.test.ts

### adapters/websocket/

- `role-web-events.ts`: RoleWebEvents

### application/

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

### domain/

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

### ports/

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
