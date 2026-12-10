import type { FilesSpace, Project } from "@the-office/contracts";
import { Icon, PlainMark } from "@the-office/ui";
import type { ReactNode } from "react";
import { STORAGE_KIND_ICONS } from "../files-spaces/files-space-words.ts";
import { ProjectMark } from "../project-mark.tsx";
import {
  beingCopiedWords,
  FILES_SPACES_GROUP,
  FOR_THIS_WORK_GROUP,
  PLACES,
  PROJECT_SPACES_GROUP,
  unreachableWords,
} from "./files-space-picker-words.ts";
import type { PickerPlace, ProjectSpacePlace } from "./picker-start.ts";

/**
 * The Places list (spec screens/files-space-picker.md, "Places list"): For this work, then every
 * Project space when the use shows them, then the Files spaces; the place shown is tinted.
 */
export function PlacesList({
  filesSpaces,
  forThisWork,
  projectSpaces,
  projects,
  shown,
  ancestorIds,
  shownFolderId,
  phone,
  onOpen,
}: {
  readonly filesSpaces: readonly FilesSpace[];
  readonly forThisWork: readonly ProjectSpacePlace[];
  /** Every Project space set, or none where the use doesn't show them. */
  readonly projectSpaces: readonly ProjectSpacePlace[];
  readonly projects: readonly Project[] | undefined;
  readonly shown: PickerPlace;
  readonly ancestorIds: readonly string[];
  readonly shownFolderId: string | undefined;
  readonly phone: boolean;
  readonly onOpen: (place: PickerPlace) => void;
}): ReactNode {
  // While the folder shown is a Project space or inside one, its Project's row is tinted instead.
  const holdsShown = ({ filesSpace, folderId }: ProjectSpacePlace): boolean =>
    filesSpace.id === shown.filesSpaceId &&
    (folderId === shownFolderId || folderId === shown.folderId || ancestorIds.includes(folderId));
  const tinted =
    forThisWork.find(holdsShown) ?? projectSpaces.find(holdsShown) ?? shown.filesSpaceId;
  const spaceRows = (spaces: readonly ProjectSpacePlace[], group: string): ReactNode =>
    spaces.length > 0 && (
      <>
        <h3 className="files-space-picker-group">{group}</h3>
        <ul>
          {spaces.map((space) => {
            const project = projects?.find(({ id }) => id === space.projectId);
            const on = space === tinted;
            return (
              <li
                key={`${space.projectId}-${space.folderId}`}
                className={`files-space-picker-place${on ? " on" : ""}`}
              >
                <button
                  type="button"
                  aria-current={on ? "location" : undefined}
                  onClick={() =>
                    onOpen({ filesSpaceId: space.filesSpace.id, folderId: space.folderId })
                  }
                >
                  {project ? (
                    <ProjectMark project={project} namedOnHover={false} />
                  ) : (
                    <Icon name="folder" size={16} />
                  )}
                  <span className="files-space-picker-place-words">
                    <span className="files-space-picker-place-name">{space.projectName}</span>
                    <span className="files-space-picker-place-line">{space.filesSpace.name}</span>
                  </span>
                  {phone && <Icon name="chevron-right" size={16} />}
                </button>
              </li>
            );
          })}
        </ul>
      </>
    );
  return (
    <nav className="files-space-picker-places" aria-label={PLACES}>
      {spaceRows(forThisWork, FOR_THIS_WORK_GROUP)}
      {spaceRows(projectSpaces, PROJECT_SPACES_GROUP)}
      <h3 className="files-space-picker-group">{FILES_SPACES_GROUP}</h3>
      <ul>
        {filesSpaces.map((filesSpace) => {
          const on = tinted === filesSpace.id;
          return (
            <li key={filesSpace.id} className={`files-space-picker-place${on ? " on" : ""}`}>
              <button
                type="button"
                aria-current={on ? "location" : undefined}
                onClick={() => onOpen({ filesSpaceId: filesSpace.id, folderId: null })}
              >
                <Icon name={STORAGE_KIND_ICONS[filesSpace.storage.kind]} size={16} />
                <span className="files-space-picker-place-words">
                  <span className="files-space-picker-place-name">{filesSpace.name}</span>
                </span>
                {phone && <Icon name="chevron-right" size={16} />}
              </button>
              {filesSpace.unreachable !== null ? (
                <PlainMark words={unreachableWords(filesSpace.name)} className="danger">
                  <Icon name="circle-alert" size={14} />
                </PlainMark>
              ) : (
                filesSpace.copy !== null && (
                  <PlainMark words={beingCopiedWords(filesSpace.name)} className="info">
                    <Icon name="info" size={14} />
                  </PlainMark>
                )
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
