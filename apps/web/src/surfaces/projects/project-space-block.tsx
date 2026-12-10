import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type {
  FilesSpace,
  Project,
  ProjectSpace,
  ProjectSpaceChoice,
  ProjectSpaceSetting,
} from "@the-office/contracts";
import { Button, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { filesSpaceQueries, setProjectSpace, tryConnectionAgain } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { FilesSpacePicker } from "../../shell/files-space-picker/files-space-picker.tsx";
import { filesSpaceWhereWords } from "../../shell/files-spaces/files-space-link-words.ts";
import { STORAGE_KIND_ICONS } from "../../shell/files-spaces/files-space-words.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { ProjectBlock } from "./project-block.tsx";

const TITLE = "Project space";
const SET_PROJECT_SPACE = "Set Project space";
const OPEN_IN_FILES_SPACES = "Open in Files spaces";
const CHANGE = "Change";
const UNSET = "Unset";
const UNSET_TITLE = "Unset the Project space?";
const TRY_AGAIN = "Try again";
const NO_FILES_SPACE = "No Files space yet. Add one in Settings › Files spaces first.";
const OPEN_SETTINGS = "Open Settings › Files spaces";

const STATE_WORDS: Readonly<Record<ProjectSpace["state"], string>> = {
  there: "Reachable",
  unreachable: "Unreachable",
  "in-the-bin": "In the bin",
  gone: "Gone",
};

function noneSetWords(projectName: string): string {
  return `No Project space yet. Set one so The Office and Agents keep ${projectName}'s own files there first.`;
}

function setToast(projectName: string, filesSpaceName: string, path: string): string {
  return `${projectName}'s Project space is ${filesSpaceWhereWords(filesSpaceName, path)} now.`;
}

function unsetToast(projectName: string): string {
  return `${projectName}'s Project space is unset.`;
}

function unsetWords(folderName: string, filesSpaceName: string): string {
  return `${folderName} and its files stay in ${filesSpaceName} as an ordinary folder. Agents' work no longer writes there without asking.`;
}

/** The folder's name as the window names it: its last part, its Files space's name for the root. */
function folderNameOf(projectSpace: ProjectSpace): string {
  if (projectSpace.path === null) return "The folder";
  if (projectSpace.path === "") return projectSpace.filesSpaceName;
  return projectSpace.path.split("/").at(-1) ?? projectSpace.path;
}

/** Why the folder can't be opened in Files spaces, or undefined when it can. */
function notOpenWhy(projectSpace: ProjectSpace): string | undefined {
  switch (projectSpace.state) {
    case "in-the-bin":
      return `${folderNameOf(projectSpace)} is in the bin of ${projectSpace.filesSpaceName}.`;
    case "gone":
      return `${folderNameOf(projectSpace)} is gone from ${projectSpace.filesSpaceName}.`;
    default:
      return undefined;
  }
}

/**
 * The Project space section (spec screens/project-page.md, "Project space"): the one folder of a
 * Files space where the Project's own files are looked for and written first, set and changed in the
 * Files space picker. No web event follows a Project's Project space, so a change reads the
 * Projects again itself.
 */
export function ProjectSpaceBlock({ project }: { readonly project: Project }): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const navigate = useNavigate();
  const filesSpaces = useQuery(filesSpaceQueries.list());
  const [picking, setPicking] = useState(false);
  const [unsetting, setUnsetting] = useState(false);
  const projectSpace = project.projectSpace;
  const filesSpace = filesSpaces.data?.find(({ id }) => id === projectSpace?.filesSpaceId);

  const readAgain = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: projectQueries.list().queryKey }),
      queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey }),
    ]);
  };
  const set = async (choice: ProjectSpaceChoice): Promise<ProjectSpaceSetting> => {
    const saved = await setProjectSpace(project.id, choice);
    void readAgain();
    if (saved.projectSpace !== null) {
      showToast(
        setToast(project.name, saved.projectSpace.filesSpaceName, saved.projectSpace.path ?? ""),
      );
    }
    return saved;
  };
  const unset = useMutation({
    mutationFn: () => setProjectSpace(project.id, null),
    onSuccess: () => {
      void readAgain();
      setUnsetting(false);
      showToast(unsetToast(project.name));
    },
  });
  const trying = useMutation({
    mutationFn: (filesSpaceId: string) => tryConnectionAgain(filesSpaceId),
    onSuccess: () => readAgain(),
  });

  const picker = picking && (
    <FilesSpacePicker
      use={{
        kind: "set-project-space",
        projectId: project.id,
        projectName: project.name,
        startAt: startOf(projectSpace),
        onSet: set,
      }}
      onClose={() => setPicking(false)}
    />
  );

  if (projectSpace === null) {
    const none = filesSpaces.data !== undefined && filesSpaces.data.length === 0;
    return (
      <ProjectBlock icon="folder" title={TITLE}>
        {none ? (
          <p className="project-block-text">
            {NO_FILES_SPACE}{" "}
            <Link to="/settings/files-spaces" className="project-block-link">
              {OPEN_SETTINGS}
            </Link>
          </p>
        ) : (
          <>
            <p className="project-block-text">{noneSetWords(project.name)}</p>
            <div className="project-row">
              <Button
                variant="primary"
                disabled={filesSpaces.data === undefined}
                onClick={() => setPicking(true)}
              >
                {SET_PROJECT_SPACE}
              </Button>
            </div>
          </>
        )}
        {filesSpaces.error && (
          <RefusalAlert title="The Files spaces can't be read" error={filesSpaces.error} />
        )}
        {picker}
      </ProjectBlock>
    );
  }

  const notOpen = notOpenWhy(projectSpace);
  return (
    <ProjectBlock icon="folder" title={TITLE}>
      <div className="project-setting" role="group" aria-label="Files space">
        <div className="project-setting-words">
          <span className="project-setting-name">Files space</span>
        </div>
        <div className="project-setting-control inline">
          <span className="project-setting-name">
            {filesSpace !== undefined && (
              <Icon name={STORAGE_KIND_ICONS[filesSpace.storage.kind]} size={15} />
            )}
            {projectSpace.filesSpaceName}
          </span>
        </div>
      </div>
      <div className="project-setting" role="group" aria-label="Folder">
        <div className="project-setting-words">
          <span className="project-setting-name">Folder</span>
        </div>
        <div className="project-setting-control inline">
          <span className="project-path">{folderPathWords(projectSpace)}</span>
        </div>
      </div>
      <StateRow
        projectSpace={projectSpace}
        filesSpace={filesSpace}
        trying={trying.isPending}
        onTryAgain={() => trying.mutate(projectSpace.filesSpaceId)}
      />
      {trying.error && <RefusalAlert title="It is still unreachable" error={trying.error} />}
      <div className="project-row">
        <Button
          variant="primary"
          iconLeft={<Icon name="folder-open" size={14} />}
          disabled={notOpen !== undefined}
          title={notOpen}
          onClick={() => {
            const filesSpaceId = projectSpace.filesSpaceId;
            if (projectSpace.path === "") {
              void navigate({ to: "/files-spaces/$filesSpaceId", params: { filesSpaceId } });
            } else {
              void navigate({
                to: "/files-spaces/$filesSpaceId/folders/$folderId",
                params: { filesSpaceId, folderId: projectSpace.folderId },
              });
            }
          }}
        >
          {OPEN_IN_FILES_SPACES}
        </Button>
        <Button variant="secondary" onClick={() => setPicking(true)}>
          {CHANGE}
        </Button>
        <Button variant="secondary" onClick={() => setUnsetting(true)}>
          {UNSET}
        </Button>
      </div>
      {picker}
      {unsetting && (
        <Dialog
          size="small"
          title={UNSET_TITLE}
          onClose={() => {
            unset.reset();
            setUnsetting(false);
          }}
          actions={
            <Button variant="danger" loading={unset.isPending} onClick={() => unset.mutate()}>
              {UNSET}
            </Button>
          }
        >
          <div className="dialog-stack">
            {unset.error && (
              <RefusalAlert title="The Project space wasn't unset" error={unset.error} />
            )}
            <p className="dialog-text">
              {unsetWords(folderNameOf(projectSpace), projectSpace.filesSpaceName)}
            </p>
          </div>
        </Dialog>
      )}
    </ProjectBlock>
  );
}

/** The State row: Reachable, or Unreachable with the storage's error and Try again. */
function StateRow({
  projectSpace,
  filesSpace,
  trying,
  onTryAgain,
}: {
  readonly projectSpace: ProjectSpace;
  readonly filesSpace: FilesSpace | undefined;
  readonly trying: boolean;
  readonly onTryAgain: () => void;
}): ReactNode {
  const unreachable = projectSpace.state === "unreachable";
  const error = filesSpace?.unreachable?.error;
  return (
    <div className="project-setting" role="group" aria-label="State">
      <div className="project-setting-words">
        <span className="project-setting-name">State</span>
        {unreachable && error !== undefined && (
          <span className="project-setting-line">{error}</span>
        )}
      </div>
      <div className="project-setting-control inline">
        <span className={unreachable ? "project-block-error" : undefined}>
          {STATE_WORDS[projectSpace.state]}
        </span>
        {unreachable && (
          <Button size="sm" variant="secondary" loading={trying} onClick={onTryAgain}>
            {TRY_AGAIN}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The folder's path from its Files space's root; "/" for the root itself. */
function folderPathWords(projectSpace: ProjectSpace): string {
  if (projectSpace.path === null) return "Not known";
  return `/${projectSpace.path}`;
}

/** Where the picker starts on Change: the folder set, while it is there to open. */
function startOf(
  projectSpace: ProjectSpace | null,
): { readonly filesSpaceId: string; readonly folderId: string | null } | undefined {
  if (projectSpace === null || notOpenWhy(projectSpace) !== undefined) return undefined;
  return {
    filesSpaceId: projectSpace.filesSpaceId,
    folderId: projectSpace.path === "" ? null : projectSpace.folderId,
  };
}
