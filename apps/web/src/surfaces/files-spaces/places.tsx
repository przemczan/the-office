import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceProjectSpace, Project } from "@the-office/contracts";
import { GroupedSelect, Icon, PlainMark, usePhone } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries, ROOT_FOLDER } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { ProjectMark } from "../../shell/project-mark.tsx";
import type { MenuGroup } from "../../shell/section-layout.tsx";
import {
  BEING_COPIED_BADGE,
  FILES_SPACE_SELECT,
  FILES_SPACES_GROUP,
  NO_PROJECT_SPACE,
  PROJECT_SPACES_GROUP,
  projectSpaceWhere,
  readOnlyWords,
  STORAGE_KIND_ICONS,
  STORAGE_KIND_WORDS,
  unreachableActionWords,
} from "./files-spaces-words.ts";

// The Places column (spec screens/files-spaces.md, "Places column"), and the select of the same
// places the head shows in its place on a page 1224px wide or less.

/** A Project's Project space, with the Files space it is in. */
interface ProjectPlace {
  readonly filesSpace: FilesSpace;
  readonly projectSpace: FilesSpaceProjectSpace;
}

/** Files spaces by name. */
export function byName(filesSpaces: readonly FilesSpace[]): FilesSpace[] {
  return filesSpaces.toSorted((one, other) => one.name.localeCompare(other.name));
}

function projectPlacesOf(filesSpaces: readonly FilesSpace[]): ProjectPlace[] {
  return filesSpaces
    .flatMap((filesSpace) =>
      filesSpace.projectSpaces.map((projectSpace) => ({ filesSpace, projectSpace })),
    )
    .toSorted((one, other) =>
      one.projectSpace.projectName.localeCompare(other.projectSpace.projectName),
    );
}

/**
 * The place shown: the open Files space, and the Project space the folder or file shown is, or is
 * inside, the deepest one when several are. Read from the folder's or file's own read, shared with
 * the page beside.
 */
export function useShownPlace(filesSpaces: readonly FilesSpace[]): {
  readonly filesSpaceId: string | undefined;
  readonly projectSpace: FilesSpaceProjectSpace | undefined;
} {
  const { filesSpaceId, folderId, fileId } = useParams({ strict: false });
  const { pathname } = useLocation();
  const filesSpace = filesSpaces.find(({ id }) => id === filesSpaceId);
  const onFolder =
    filesSpace !== undefined && fileId === undefined && !/\/(bin|history)$/.test(pathname);
  const folder = useInfiniteQuery({
    ...filesSpaceQueries.folder(filesSpaceId ?? "", folderId ?? ROOT_FOLDER),
    enabled: onFolder && (filesSpace?.projectSpaces.length ?? 0) > 0,
  });
  const file = useQuery({
    ...filesSpaceQueries.entry(filesSpaceId ?? "", fileId ?? ""),
    enabled:
      filesSpace !== undefined && fileId !== undefined && filesSpace.projectSpaces.length > 0,
  });
  const firstPage = folder.data?.pages[0];
  const chain = onFolder
    ? firstPage === undefined
      ? []
      : [...firstPage.ancestors, firstPage.folder]
    : (file.data?.ancestors ?? []);
  const projectSpace = projectSpaceIn(
    filesSpace,
    chain.map(({ id }) => id),
  );
  return { filesSpaceId, projectSpace };
}

/** The deepest Project space among the folders from the root down. */
export function projectSpaceIn(
  filesSpace: FilesSpace | undefined,
  folderIds: readonly string[],
): FilesSpaceProjectSpace | undefined {
  if (filesSpace === undefined) return undefined;
  for (const folderId of folderIds.toReversed()) {
    const projectSpace = filesSpace.projectSpaces.find((space) => space.folderId === folderId);
    if (projectSpace !== undefined) return projectSpace;
  }
  return undefined;
}

function stateMark(filesSpace: FilesSpace): ReactNode {
  if (filesSpace.unreachable !== null) {
    return (
      <PlainMark
        className="files-place-mark danger"
        words={unreachableActionWords(filesSpace.name)}
      >
        <Icon name="circle-alert" size={14} />
      </PlainMark>
    );
  }
  if (filesSpace.copy !== null) {
    return (
      <PlainMark className="files-place-mark info" words={readOnlyWords(filesSpace.name)}>
        <Icon name="info" size={14} />
      </PlainMark>
    );
  }
  return null;
}

/** The Places column's two groups for the section layout: the Files spaces, then the Project spaces. */
export function usePlaceGroups(filesSpaces: readonly FilesSpace[]): MenuGroup[] {
  const projects = useQuery(projectQueries.list());
  const phone = usePhone();
  const shown = useShownPlace(filesSpaces);
  const projectPlaces = projectPlacesOf(filesSpaces);
  // Each Project space's folder path, for the line under its Project.
  const folders = useQueries({
    queries: projectPlaces.map(({ filesSpace, projectSpace }) =>
      filesSpaceQueries.entry(filesSpace.id, projectSpace.folderId),
    ),
  });
  return [
    {
      heading: FILES_SPACES_GROUP,
      sections: byName(filesSpaces).map((filesSpace) => ({
        key: filesSpace.id,
        to: "/files-spaces/$filesSpaceId",
        params: { filesSpaceId: filesSpace.id },
        icon: STORAGE_KIND_ICONS[filesSpace.storage.kind],
        label: filesSpace.name,
        description: phone ? STORAGE_KIND_WORDS[filesSpace.storage.kind] : undefined,
        trailing: stateMark(filesSpace),
        open: shown.filesSpaceId === filesSpace.id && shown.projectSpace === undefined,
      })),
    },
    {
      heading: PROJECT_SPACES_GROUP,
      emptyWords: NO_PROJECT_SPACE,
      sections: projectPlaces.map(({ filesSpace, projectSpace }, index) => ({
        key: `${filesSpace.id}:${projectSpace.projectId}`,
        to: "/files-spaces/$filesSpaceId/folders/$folderId",
        params: { filesSpaceId: filesSpace.id, folderId: projectSpace.folderId },
        leading: (
          <ProjectPlaceMark
            project={projects.data?.find(({ id }) => id === projectSpace.projectId)}
          />
        ),
        label: projectSpace.projectName,
        // Its Files space's name alone until the folder is read.
        description: projectSpaceWhere(filesSpace.name, folders[index]?.data?.entry.path ?? ""),
        open: shown.projectSpace?.folderId === projectSpace.folderId,
      })),
    },
  ];
}

function ProjectPlaceMark({ project }: { readonly project: Project | undefined }): ReactNode {
  return project === undefined ? (
    <Icon name="folder-git-2" size={16} />
  ) : (
    <ProjectMark project={project} namedOnHover={false} />
  );
}

const FILES_SPACE_VALUE = "files-space:";
const PROJECT_SPACE_VALUE = "project-space:";

/** The head's select of the places, standing in for the Places column on a narrow page. */
export function PlaceSelect({
  filesSpaces,
}: {
  readonly filesSpaces: readonly FilesSpace[];
}): ReactNode {
  const navigate = useNavigate();
  const shown = useShownPlace(filesSpaces);
  const value =
    shown.projectSpace !== undefined
      ? `${PROJECT_SPACE_VALUE}${shown.filesSpaceId ?? ""}:${shown.projectSpace.folderId}`
      : `${FILES_SPACE_VALUE}${shown.filesSpaceId ?? ""}`;
  return (
    <div className="files-space-place-select">
      <GroupedSelect
        label={FILES_SPACE_SELECT}
        labelHidden
        value={value}
        groups={[
          {
            label: FILES_SPACES_GROUP,
            options: byName(filesSpaces).map((filesSpace) => ({
              value: `${FILES_SPACE_VALUE}${filesSpace.id}`,
              label: filesSpace.name,
              line: STORAGE_KIND_WORDS[filesSpace.storage.kind],
              ...(filesSpace.copy !== null && { aside: BEING_COPIED_BADGE }),
            })),
          },
          {
            label: PROJECT_SPACES_GROUP,
            options: projectPlacesOf(filesSpaces).map(({ filesSpace, projectSpace }) => ({
              value: `${PROJECT_SPACE_VALUE}${filesSpace.id}:${projectSpace.folderId}`,
              label: projectSpace.projectName,
              line: filesSpace.name,
            })),
          },
        ]}
        onChange={(chosen) => {
          if (chosen.startsWith(FILES_SPACE_VALUE)) {
            void navigate({
              to: "/files-spaces/$filesSpaceId",
              params: { filesSpaceId: chosen.slice(FILES_SPACE_VALUE.length) },
            });
            return;
          }
          const [filesSpaceId = "", folderId = ""] = chosen
            .slice(PROJECT_SPACE_VALUE.length)
            .split(":");
          void navigate({
            to: "/files-spaces/$filesSpaceId/folders/$folderId",
            params: { filesSpaceId, folderId },
          });
        }}
      />
    </div>
  );
}
