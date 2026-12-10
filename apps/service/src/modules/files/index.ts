export { FilesModule, type FilesModuleOptions } from "./files.module.js";
export { FilesSpaceBin } from "./application/files-space-bin.js";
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
  FilesSpaceRemoved,
  FilesSpaceRescanned,
  FilesSpaceSettingsChanged,
  type MadeBy,
} from "./domain/files-space-events.js";
