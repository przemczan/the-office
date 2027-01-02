# Files of `apps/web/src/surfaces/files-spaces`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `dropped-files.ts`: ENTRY_DRAG_TYPE, carriesFiles, carriesEntries, draggedEntryIds, pickedFiles, droppedFiles
- `entry-actions.tsx`: FolderTarget, EntryActions, heldLabel, moveHeld, copyHeld, deleteHeld, entryPath, downloadUrl, writeRefusalOf, useEntryActions
- `files-space-layout.tsx`: FilesSpaceLayout
- `files-space-states.tsx`: NoFilesSpaceYet, FilesSpaceBand, NotFound, EntryElsewhere, InTheBin, FilesSpaceLoading, Unreadable
- `files-spaces-page.tsx`: LAST_OPENED_STORAGE_KEY, rememberLastOpened, filesSpaceToOpen, FilesSpacesPage, FilesSpacesHome
- `files-spaces-search.ts`: HistorySearch, historySearchOf, FolderSearch, folderSearchOf
- `files-spaces-words.ts`: PAGE_TITLE, PLACES_NAV, FILES_SPACES_GROUP, PROJECT_SPACES_GROUP, NO_PROJECT_SPACE, OPEN_IN_SETTINGS, STORAGE_KIND_WORDS, projectSpaceWhere, UNREACHABLE_BADGE, BEING_COPIED_BADGE, UPLOAD, UPLOAD_FILES, UPLOAD_A_FOLDER, UPLOAD_MENU, NEW_FOLDER, MORE, RESCAN, RESCANNING, COPY_LINK, LINK_COPIED, SELECT, DONE, FILES_TAB, BIN_TAB, HISTORY_TAB, FILES_SPACE_SELECT, rescannedToast, writesDisabledWords, unreachableActionWords, readOnlyWords, PATH_CRUMB, FOLDED_PARTS, FOLDED_PARTS_LABEL, PROJECT_SPACE_OF, FIND_BY_NAME, FIND_SCOPE, IN_ALL_FILES_SPACES, WHERE_COLUMN, FIND_BY_NAME_NOTE, FIND_NOT_READ, inFilesSpaceWords, findEmptyWords, foundWhere, NAME_COLUMN, SIZE_COLUMN, MODIFIED_COLUMN, SELECT_ALL, EMPTY_FOLDER, selectRowLabel, rowMoreLabel, sortLabel, ENTRY_KIND_WORDS, opensInTheApp, fullTimeWords, projectSpaceMarkWords, TOOL_SHELF_ICON, TOOLS_FOLDER_MARK, toolFolderMarkWords, deleteToolFoldersWords, toolsFolderNotDeletedWords, linkedMarkLabel, nameRuleWarning, RENAME_FIRST, renameFirstNamed, OPEN, DOWNLOAD, DOWNLOAD_AS_ZIP, RENAME, MOVE_TO, COPY_TO, DELETE, CLEAR, MORE_ACTIONS, selectedWords, LISTING_LABEL, SELECTION_BAR, linkNotCopied, notDeletedToast, notRestoredToast, dropToUpload, droppedNotReadToast, folderNameShown, NAME_FIELD, NEW_FOLDER_PLACEHOLDER, MAKE_FOLDER, CLOSE, newFolderTitle, renameTitle, nameAlreadyInFolder, NAME_NEEDED, renamedToast, folderMadeToast, deleteTitle, deleteWords, namesListed, deleteLinkedWords, projectSpaceNotDeletedWords, movedToBinToast, UNDO, binPeriodWords, moveTitle, copyTitle, MOVE_HERE, COPY_HERE, movedToast, copiedToast, INTO_ITSELF, ALREADY_THERE, fileLine, PREVIEW, DETAILS, OPEN_TO_READ_ALL, HTML_PREVIEW_WORDS, HTML_AS_TEXT_WORDS, NO_PREVIEW, DETAILS_FILES_SPACE, DETAILS_PATH, DETAILS_KIND, DETAILS_SIZE, DETAILS_MODIFIED, DETAILS_PROJECT_SPACE, COPY, PATH_COPIED, PREVIEW_LINES, linkedFromHead, LINKED_FROM_EMPTY, LINK_PLACE_AS, LINK_PLACE_ICONS, linkPlaceTitle, versionsHead, versionReplaced, inBinUntil, RESTORE_THIS_VERSION, RESTORE_VERSION_TITLE, RESTORE, restoreVersionWords, versionRestoredToast, openVersionLabel, downloadVersionLabel, versionWindowTitle, linkedByWords, noVersionWords, ALL_OF_ITS_HISTORY, binHeadWords, FIND_IN_BIN, EMPTY_THE_BIN, DELETE_FOR_GOOD, WHERE_IT_WAS_COLUMN, WHY_COLUMN, BY_COLUMN, WHEN_COLUMN, DELETED_FOR_GOOD_COLUMN, BIN_REASON_WORDS, binEmptyWords, restoredToast, SHOW_THEM, deleteForGoodTitle, DELETE_FOR_GOOD_WORDS, emptyBinTitle, emptyBinWords, deletedForGoodLinkedWords, deletedForGoodToast, binEmptiedToast, SHOW_OLDER, SHOW_WHOLE_FILES_SPACE, narrowedToFolder, narrowedToFile, THIS_FOLDER, THIS_FILE, historyEmptyWords, CHANGE_SOURCE_WORD, CHANGE_TARGET_WORD, showFilesWords, FOR_RECORD_WORD, ANOTHER_FILES_SPACE, NO_FILES_SPACE, ADD_A_FILES_SPACE, unreachableTitle, sinceWords, TRY_AGAIN, TRYING_AGAIN, beingCopiedWords, folderNotFound, fileNotFound, goToRoot, inTheBinWords, OPEN_THE_BIN, openTheBinOf, readingFolder, cantBeRead, FILES_SPACE_NOT_FOUND, OPEN_FILES_SPACES, READING, PAGE_CANT_BE_READ, lastAnsweredWords, COPY_PROGRESS, FILE_ACTIONS, LINKED_FROM, VERSIONS, HISTORY_CARD, openPictureLabel, firstLinesLabel, restInDownloadWords, copyPathLabel, PATH_NOT_COPIED, versionLine, cantRestoreTitle, foldedFilesWords, HIDE_THE_FILES, HISTORY_LIST, NARROWED_TO, BIN_TABLE, NAME_IN_BIN_COLUMN, SHOW_MORE, BIN_ACTIONS, binRowMoreLabel, NOT_ALL_RESTORED, restoreLabel, binFindEmptyWords, folderPathWords, parentPathOf, nameOfPath, parentNameOf, fileNotReadWords, ENTRY_KIND_ICONS, entryKindShown, entrySizeWords, itemCountWords, modifiedWords, STORAGE_KIND_ICONS, CHANGE_ICONS, CHANGE_VERBS, EntryKindShown
- `find-by-name.tsx`: FIND_BY_NAME_PAUSE_MS, FindByName, useFindByName, FindByNameField
- `folder-view.tsx`: FolderView, FolderContents
- `linked-mark.tsx`: LinkedMark
- `open-files-space.tsx`: OpenFilesSpaceContext, useOpenFilesSpace, useFilesSpaceSettings
- `places.tsx`: byName, useShownPlace, projectSpaceIn, usePlaceGroups, PlaceSelect
- `record-link.tsx`: RecordLink
- `select-mode.ts`: SelectMode, SelectModeContext, useSelectMode
- `selection.ts`: Selection, NO_SELECTION, SelectionState, toggled, rangeToggled, allToggled, selectionState, keptListed, pickedInOrder
- `sort.ts`: SortColumn, SortDirection, ListingSort, DEFAULT_SORT, LISTING_SORT_STORAGE_KEY, sortedEntries, sortPressed, readSort, keepSort
- `tool-folders.ts`: ToolFolder, useToolFolders, useToolsKeptIn
- `windowed-rows.ts`: RowWindow, useWindowedRows
- Tests: files-spaces-words.full.test.ts, folder-view.test.tsx, selection.test.ts, sort.test.ts

## bin/

- `bin-tab.tsx`: FIND_IN_BIN_PAUSE_MS, BinTab
- `restore-from-bin.ts`: writeRefusalOf, RestoreAsked, Restored, restoreEach
- Tests: bin-tab.test.tsx, restore-from-bin.test.ts

## file-page/

- `file-document-window.tsx`: DocumentFile, isEditable, FileDocumentWindow
- `file-editing-words.ts`: EDIT, SAVE, DISCARD, READ_IT_AGAIN, editorLabel, savedToast, notSavedTitle, READ_IT_AGAIN_STEP_TITLE, READ_IT_AGAIN_STEP_WORDS
- `file-page.tsx`: FILE_HISTORY_SHOWN, FilePage
- `file-text.ts`: PREVIEW_READ_BYTES, ReadFile, contentUrlOf, fileTextQuery, firstLinesOf
- `file-windows.tsx`: FileWindowKind, windowKindOf, FileWindow
- `versions-card.tsx`: VersionsCard
- Tests: file-page.test.tsx

## history/

- `fold-history.ts`: HistoryLine, HistoryDay, foldFolderOf, foldHistory, linesOf
- `history-line.tsx`: HistoryLineShown
- `history-tab.tsx`: HistoryTab
- Tests: fold-history.test.ts
