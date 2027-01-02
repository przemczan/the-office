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

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: EngineCascade, EngineCascadeModule, PeopleModule, PipelineRoleCapabilityChecks, RoleCards
- `apps/service/src/modules/conversations`: ASK_ME, Authority, AuthorityGroup, AuthorityInEffect, AuthoritySetting, AuthorityValue, CARETAKER, CRITICAL_CATEGORIES, CriticalCategoryKey, DECISION_TOPICS, DUTIES, DecisionTopicKey, Duties, DutyChange, DutyKey, DutyRefused, EngineCascade, EngineInCascade, HARD_SWITCH_LABELS, HardSwitchKey, HardSwitchValue, HardSwitches, IncomingRoleCard, McpToolSettings, MemoryService, OTHER_TOPIC, OfficeSetup, PassedOverAnswerer, PeopleModule, PersonRecords, RoleCard, RoleCardChanged, RoleCards, RoleHired, RoleHiredBack, RoleLetGo, RoleNotFound, RoleRefused, RoleService, SessionPeople, SessionRole, SetUpDuty, SetUpHire, authorityRow, authorityWithHardSwitches, cardWithAuthority, criticalCategoriesList, criticalCategoryFor, decisionTopicFor, decisionTopicsList, dutiesSuitedTo, dutyFor, hardSwitchInEffect, hardSwitchesOf, heldToCap, hiredKeyOf, isAuthorityGroup, mcpToolSettingsFor
- `apps/service/src/modules/experiments`: EngineCascade, RoleCards
- `apps/service/src/modules/installed-apps`: AuthorityInEffect, Duties, RoleCards, heldToCap
- `apps/service/src/modules/notifications`: CARETAKER, DutyHolderChanged, RoleHired, RoleHiredBack, RoleLetGo
- `apps/service/src/modules/page-bridge`: RoleCards
- `apps/service/src/modules/pipelines`: AutoModeAnswerers, DUTIES, DecisionTopicKey, DutyHolderChanged, DutyKey, EngineAtPlace, EngineInCascade, ExcludedAnswerer, PASSED_OVER_AS_WORKER, PassedOverAnswerer, PipelineRoleSources, PipelineRolesNamed, RoleLetGo, WorkCascadeLevels, alwaysTheUsersList, criticalCategoriesList, decisionTopicsList, narrowedPermissionProfile
- `apps/service/src/modules/routines`: DUTIES, Duties, EngineCascade, RoleCards
- `apps/service/src/modules/shelf-tools`: RoleCards, sidesOf
- `apps/service/src/modules/work`: AvatarSource, AvatarSources, DUTIES, KnownWorkLevels, MemoryTaskTitleSource, MemoryTaskTitles, RoleCardChanged, RoleRefused, TaskOnWorkLevels, WorkCascadeLevels, WorkLevelsOf, alwaysTheUsersList, criticalCategoriesList, decisionTopicsList, dutyFor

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

[FILES.md](FILES.md) lists every file with what it exports.
