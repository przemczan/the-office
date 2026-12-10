import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceProjectSpace, Project } from "@the-office/contracts";
import { GroupedSelect, Icon, PlainMark } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries, ROOT_FOLDER } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { ProjectMark } from "../../shell/project-mark.tsx";
import {
  BEING_COPIED_BADGE,
  FILES_SPACE_SELECT,
  FILES_SPACES_GROUP,
  NO_PROJECT_SPACE,
  OPEN_IN_SETTINGS,
  PLACES_NAV,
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
        className="files-places-mark danger"
        words={unreachableActionWords(filesSpace.name)}
      >
        <Icon name="circle-alert" size={14} />
      </PlainMark>
    );
  }
  if (filesSpace.copy !== null) {
    return (
      <PlainMark className="files-places-mark info" words={readOnlyWords(filesSpace.name)}>
        <Icon name="info" size={14} />
      </PlainMark>
    );
  }
  return null;
}

export function PlacesColumn({
  filesSpaces,
}: {
  readonly filesSpaces: readonly FilesSpace[];
}): ReactNode {
  const projects = useQuery(projectQueries.list());
  const shown = useShownPlace(filesSpaces);
  const projectPlaces = projectPlacesOf(filesSpaces);
  return (
    <nav className="files-places" aria-label={PLACES_NAV}>
      <div className="files-places-heading">{FILES_SPACES_GROUP}</div>
      {byName(filesSpaces).map((filesSpace) => {
        const on = shown.filesSpaceId === filesSpace.id && shown.projectSpace === undefined;
        return (
          <Link
            key={filesSpace.id}
            className={on ? "files-places-row on" : "files-places-row"}
            to="/files-spaces/$filesSpaceId"
            params={{ filesSpaceId: filesSpace.id }}
            aria-current={on ? "page" : undefined}
            activeOptions={{ exact: true }}
            activeProps={{}}
          >
            <Icon name={STORAGE_KIND_ICONS[filesSpace.storage.kind]} size={16} />
            <span className="files-places-words">
              <span className="files-places-name">{filesSpace.name}</span>
              <span className="files-places-line phone-only">
                {STORAGE_KIND_WORDS[filesSpace.storage.kind]}
              </span>
            </span>
            {stateMark(filesSpace)}
            <span className="files-places-chevron" aria-hidden>
              <Icon name="chevron-right" size={18} />
            </span>
          </Link>
        );
      })}
      <div className="files-places-heading">{PROJECT_SPACES_GROUP}</div>
      {projectPlaces.length === 0 ? (
        <p className="files-places-none">{NO_PROJECT_SPACE}</p>
      ) : (
        projectPlaces.map((place) => (
          <ProjectPlaceRow
            key={`${place.filesSpace.id}:${place.projectSpace.projectId}`}
            place={place}
            project={projects.data?.find(({ id }) => id === place.projectSpace.projectId)}
            on={shown.projectSpace?.folderId === place.projectSpace.folderId}
          />
        ))
      )}
      <div className="files-places-foot">
        <Link className="files-places-row" to="/settings/files-spaces">
          <Icon name="settings" size={16} />
          <span className="files-places-words">
            <span className="files-places-name">{OPEN_IN_SETTINGS}</span>
          </span>
          <span className="files-places-chevron" aria-hidden>
            <Icon name="chevron-right" size={18} />
          </span>
        </Link>
      </div>
    </nav>
  );
}

function ProjectPlaceRow({
  place,
  project,
  on,
}: {
  readonly place: ProjectPlace;
  readonly project: Project | undefined;
  readonly on: boolean;
}): ReactNode {
  const { filesSpace, projectSpace } = place;
  // The folder's path, for the line under the Project; its Files space's name until read.
  const folder = useQuery(filesSpaceQueries.entry(filesSpace.id, projectSpace.folderId));
  return (
    <Link
      className={on ? "files-places-row two on" : "files-places-row two"}
      to="/files-spaces/$filesSpaceId/folders/$folderId"
      params={{ filesSpaceId: filesSpace.id, folderId: projectSpace.folderId }}
      aria-current={on ? "page" : undefined}
      activeProps={{}}
    >
      {project === undefined ? (
        <Icon name="folder-git-2" size={16} />
      ) : (
        <ProjectMark project={project} namedOnHover={false} />
      )}
      <span className="files-places-words">
        <span className="files-places-name">{projectSpace.projectName}</span>
        <span className="files-places-line">
          {projectSpaceWhere(filesSpace.name, folder.data?.entry.path ?? "")}
        </span>
      </span>
      <span className="files-places-chevron" aria-hidden>
        <Icon name="chevron-right" size={18} />
      </span>
    </Link>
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
