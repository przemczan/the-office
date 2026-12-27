export { FilesModule, type FilesModuleOptions } from "./files.module.js";
export { FilesSpaceBin } from "./application/files-space-bin.js";
export { FilesSpaceCopies } from "./application/files-space-copies.js";
export {
  FilesSpaceChangeNotices,
  type FilesSpaceChangeListener,
  type FilesSpaceChangeNotice,
} from "./application/files-space-change-notices.js";
export {
  FilesSpaceLinkSource,
  type FilesSpaceFileCopy,
  type FolderReading,
  type LinkedEntry,
  type LinkedState,
} from "./application/files-space-link-source.js";
export type { FilesSpaceAddress } from "./domain/files-space-link-state.js";
export type { AttachmentContents, AttachmentFileFound } from "./ports/attachment-contents.js";
export type { ReadFilesSetting, RoleAuthorities } from "./ports/role-authorities.js";
export {
  FilesSpaceBriefs,
  type BriefedFilesSpace,
  type BriefedWorkPlace,
  type FilesSpacesBriefed,
} from "./application/files-space-briefs.js";
export { FilesSpaceIndex, type FolderPage } from "./application/files-space-index.js";
export {
  FilesSpaceLinkedFrom,
  type LinkedFrom,
  type LinkedFromFiller,
  type LinkPlace,
  type PlaceLinking,
} from "./application/files-space-linked-from.js";
export { FilesSpaceOfficeSettings } from "./application/files-space-office-settings.js";
export { FilesSpaceSearch, type FilesSpaceSearchHit } from "./application/files-space-search.js";
export { FilesSpaces, type NewFilesSpaceGiven } from "./application/files-spaces.js";
export { ProjectSpaces, type ProjectSpaceChoice } from "./application/project-spaces.js";
export type { WorkOfThread } from "./ports/work-places.js";
export type { ProjectSpaceShown, ProjectSpaceState } from "./domain/project-space.js";
export type { FilesSpace, Unreachable } from "./domain/files-space.js";
export {
  FilesSpaceAdded,
  FilesSpaceBecameUnreachable,
  FilesSpaceFolderChanged,
  FilesSpaceReachableAgain,
  FilesSpaceRefusedAsFull,
  FilesSpaceRemoved,
  FilesSpaceRescanned,
  FilesSpaceSettingsChanged,
  FilesSpaceEntryMoved,
  FilesSpaceWriteSucceeded,
  ToolsFolderSet,
  type MadeBy,
} from "./domain/files-space-events.js";
export { FilesSpaceCredentialMasks } from "./application/files-space-credential-masks.js";
export {
  FilesSpacesHealthReadings,
  type FilesSpaceHealthReading,
} from "./application/files-spaces-health-readings.js";
export { KeptFolderHolders, type KeptFolderHolder } from "./application/kept-folder-holders.js";
export {
  KeptFolders,
  type KeptFolderMove,
  type KeptFolderRename,
} from "./application/kept-folders.js";
export {
  ToolsFolder,
  type ToolsFolderChoice,
  type ToolsFolderShown,
} from "./application/tools-folder.js";
export {
  KeptFolderGone,
  type FilesSpacePath,
  type KeptEntriesPage,
  type KeptEntry,
  type KeptFileRead,
  type KeptFolder,
  type KeptFolderMoved,
  type KeptFolderSize,
  type LeftBehind,
} from "./domain/kept-folder.js";
export {
  FilesSpaceBeingCopied,
  FilesSpaceChangedSinceRead,
  FilesSpaceFileInTheWay,
  FilesSpaceFileTooLarge,
  FilesSpaceFull,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
  KeptPathRefused,
  KeptReadTooLong,
} from "./domain/files-space-refused.js";
export { FilesSpaceStorageFailure } from "./domain/files-space-storage-failure.js";
