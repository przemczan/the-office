# Files: module map

## Owns

- The Files spaces (add, remove, Try again), their index (folder pages, Rescan), search by name, where an entry is now (`FilesSpaceWhereabouts`), link states (`FilesSpaceLinkStates`) and the Office settings (`set_files_space_settings`, `rescan_files_space`); System health's reading (`FilesSpacesHealthReadings`).
- Folders and files: uploads in parts with their hourly sweep (`FilesSpaceUploads`), downloads, zips (`FilesSpaceDownloads`), new folders and whole-file writes (`FilesSpaceFiles`), moves, renames and copies (`FilesSpaceTransfers`).
- The bin and versions with the daily bin-period sweep (`FilesSpaceBin`), a bin item's content (`FilesSpaceDownloads`), the linked counts of entries and bin items (`FilesSpaceLinkedCounts`), renaming a Files space, each Files space's History (`FilesSpaceHistory`), and the Office actions of Files space › Write files.
- Agents' reach: the work's places (`FilesSpaceWorksPlaces`), the hand-written tools (`FilesSpaceOfficeTools`; stand-ins in `index.fixtures.ts`), worktree copies and saves (`FilesSpaceWorktrees`), the Brief's part (`FilesSpaceBriefs`) and the local roots the hook refuses (`FilesSpaceLocalRoots`).
- The Project spaces (`ProjectSpaces`, by the folder's entry id) and the Office action `set_project_space`, whose route `PUT /projects/:projectId/project-space` shares its handler.
- The tools' folder (`ToolsFolder` on `files_tools_folder`), kept apart from the Project spaces, and out of the tools' own folders, by `ToolsFolderGuard`.
- The folders another module keeps files in (`KeptFolders`: paths in `KeptFolderPaths`, whole-folder moves and renames in `KeptFolderMoves`), for Shelf tools' own folders; `KeptFolderHolders` knows which they are.
- Credentials: `PUT /files-spaces/:id/storage`; `FilesSpaceCredentialMasks`, a live mask of every saved one, refreshed on each change.
- Storage changes (`FilesSpaces.changeStorage`): Use what is there, or the copy (`FilesSpaceCopies`, its cancel route) read-only by `FilesSpaceCopyGate`.
- Save to a Files space (`FilesSpaceAttachmentSaves`, `save_attachment_to_files_space`), through the write gate.
- `files_spaces` (storage kind, settings, root folder, Unreachable, last answered), `files_space_credentials` (never sent back, by `place`: `current`, or `new` for a copy's target), `files_space_settings` (one row, `id = 1`: Upload size limit, Bin period).
- The index `files_space_entries` (the root folder is an entry with an empty path; `path_key` is NFC and case-folded, unique per Files space).
- `files_space_bin` (versions share an `entry_id`; a row deleted for good stays with `deleted_for_good_at`; `deleted_for` the work an Agent deleted for, null on older rows), `files_space_uploads`, `files_space_history`, `files_space_copies`, `project_spaces`, `files_tools_folder`.

## Talks to

- Platform `external-calls` records S3 requests and SMB operations.
- Ports bound in `app.module.ts`, never an import: `ProjectFolders` and `ProjectNames` to Projects' `ProjectService`, `FileKinds` to Work's `FileJudgements`, `SessionPeople` to `SessionThreads`, `AttachmentContents` to `AttachmentContentsOfWork`, `RoleAuthorities` to `RoleCards`; Telemetry's `FilesSpacesHealth` to `FilesSpacesHealthReadings`.
- `WorkPlaces` and `WorkWorktrees` to Work's `ThreadWorkPlaces` and `ThreadWorktrees`; fills Engine's `RefusedFolders` and, through `src/brief-files-spaces-registration.ts`, Conversations' `BriefFilesSpaceRegistry`; reads files as `read_attachment` does through `platform/file-reading/`.
- `src/files-space-work-registration.ts` gives Work `FilesSpaceSearch` (its `FilesSpaceEntriesFound`), gives Work and Conversations `FilesSpaceLinkSource`, adds their Linked-from fillers, and adds Work to `FilesSpaceChangeNotices`, called from `FilesSpaceWrites`.
- Fills Projects' `ProjectSpaceSource` through `src/project-spaces-registration.ts` (`ProjectSpaces` to Projects' `ProjectSpaceRegistry`).
- Fills Conversations' `FilesSpaceOutputMasks` with `FilesSpaceCredentialMasks` (`src/files-space-output-masks-registration.ts`).
- Work's and Conversations' link, mention and change tables name an entry by id alone: no foreign key reaches Files'.

## Traps

- With `OFFICE_TEST_INSTANCE` on (`OfficeTestInstance`), `domain/storage-place.ts` refuses a local root outside the data directory.
- The local disk adapter never follows a symbolic link: it leaves links and special files out of listings and checks paths through `realpath`.
- An if-free write lands with `link` + `unlink`, which fails when the name was taken meanwhile; `rename` would replace it.
- S3 (`adapters/s3/`): read every `GetObject` body to its end or destroy it; checksums `WHEN_REQUIRED`; every part but the last at the first part's size (R2).
- An S3 write stages in `.office/uploads/` or lands in place as 2.17 › Writing in parts says; in place, a key taken meanwhile fails as already there, never Keep both.
- `S3Storage` and `SmbStorage` hold a connection, kept per Files space by the factory: check unsaved credentials with `withStorageApart`.
- Only `adapters/smb/` imports `@clinth/smb3-client`: NTLMv2 only; no DFS or durable handles; no Space left.
- Only the factory and the repositories' writes (the copies' too) call `StorageCredential.reveal()`; no Office tool sets or reads one.
- What the index names and a storage doesn't show leaves the index only past `refuseUnmounted`: no `.office/` is an unmounted disk, so Unreachable.
- Replace stages the new file first (`landFile`), then `replacing` puts the old one back when landing fails.
- `withStorage` doesn't mask a stream's errors after it returns: mask them where consumed.
- jsonb reorders keys, so `changesPlace` compares settings sorted by key.
- A name that isn't UTF-8 maps its stray bytes to U+F780–U+F7FF inside the local disk adapter, and back, so names above the port stay well-formed text.
- Only a user's link widens the work's places (`WorkPlaces` gives no Agent's link); read at each call, so a change counts from the next call.
- `readFolderAs` asks `RoleAuthorities`: only Read files Allowed lists.
- `worktree-paths.ts` refuses a path out of the worktree, in any `.git` (any case), or through any symbolic link; a copy makes folders one at a time, checks the real path, writes with `wx`, removes only what it made; a save opens with `O_NOFOLLOW` and checks the inode.
- `FilesSpaceLocalRoots` refreshes on `FilesSpaceStorageChanged` and as a copy starts and ends.
- `path_key` is unique per Files space: a name clashing by case with a sibling gets the key `<plain key>\u0001<exact name>`, its children inherit it, and the group is marked `same-name-but-case`.
- Every storage call goes through `FilesSpaceStorages.withStorage`, which sets or clears Unreachable.
- Every write goes through the one gate, `FilesSpaceWrites`: an in-process lock per Files space and case-folded path (several taken in sorted order), the change tag, a name already there, a full storage, then History before the event; first `FilesSpaceCopyGate.writing`, which refuses while a copy runs and counts writes under way for the copy to wait on.
- Gate and path lock are per process; `office.ts`, never a test app, fails a copy left running, removing all on its new place but `.office/`.
- The new place's failures are `NewPlaceFailure`, never marking Unreachable; errors are masked with both places' credentials.
- The bin is `.office/bin/<bin item id>/<name>` on the storage; deleted entries, versions and a folder's entries keep their ids in `files_space_bin`; a move keeps the entry's id, across Files spaces too. A version is restored at its file's path now; one restored beside its file (Keep both) gets its own id, since `place` moves whatever holds an id.
- An upload's parts go in order, so `parts_received` is a count; completing answers a name already there again, passing the landed path to `completeWrite`.
- Linked from and linked counts come from the registry's fillers alone (`LinkedFromFiller`), Work's and Conversations', added by the root: a test app without them counts 0.
- History's `detail` jsonb grew `folderId`, `toFolderId`, `toStorageKind`, `copied` with no migration: read each defensively.
- `GET /files-space-entries/:entryId` is declared after `search`; it reads the index by id, then the bins (`entries_below @>`), newest first.
- The content route serves on The Office's own origin, typed by the judged kind: HTML only under the platform's sandboxing CSP (`sandboxed-html.ts`), other text as plain, only `FILES_SPACE_PICTURE_MEDIA_TYPES` as pictures (never an SVG), the rest as a download.
- A folder's History is the entries whose `entry_id` is the folder or below it now, or whose `path`/`to_path` is at or below its path now (`starts_with`, never `LIKE`); History pages by `id`, not `at`.
- A name search uses `nameSearchVector` as is, or the GIN index is unused.
- Project spaces and the tools' folder: every set is judged under one advisory lock (`files.project-spaces`); a folder not in the index overlaps nothing. A move or restore nesting two Project spaces is let through, the tools' folder and one refused. `followFolders` moves `files_space_id` after a move between Files spaces.
- `KeptFolders`: a write locks the kept folder and each path down, so one folder's writes run one at a time; `PathLocks` isn't reentrant, so inside one use the `…Held` steps (`putHeld`, `moveHeld`, `sendHeld`).
- `KeptFolderMoves`: within one storage a failed move or rename deletes nothing (S3 copies, then deletes, so either end may be the only copy).
- A kept folder that is gone stays in the index until its parent is listed: ask `isGone` or `isKnownGone`, not `locate`.
- A folder written outside The Office has nothing below it in the index until it is read, so `KeptFolders.size` reads the empty ones first.

## Spec

- [2.17 Files space](../../../../../docs/spec/2.17-files-space.md), [5.3 Files is its own module](../../../../../docs/spec/5.3-modules.md#files-is-its-own-module)

<!-- Generated by `npm run maps` from the code; edit only above this line. -->

## Public entry (`index.ts`)

FilesModule, FilesModuleOptions, FilesSpaceBin, FilesSpaceCopies, FilesSpaceChangeNotices, FilesSpaceChangeListener, FilesSpaceChangeNotice, FilesSpaceLinkSource, FilesSpaceFileCopy, FolderReading, LinkedEntry, LinkedState, FilesSpaceAddress, AttachmentContents, AttachmentFileFound, ReadFilesSetting, RoleAuthorities, FilesSpaceBriefs, BriefedFilesSpace, BriefedWorkPlace, FilesSpacesBriefed, FilesSpaceIndex, FolderPage, FilesSpaceLinkedFrom, LinkedFrom, LinkedFromFiller, LinkPlace, PlaceLinking, FilesSpaceOfficeSettings, FilesSpaceSearch, FilesSpaceSearchHit, FilesSpaces, NewFilesSpaceGiven, ProjectSpaces, ProjectSpaceChoice, WorkOfThread, ProjectSpaceShown, ProjectSpaceState, FilesSpace, Unreachable, FilesSpaceAdded, FilesSpaceBecameUnreachable, FilesSpaceFolderChanged, FilesSpaceReachableAgain, FilesSpaceRefusedAsFull, FilesSpaceRemoved, FilesSpaceRescanned, FilesSpaceSettingsChanged, FilesSpaceEntryMoved, FilesSpaceWriteSucceeded, ToolsFolderSet, MadeBy, FilesSpaceCredentialMasks, FilesSpacesHealthReadings, FilesSpaceHealthReading, KeptFolderHolders, KeptFolderHolder, KeptFolders, KeptFolderMove, KeptFolderRename, ToolsFolder, ToolsFolderChoice, ToolsFolderShown, KeptFolderGone, FilesSpacePath, KeptEntriesPage, KeptEntry, KeptFileRead, KeptFolder, KeptFolderMoved, KeptFolderSize, LeftBehind, FilesSpaceBeingCopied, FilesSpaceChangedSinceRead, FilesSpaceFileInTheWay, FilesSpaceFileTooLarge, FilesSpaceFull, FilesSpaceNameTaken, FilesSpaceNotFound, FilesSpaceRefused, KeptPathRefused, KeptReadTooLong, FilesSpaceStorageFailure

## Used by

Imports only, tests left out: not links made while the app runs (domain events, ports bound in `app.module.ts`).

- `apps/service/src`: FilesModule, FilesSpaceBin, FilesSpaceBriefs, FilesSpaceChangeNotice, FilesSpaceChangeNotices, FilesSpaceCopies, FilesSpaceCredentialMasks, FilesSpaceLinkSource, FilesSpaceLinkedFrom, FilesSpaceSearch, FilesSpaceSearchHit, FilesSpacesHealthReadings, ProjectSpaceShown, ProjectSpaces
- `apps/service/src/modules/notifications`: FilesSpaceBecameUnreachable, FilesSpaceReachableAgain, FilesSpaceRefusedAsFull, FilesSpaceRemoved, FilesSpaceWriteSucceeded
- `apps/service/src/modules/shelf-tools`: FilesSpaceBecameUnreachable, FilesSpaceBeingCopied, FilesSpaceChangedSinceRead, FilesSpaceCopies, FilesSpaceEntryMoved, FilesSpaceFileInTheWay, FilesSpaceFileTooLarge, FilesSpaceFull, FilesSpaceNameTaken, FilesSpaceNotFound, FilesSpaceReachableAgain, FilesSpaceRefused, FilesSpaceRefusedAsFull, FilesSpaceRemoved, FilesSpaceStorageFailure, FilesSpaceWriteSucceeded, FilesSpaces, KeptEntry, KeptFolder, KeptFolderGone, KeptFolderHolders, KeptFolderMoved, KeptFolders, KeptPathRefused, KeptReadTooLong, MadeBy, ToolsFolder, ToolsFolderSet

## Domain events

- `domain/files-space-events.ts`: FilesSpaceAdded, FilesSpaceRemoved, FilesSpaceSignInChanged, FilesSpaceStorageChanged, FilesSpaceCopyStarted, FilesSpaceCopyProgressed, FilesSpaceCopyEnded, FilesSpaceBecameUnreachable, FilesSpaceReachableAgain, FilesSpaceRescanned, FilesSpaceFolderChanged, FilesSpaceSettingsChanged, FilesSpaceTransferProgressed, FilesSpaceRefusedAsFull, FilesSpaceWriteSucceeded, ProjectSpaceSet, ProjectSpaceUnset, ToolsFolderSet

## HTTP routes (under `/api`)

- `GET /files-spaces/:id/bin`: FilesSpaceBinController.page
- `GET /files-spaces/:id/bin/linked-counts`: FilesSpaceBinController.binLinkedCounts
- `DELETE /files-spaces/:id/bin`: FilesSpaceBinController.empty
- `POST /files-spaces/:id/bin/deletions`: FilesSpaceBinController.deleteForGood
- `GET /files-spaces/:id/linked-counts`: FilesSpaceBinController.entryLinkedCounts
- `GET /files-spaces/:id/entries/:entryId`: FilesSpaceBinController.entry
- `GET /files-spaces/:id/entries/:entryId/linked-from`: FilesSpaceBinController.linkedFrom
- `GET /files-spaces/:id/entries/:entryId/content`: FilesSpaceDownloadsController.content
- `GET /files-spaces/:id/bin/:binItemId/content`: FilesSpaceDownloadsController.binItemContent
- `GET /files-spaces/:id/zip`: FilesSpaceDownloadsController.zip
- `GET /files-space-entries`: FilesSpaceEntriesController.links
- `GET /files-space-entries/search`: FilesSpaceEntriesController.find
- `GET /files-space-entries/:entryId`: FilesSpaceEntriesController.where
- `GET /files-spaces/:id/history`: FilesSpaceHistoryController.page
- `GET /settings/files-spaces`: FilesSpaceSettingsController.read
- `POST /files-spaces/:id/uploads`: FilesSpaceUploadsController.begin
- `GET /files-spaces/:id/uploads/:uploadId`: FilesSpaceUploadsController.read
- `POST /files-spaces/:id/uploads/:uploadId/complete`: FilesSpaceUploadsController.complete
- `DELETE /files-spaces/:id/uploads/:uploadId`: FilesSpaceUploadsController.abort
- `GET /files-spaces`: FilesSpacesController.list
- `GET /files-spaces/:id`: FilesSpacesController.read
- `GET /files-spaces/:id/folders/:folderId`: FilesSpacesController.folder
- `POST /files-spaces`: FilesSpacesController.add
- `PUT /files-spaces/:id/storage`: FilesSpacesController.changeStorage
- `POST /files-spaces/:id/copy/cancel`: FilesSpacesController.cancelCopy
- `DELETE /files-spaces/:id`: FilesSpacesController.remove
- `POST /files-spaces/:id/connection-check`: FilesSpacesController.tryAgain

## Tables

- `adapters/postgres/files.schema.ts`: files_spaces, files_space_credentials, files_space_entries, files_space_bin, files_space_uploads, files_space_history, files_space_copies, project_spaces, files_tools_folder, files_space_settings

## Files

[FILES.md](FILES.md) lists every file with what it exports.
