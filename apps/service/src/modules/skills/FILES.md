# Files of `apps/service/src/modules/skills`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.fixtures.ts`: ownSources
- `skills.module.ts`: SkillsModule

## adapters/filesystem/

- `filesystem-library-folder.ts`: FilesystemLibraryFolder
- `filesystem-session-folders.ts`: FilesystemSessionFolders
- `skill-file-folders.ts`: UNFINISHED, writeWhole, writeSkillFiles, readSkillFiles, namesIn, exists
- Tests: filesystem-library-folder.full.test.ts, filesystem-library-folder.test.ts, filesystem-session-folders.full.test.ts, filesystem-session-folders.test.ts

## adapters/git/

- `git-project-skill-files.ts`: GitProjectSkillFiles
- `git-source-fetcher.fixtures.ts`: OwnSourcesFetcher, ownSources
- `git-source-fetcher.ts`: GitSourceFetcher
- `project-checkout.fixtures.ts`: ProjectCheckout, createProjectCheckout, projectSkillMd
- `source-repository.fixtures.ts`: SourceRepository, createSourceRepository, sourceSkillMd
- Tests: git-project-skill-files.full.test.ts, git-source-fetcher.full.test.ts

## adapters/http/

- `skill-office-actions.controller.ts`: SkillOfficeActionsController
- `skill-refusals.filter.ts`: SkillRefusalsFilter
- `skill-responses.ts`: skillResponseOf, toSkillResponse
- `skills.controller.fixtures.ts`: aName, reasonsOf, skillMd
- `skills.controller.ts`: SkillsController
- Tests: skills.controller.full.test.ts, skills.controller.test.ts

## adapters/office-actions/

- `skill-office-actions.ts`: SkillOfficeActions
- Tests: skill-office-actions.test.ts

## adapters/postgres/

- `everyone-here.fixtures.ts`: EveryoneHereSkillRepository, everyoneHere
- `postgres-role-skill-repository.ts`: PostgresRoleSkillRepository
- `postgres-session-skill-repository.fixtures.ts`: aRecord
- `postgres-session-skill-repository.ts`: PostgresSessionSkillRepository
- `postgres-skill-repository.ts`: PostgresSkillRepository
- `postgres-skill-use-repository.fixtures.ts`: aUse, aProjectOfItsOwn
- `postgres-skill-use-repository.ts`: PostgresSkillUseRepository
- `skills-earlier-records.ts`: SkillsEarlierRecords
- `skills.schema.ts`: skills, skillVersions, sessionSkills, skillUses, roleSkills, roleSkillChanges
- Tests: postgres-role-skill-repository.full.test.ts, postgres-role-skill-repository.test.ts, postgres-session-skill-repository.full.test.ts, postgres-session-skill-repository.test.ts, postgres-skill-repository.full.test.ts, postgres-skill-repository.test.ts, postgres-skill-use-repository.full.test.ts, postgres-skill-use-repository.test.ts, skills-earlier-records.test.ts

## adapters/websocket/

- `skill-web-events.ts`: SkillWebEvents

## adapters/zip/

- `yauzl-zip-reader.ts`: YauzlZipReader
- `zip.fixtures.ts`: ZipFixtureEntry, aZip, madeOnWindows
- Tests: yauzl-zip-reader.full.test.ts

## application/

- `project-skills.ts`: CountedProjectSkill, ProjectSkills
- `role-skills.ts`: RoleSkillsChange, RoleSkills
- `session-people.ts`: SessionPeople
- `session-skills.ts`: PreparedSkills, SessionProject, SessionSkillRequest, SessionSkills
- `skill-commands.ts`: SkillCommand, SkillCommands
- `skill-library.ts`: Upload, ReviewedSkill, SkillLibrary
- `skill-sources.ts`: SkillInstall, SourceSkill, SourceSkills, SkillSources
- `skill-updates.ts`: SKILL_UPDATE_CHECK, SkillUpdateDraft, AppliedUpdate, SkillUpdates
- `skill-uses.ts`: SKILL_USE_PRUNE, SkillUses
- Tests: session-skills.test.ts, skill-commands.test.ts, skill-library.full.test.ts, skill-updates.full.test.ts, skill-uses.full.test.ts

## domain/

- `installed-source.ts`: PinnedVersion, InstalledSource, RemoteRef, sourceRepositoryProblems, sourceUrl, sourceFolderProblem, fallbackNameOf, pinnedVersionOf, pinnedVersionLabel, isUpdateOf, samePinnedVersion, compareTags
- `project-skills.ts`: ProjectSkill, projectSkillsFrom
- `role-skills.ts`: RoleSkillAssignment, RoleSkillsChange, AssignmentsChange, withRoleSkills, withSkillRoles, assignmentsChange, skillsOfRole, rolesOfSkill, assignedSkillsProblems
- `session-skills-not-found.ts`: SessionSkillsNotFound
- `session-skills.ts`: SESSION_PLUGIN, SessionSkill, ProjectSkillName, ProjectSkillFile, projectSkillNamesFrom, projectSkillNameOf, SessionSkillRecord, librarySkillsFor, ProjectSkillUse, sessionSkillRecord, allowedSkillNames, expectedSkillNames, userOnlySkillNames, suffixMatches, skillOverridesOf
- `skill-changes.ts`: SkillChange, addSkill, saveVersion, noteSourceVersion, applyUpdate, turnOn, turnOff, changeEveryone, removeSkill
- `skill-draft.ts`: SkillDraft, WrittenSkill, writtenDraft, writtenSkillProblems, uploadedDraft, checkSameSkill, skillMdOf, nameFromFileName
- `skill-events.ts`: SkillAdded, SkillVersionSaved, SkillUpdateFound, SkillUpdateGone, SkillUpdated, SkillTurnedOn, SkillTurnedOff, SkillEveryoneChanged, SkillRemoved, RoleSkillsChanged, SkillUsed
- `skill-files.ts`: SkillFile, SKILL_MD, skillFilesHash, sortedByPath, skillFilePathProblem, skillFilesProblems
- `skill-md.ts`: SkillMd, readSkillMd, writtenSkillMd, frontmatterText, frontmatterFlag, isUserOnly
- `skill-not-found.ts`: SkillNotFound
- `skill-refused.ts`: SkillRefused
- `skill-review.ts`: ReviewedFile, SkillReview, reviewOf
- `skill-update.ts`: ProposedUpdate, SkillUpdateDiff, UPDATE_DIFF_BYTES, cutDiff, updateProblem, noUpdates
- `skill-upload.ts`: UPLOAD_LIMITS, uploadTooLarge, FolderEntry, uploadKind, uploadKindProblem, draftFromMd, draftFromZip, refuseLinksAndOthers
- `skill-uses.ts`: SKILL_USE_DAYS, UsedSkill, SkillUse, usedSkillOf, skillUseWindowStart
- `skill-version-missing.ts`: SkillVersionMissing, SkillVersionNotKept
- `skill-version.ts`: SkillVersion, currentVersionOf
- `skill.fixtures.ts`: aNewSkill, aSkill, aSkillFile
- `skill.ts`: SKILL_SOURCES, SkillSource, SKILL_STATES, SkillState, Skill, NewSkill, DESCRIPTION_LENGTH, LONG_DESCRIPTION_LENGTH, trimmedNewSkill, skillNameProblems, skillDescriptionProblems, longDescriptionWarning, newSkillProblems, skillNameTaken
- `source-skills.ts`: SourceFolder, SOURCE_FOLDER_LIMITS, sourceFolderTooLarge, installedDraft
- `user.fixtures.ts`: ANN_LEE, BEN_ITO
- `user.ts`: UserRef
- Tests: installed-source.full.test.ts, project-skills.full.test.ts, role-skills.full.test.ts, session-skills.full.test.ts, skill-changes.full.test.ts, skill-draft.full.test.ts, skill-files.full.test.ts, skill-files.test.ts, skill-md.full.test.ts, skill-review.full.test.ts, skill-update.full.test.ts, skill-upload.full.test.ts, skill-uses.full.test.ts, skill.full.test.ts, source-skills.full.test.ts

## ports/

- `library-folder.ts`: LibraryFolder
- `project-skill-files.ts`: ProjectSkillFiles
- `role-skill-repository.ts`: RoleSkillRepository
- `session-folders.ts`: SessionFolderSkill, SessionFolders
- `session-people-source.ts`: SessionPeopleSource
- `session-skill-repository.ts`: SessionSkillRepository
- `skill-repository.ts`: SkillUpdate, SkillRepository
- `skill-use-repository.ts`: SkillUseRepository
- `source-fetcher.ts`: SourceNotFetched, SourceRead, SourceDiffRead, SourceFetcher
- `zip-reader.ts`: ZipReader
