# Files of `apps/service/src/modules/files`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `files.module.ts`: FilesModuleOptions, FilesModule
- `index.fixtures.ts`: FilesSpaceToolStandIns, registerFilesSpaceToolStandIns

## adapters/

- `part-bytes.ts`: partBytes, asBuffer
- `transfer-tally.ts`: TransferTally
- Tests: kept-folders-on-disk.test.ts, names-parity.test.ts

## adapters/http/

- `files-space-bin-responses.ts`: toBinItemResponse, toBinPageResponse, toVersionResponse
- `files-space-bin.controller.ts`: FilesSpaceBinController
- `files-space-downloads.controller.ts`: FilesSpaceDownloadsController
- `files-space-entries.controller.ts`: FilesSpaceEntriesController, toLinkStateResponse
- `files-space-history.controller.ts`: FilesSpaceHistoryController
- `files-space-office-actions.controller.ts`: FilesSpaceOfficeActionsController
- `files-space-refusals.filter.ts`: FilesSpaceRefusalsFilter
- `files-space-responses.ts`: toFilesSpaceResponse, toEntryResponse, askedByResponse, toFolderPageResponse, toNewFilesSpaceGiven, toStorageChangeGiven, credentialsOf
- `files-space-settings.controller.ts`: FilesSpaceSettingsController
- `files-space-uploads.controller.ts`: FILES_SPACE_UPLOAD_PART_ROUTE, FilesSpaceUploadsController
- `files-spaces.controller.ts`: byTheUser, FilesSpacesController
- Tests: files-space-bin.controller.test.ts, files-space-downloads.controller.test.ts, files-space-uploads.controller.test.ts, files-spaces.controller.test.ts

## adapters/local-disk/

- `local-disk-failures.ts`: storageFailureOf, errorCode
- `local-disk-folders.ts`: LocalDiskFolders
- `local-disk-storage.fixtures.ts`: temporaryLocalDisk
- `local-disk-storage.ts`: LocalDiskStorageOptions, LocalDiskStorage
- `non-utf8-names.ts`: NameFromDisk, nameFromBytes, bytesFromName
- Tests: local-disk-failures.test.ts, local-disk-storage.full.test.ts, local-disk-storage.test.ts, non-utf8-names.test.ts

## adapters/office-actions/

- `files-space-office-actions.ts`: FilesSpaceOfficeActions
- Tests: files-space-office-actions.test.ts

## adapters/office-tools/

- `files-space-office-tools.ts`: READ_WHOLE_LIMIT, FilesSpaceOfficeTools
- `files-space-tool-stand-ins.fixtures.ts`: registerFilesSpaceToolStandIns, FilesSpaceToolStandIns
- Tests: files-space-office-tools.test.ts

## adapters/postgres/

- `files.schema.ts`: filesSpaces, filesSpaceCredentials, filesSpaceEntries, filesSpaceBin, filesSpaceUploads, filesSpaceHistory, filesSpaceCopies, projectSpaces, toolsFolder, filesSpaceSettings
- `name-search.ts`: nameSearchVector
- `placed-folders.ts`: lockFolderSettings, placedProjectSpaces, toolsFolderKey
- `postgres-files-space-bin.ts`: PostgresFilesSpaceBin
- `postgres-files-space-copies.ts`: PostgresFilesSpaceCopies
- `postgres-files-space-history.ts`: PostgresFilesSpaceHistory
- `postgres-files-space-index.ts`: PostgresFilesSpaceIndex
- `postgres-files-space-repository.ts`: PostgresFilesSpaceRepository
- `postgres-files-space-settings.ts`: PostgresFilesSpaceSettings
- `postgres-files-space-uploads.ts`: PostgresFilesSpaceUploads
- `postgres-project-spaces.ts`: PostgresProjectSpaces
- `postgres-tools-folder.ts`: PostgresToolsFolder
- Tests: postgres-files-space-bin.test.ts, postgres-files-space-copies.test.ts, postgres-files-space-history.test.ts, postgres-files-space-index.test.ts, postgres-files-space-repository.test.ts, postgres-files-space-settings.test.ts, postgres-project-spaces.test.ts, postgres-tools-folder.test.ts

## adapters/s3/

- `s3-back-off.ts`: BackOff, S3BackOff
- `s3-failures.ts`: S3Bucket, storageFailureOf, outcomeOfS3Error
- `s3-keys.ts`: S3Keys
- `s3-storage.fixtures.ts`: S3Connection, S3_TESTS_SKIPPED, testS3Connection, requiredS3Connection, TestBucket, SentRequest, RecordingHandler
- `s3-storage.ts`: S3StorageOptions, S3Transport, S3Storage
- `s3-write-token.ts`: S3WriteKind, S3Write, tokenOf, writeOf, partCountOf, expectedPartBytes, isCount
- Tests: s3-failures.test.ts, s3-storage.full.test.ts, s3-storage.test.ts

## adapters/smb/

- `smb-failures.ts`: storageFailureOf, SmbRoot, missingRootFailureOf, outcomeOfSmbError
- `smb-session.ts`: SmbAddress, SmbSession, hostAndPort
- `smb-storage.fixtures.ts`: SmbConnection, SMB_TESTS_SKIPPED, testSmbConnection, requiredSmbConnection, TestShare
- `smb-storage.ts`: SmbStorageOptions, SmbStorage
- Tests: smb-failures.test.ts, smb-storage.full.test.ts, smb-storage.test.ts

## adapters/storage-adapters/

- `storage-adapters-by-kind.fixtures.ts`: ConnectedStorageForTests, ConnectedStorageMakersForTests
- `storage-adapters-by-kind.ts`: ConnectedStorage, StorageOpener, ConnectedStorageMakers, LOCAL_DISK_STORAGE, StorageAdaptersByKind
- Tests: storage-adapters-by-kind.test.ts

## adapters/websocket/

- `files-space-web-events.ts`: FilesSpaceWebEvents

## application/

- `connection-check.ts`: ConnectionCheck, makeOfficeFolder, refuseUnmounted
- `copy-across.ts`: CopyProgress, StagedCopy, copyAcross, stageAcross, StorageFailuresAs
- `copy-folder-across.ts`: ItemBelow, itemsBelow, refuseBadNamesBelow, copyItems
- `files-application.fixtures.ts`: ANN, filesTestbed, FilesTestbed, eventLike
- `files-space-attachment-saves.ts`: AttachmentToSave, FilesSpaceAttachmentSaves, inParts
- `files-space-bin.ts`: BIN_PERIOD_SWEEP, BIN_PAGE_SIZE, DeleteGiven, RestoreGiven, BinNarrowingGiven, BinPage, EntryPage, FilesSpaceBin
- `files-space-briefs.ts`: BriefedFilesSpace, BriefedWorkPlace, FilesSpacesBriefed, FilesSpaceBriefs
- `files-space-change-notices.ts`: FilesSpaceChangeNotice, FilesSpaceChangeListener, FilesSpaceChangeNotices
- `files-space-copies.ts`: COPY_PROGRESS_EVERY_MS, FilesSpaceCopies
- `files-space-copy-gate.ts`: FilesSpaceCopyGate
- `files-space-credential-masks.ts`: FilesSpaceCredentialMasks
- `files-space-downloads.ts`: FileContent, ZipDownload, FilesSpaceDownloads
- `files-space-file-reads.ts`: FileAsked, FileToRead, FilesSpaceFileReads
- `files-space-files.ts`: NewFolderGiven, FileWrittenGiven, HeldFolder, FilePut, FilesSpaceFiles
- `files-space-history.ts`: HistoryOf, HistoryPage, FilesSpaceHistory
- `files-space-index.ts`: FOLDER_PAGE_SIZE, JUDGED_BYTES, FolderPage, FilesSpaceIndex, listWhole, judgeFile
- `files-space-link-source.ts`: LinkedEntry, LinkedState, FilesSpaceFileCopy, FolderReading, FilesSpaceLinkSource, readFilesWords
- `files-space-link-states.ts`: FilesSpaceLinkStates
- `files-space-linked-counts.ts`: FilesSpaceLinkedCounts
- `files-space-linked-from.ts`: LinkPlace, LinkedFrom, PlaceLinking, LinkedFromFiller, EntryToCount, LinkedCounts, FilesSpaceLinkedFrom
- `files-space-local-roots.ts`: FilesSpaceLocalRoots
- `files-space-office-settings.ts`: FilesSpaceOfficeSettings
- `files-space-search.ts`: FilesSpaceSearchHit, FilesSpaceSearch
- `files-space-storages.ts`: LAST_ANSWERED_KEPT_EVERY_MS, storagePlaceOf, FilesSpaceStorages
- `files-space-transfers.ts`: TransferGiven, MoveGiven, Transfer, FilesSpaceTransfers
- `files-space-uploads.ts`: UNFINISHED_UPLOADS_SWEEP, UploadToBegin, UploadPart, FilesSpaceUploads
- `files-space-whereabouts.ts`: Whereabouts, FilesSpaceWhereabouts, heldIn
- `files-space-works-places.ts`: IntoFolder, TransferPlaces, FilesSpaceWorksPlaces
- `files-space-worktrees.ts`: CopyToWorktreeGiven, CopiedToWorktree, SaveToFilesSpaceGiven, SavedToFilesSpace, FilesSpaceWorktrees
- `files-space-writes.ts`: WritePlace, Landing, StagedFile, ToBin, HistoryOfChange, FilesSpaceWrites, childPath, parentPath
- `files-spaces-health-readings.ts`: FilesSpaceHealthReading, FilesSpacesHealthReadings
- `files-spaces.ts`: NewFilesSpaceGiven, StorageChangeGiven, StorageChangeFiles, FilesSpaces
- `folder-overlaps.ts`: refuseOverlap, namingTheOverlapped, folderWords
- `kept-folder-holders.ts`: KeptFolderHolder, KeptFolderHolders
- `kept-folder-moves.ts`: KeptFolderMove, KeptFolderMoves
- `kept-folder-paths.ts`: KeptPlace, Found, KeptFolderNotSeen, KeptFolderPaths
- `kept-folders.ts`: KeptFolderRename, KeptFolders, KeptFolderMove
- `path-locks.ts`: PathLocks
- `project-spaces.ts`: ProjectSpaceChoice, ProjectSpaces
- `session-made-by.ts`: madeByInSession
- `tools-folder-guard.ts`: FolderLanding, ToolsFolderGuard
- `tools-folder.ts`: ToolsFolderShown, ToolsFolderChoice, ToolsFolder
- `worktree-paths.ts`: WorktreePath, worktreePath, isGitFolderName, madeFoldersUpTo, refusedUnlessOpenedAt, isMissing
- Tests: files-space-attachment-saves.test.ts, files-space-bin.test.ts, files-space-change-notices.test.ts, files-space-copies.test.ts, files-space-downloads.test.ts, files-space-files.test.ts, files-space-index.full.test.ts, files-space-index.test.ts, files-space-link-source.test.ts, files-space-link-states.test.ts, files-space-linked-counts.test.ts, files-space-search.test.ts, files-space-transfers.full.test.ts, files-space-transfers.test.ts, files-space-uploads.test.ts, files-space-whereabouts.test.ts, files-spaces-health-readings.test.ts, files-spaces.full.test.ts, files-spaces.test.ts, kept-folder-moves.test.ts, kept-folders.test.ts, project-spaces.test.ts, tools-folder.test.ts, worktree-paths.test.ts

## domain/

- `author-words.ts`: authorWords
- `bin-item.ts`: EntryBelow, BinItem, binPathOf, binFolderOf, deleteForGoodAt
- `credential-mask.ts`: CredentialShown, CredentialMask
- `files-space-copy.ts`: CopyCount, CopyPlace, FilesSpaceCopyRecord, CopyToStart, CopyEnd, COPY_CANCELLED_ERROR, COPY_CUT_BY_RESTART_ERROR, isRunning
- `files-space-entry.ts`: FilesSpaceEntry, ListedEntry
- `files-space-events.ts`: MadeBy, FilesSpaceAdded, FilesSpaceRemoved, FilesSpaceSignInChanged, FilesSpaceStorageChanged, FilesSpaceCopyStarted, FilesSpaceCopyProgressed, FilesSpaceCopyEnded, FilesSpaceBecameUnreachable, FilesSpaceReachableAgain, FilesSpaceRescanned, FilesSpaceFolderChanged, FilesSpaceSettingsChanged, FilesSpaceChangeMade, FilesSpaceFileUploaded, FilesSpaceFileWritten, FilesSpaceFolderMade, FilesSpaceEntryMoved, FilesSpaceEntryRenamed, FilesSpaceEntryCopied, FilesSpaceTransferProgressed, FilesSpaceEntryDeletedToBin, FilesSpaceEntryRestored, FilesSpaceEntryDeletedForGood, FilesSpaceBinEmptied, FilesSpaceRenamed, FilesSpaceRefusedAsFull, FilesSpaceWriteSucceeded, ProjectSpaceSet, ProjectSpaceUnset, ToolsFolderSet
- `files-space-link-state.ts`: FilesSpaceAddress, LinkState, linkStateName, notThereWords
- `files-space-records.ts`: StorageKind, StorageSettings, CredentialField, CredentialPlace, EntryKind, NameProblem, BinReason, OnClash, ClashChoice, HistoryChange, CopyState, FilesSpaceAuthor, ToolMention, UserMention, AskedBy
- `files-space-refused.ts`: FilesSpaceRefused, FilesSpaceNotFound, FilesSpaceNameTaken, FilesSpaceFileInTheWay, FilesSpaceChangedSinceRead, FilesSpaceBeingCopied, FilesSpaceFull, FilesSpaceFileTooLarge, KeptPathRefused, KeptReadTooLong
- `files-space-settings.ts`: FilesSpaceSettings, UPLOAD_SIZE_LIMIT_RANGE, BIN_PERIOD_DAYS_RANGE, DEFAULT_FILES_SPACE_SETTINGS, filesSpaceSettingsProblems
- `files-space-storage-failure.ts`: FilesSpaceStorageFailure
- `files-space.ts`: Unreachable, FilesSpace, FilesSpaceToAdd, FilesSpaceChange, addFilesSpace, removeFilesSpace, markUnreachable, answered, changeSignIn, changesPlace, placeChanged
- `history-entry.ts`: HistoryEntryToKeep, HistoryEntry
- `index-keys.ts`: CLASH_KEY_SEPARATOR, ChildToKey, ChildKey, plainChildKey, childKeys
- `kept-folder.ts`: KeptFolder, KeptFolderSize, KeptEntry, KeptEntriesPage, KeptFileRead, KeptFolderGone, FilesSpacePath, LeftBehind, KeptFolderMoved
- `kept-names.ts`: keptPath, keptFolderName, hasKeptFolderName
- `name-already-there.ts`: keepBothName
- `name-search-words.ts`: MAX_NAME_SEARCH_WORDS, NAME_SEARCH_RESULT_LIMIT, nameSearchWords, nameWords
- `names.ts`: NAME_BYTES_LIMIT, PATH_BYTES_LIMIT, NAME_PROBLEM_WORDS, storedName, nameKey, pathKey, sameName, nameProblems, pathProblems, pathRefusals
- `office-folder.ts`: OFFICE_FOLDER, OFFICE_BIN_FOLDER, OFFICE_UPLOADS_FOLDER, isInOfficeFolder
- `project-space.ts`: ProjectSpace, PlacedProjectSpace, ProjectSpaceState, ProjectSpaceShown, NamedProjectSpace, overlappingProjectSpace, keysOverlap, isAtOrBelow
- `storage-credential.ts`: StorageCredential, StorageCredentials, credentialsSetOf
- `storage-failure.ts`: StorageFailureKind, StorageFailure
- `storage-place.ts`: StorageIdentity, s3StorageIdentity, smbStorageIdentity, PlaceTaken, PlaceToJudge, PlaceSurroundings, storagePlaceProblems, overlapProblems, overlaps
- `tools-folder.ts`: ToolsFolderSetting
- `upload.ts`: UPLOAD_PART_BYTES, UNFINISHED_UPLOAD_HOURS, UNFINISHED_UPLOADS_SWEEP_EVERY_MS, UploadOnClash, FilesSpaceUpload, partCount, partBytes, uploadExpiresAt, partRefusals, completeRefusals, readableSize
- `works-places.ts`: WritePlaceKind, WorksPlace, PlaceTouched, placeOf, childKey
- Tests: author-words.test.ts, files-space-settings.test.ts, index-keys.full.test.ts, kept-names.test.ts, names.test.ts, storage-place.test.ts

## ports/

- `attachment-contents.ts`: AttachmentFileFound, AttachmentContents
- `file-kinds.ts`: FileKind, FileKinds
- `files-ports.fixtures.ts`: FilesSpaceRepositoryForTests, FilesSpaceIndexRepositoryForTests, FilesSpaceSettingsStoreForTests, FilesSpaceStorageForTests, StorageAdaptersForTests, ProjectFoldersForTests, FileKindsForTests
- `files-space-bin-and-history.fixtures.ts`: FilesSpaceBinRepositoryForTests, FilesSpaceHistoryRepositoryForTests
- `files-space-bin-repository.ts`: BinPageCursor, BinNarrowing, FilesSpaceBinRepository
- `files-space-copies.fixtures.ts`: FilesSpaceCopyRepositoryForTests
- `files-space-copy-repository.ts`: ChangeTagCopied, FilesSpaceCopyRepository
- `files-space-history-repository.ts`: HistoryNarrowing, FilesSpaceHistoryRepository
- `files-space-index-repository.ts`: IndexedEntry, EntryToKeep, PlacedEntry, FolderPageCursor, FolderTotals, IndexFolderPage, FilesSpaceIndexRepository
- `files-space-repository.ts`: FilesSpaceRecordChange, FilesSpaceRepository
- `files-space-settings-store.ts`: FilesSpaceSettingsStore
- `files-space-storage.contract.ts`: StorageUnderTest, StorageTestOptions, MakeStorage, StoragePortSuiteOptions, describeStoragePort, failureKind
- `files-space-storage.ts`: StorageListing, StorageListPage, StorageStat, ByteRange, WriteMode, WriteStart, WriteToken, TransferProgress, OnTransferProgress, SpaceLeft, FilesSpaceStorage
- `files-space-upload-repository.ts`: FilesSpaceUploadRepository
- `files-space-uploads.fixtures.ts`: FilesSpaceUploadRepositoryForTests
- `project-folders.ts`: ProjectFolders
- `project-names.ts`: ProjectNames
- `project-space-repository.ts`: ProjectSpaceRepository
- `project-spaces.fixtures.ts`: ProjectSpaceRepositoryForTests, ToolsFolderRepositoryForTests, ProjectNamesForTests
- `role-authorities.ts`: AuthorityValueKind, ReadFilesSetting, RoleAuthorities
- `session-people.ts`: SessionPeople
- `storage-adapters.ts`: StoragePlace, StorageAdapters
- `tools-folder-repository.ts`: ToolsFolderRepository
- `work-places.fixtures.ts`: WorkPlacesForTests, WorkWorktreesForTests, AttachmentContentsForTests, RoleAuthoritiesForTests
- `work-places.ts`: WorkOfThread, LinkedEntry, WorkPlacesOfWork, WorkPlaces
- `work-worktrees.ts`: WorktreeOfSession, WorkWorktrees
