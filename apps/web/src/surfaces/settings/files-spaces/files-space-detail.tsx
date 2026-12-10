import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceStorageChangeFiles } from "@the-office/contracts";
import { Badge, Button, Card, Icon, Tooltip } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  changeFilesSpaceStorage,
  filesSpaceQueries,
  renameFilesSpace,
  rescan,
  tryConnectionAgain,
} from "../../../api/files.ts";
import { projectQueries } from "../../../api/projects.ts";
import { STORAGE_KIND_ICONS } from "../../../shell/files-spaces/files-space-words.ts";
import { ProjectMark } from "../../../shell/project-mark.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { SettingsCardTitle } from "../settings-card-parts.tsx";
import { CopyCard } from "./copy-card.tsx";
import { ChangeStorageDialog, RemoveFilesSpaceDialog } from "./files-space-dialogs.tsx";
import {
  asksWhatHappensToTheFiles,
  refusalTitleOf,
  savedSteps,
  saveStepsOf,
  savedWords,
  type FilesSpaceSaveOutcome,
  type FilesSpaceSaveStep,
} from "./files-space-save.ts";
import {
  draftChanged,
  draftOf,
  draftProblems,
  STORAGE_KIND_WORDS,
  type FilesSpaceDraft,
} from "./files-space-storage-draft.ts";
import {
  CHECKING_THE_STORAGE,
  NO_PROJECT_SPACE_HERE,
  OPEN_IN_FILES_SPACES,
  reachableWords,
  readOnlyWhileCopiedWords,
  UNREACHABLE,
} from "./files-space-words.ts";
import { StorageFields } from "./storage-fields.tsx";

/**
 * An open Files space in Settings (spec screens/settings.md, "Files spaces"): its head and state
 * line, its copy while one runs, its Storage card and the Project spaces set in it.
 */
export function FilesSpaceDetail({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const [removing, setRemoving] = useState(false);
  const copying = filesSpace.copy !== null;
  return (
    <>
      <FilesSpaceHead filesSpace={filesSpace} remove={() => setRemoving(true)} />
      <CopyCard filesSpace={filesSpace} />
      <StorageCard filesSpace={filesSpace} copying={copying} />
      <ProjectSpacesCard filesSpace={filesSpace} />
      {removing && (
        <RemoveFilesSpaceDialog filesSpace={filesSpace} onClose={() => setRemoving(false)} />
      )}
    </>
  );
}

function useTakeAnswered(): (answered: FilesSpace) => Promise<void> {
  const queryClient = useQueryClient();
  return async (answered) => {
    queryClient.setQueryData(filesSpaceQueries.one(answered.id).queryKey, answered);
    await queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey });
  };
}

function FilesSpaceHead({
  filesSpace,
  remove,
}: {
  readonly filesSpace: FilesSpace;
  readonly remove: () => void;
}): ReactNode {
  const takeAnswered = useTakeAnswered();
  const showToast = useToast();
  const rescanning = useMutation({
    mutationFn: () => rescan(filesSpace.id),
    onSuccess: async (answered) => {
      await takeAnswered(answered);
      showToast(`${answered.name} was rescanned.`);
    },
  });
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(filesSpace.id),
    onSuccess: takeAnswered,
  });
  const copying = filesSpace.copy !== null;
  const { kind } = filesSpace.storage;
  return (
    <>
      <header className="files-space-head">
        <span className="files-space-head-icon" aria-hidden>
          <Icon name={STORAGE_KIND_ICONS[kind]} size={18} />
        </span>
        <h2 className="files-space-head-name">{filesSpace.name}</h2>
        <Badge size="sm">{STORAGE_KIND_WORDS[kind]}</Badge>
        <span className="files-space-head-actions">
          <Tooltip content={OPEN_IN_FILES_SPACES}>
            <Link
              className="link-icon-button"
              to="/files-spaces/$filesSpaceId"
              params={{ filesSpaceId: filesSpace.id }}
              aria-label={OPEN_IN_FILES_SPACES}
            >
              <Icon name="arrow-up-right" size={16} />
            </Link>
          </Tooltip>
          <Button
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={15} />}
            loading={rescanning.isPending}
            onClick={() => rescanning.mutate()}
          >
            Rescan
          </Button>
          <Button
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={15} />}
            disabled={copying}
            title={copying ? readOnlyWhileCopiedWords(filesSpace.name) : undefined}
            onClick={remove}
          >
            Remove
          </Button>
        </span>
      </header>
      {filesSpace.unreachable === null ? (
        <p className="files-space-state">
          <span className="files-space-state-dot" aria-hidden />
          {reachableWords(filesSpace.lastAnsweredAt)}
        </p>
      ) : (
        <p className="files-space-state unreachable" role="alert">
          <span className="files-space-state-dot" aria-hidden />
          <strong>{UNREACHABLE}</strong>
          <span className="files-space-state-error">{filesSpace.unreachable.error}</span>
          <Button
            variant="secondary"
            size="sm"
            loading={trying.isPending}
            onClick={() => trying.mutate()}
          >
            Try again
          </Button>
        </p>
      )}
      {rescanning.error && (
        <RefusalAlert title={`${filesSpace.name} wasn't rescanned`} error={rescanning.error} />
      )}
      {trying.error && (
        <RefusalAlert title={`${filesSpace.name} is still unreachable`} error={trying.error} />
      )}
    </>
  );
}

/**
 * The Storage card of a saved Files space: its draft, rebased on each read while the user hasn't
 * changed it; a changed place or root folder asks what happens to the files before it is sent.
 */
function StorageCard({
  filesSpace,
  copying,
}: {
  readonly filesSpace: FilesSpace;
  readonly copying: boolean;
}): ReactNode {
  const [form, setForm] = useState(() => ({ base: filesSpace, draft: draftOf(filesSpace) }));
  // Each Discard and Save starts the credential fields again, folded to "Set".
  const [generation, setGeneration] = useState(0);
  if (form.base !== filesSpace) {
    setForm({
      base: filesSpace,
      draft: draftChanged(form.draft, form.base) ? form.draft : draftOf(filesSpace),
    });
  }
  const { draft } = form;
  const setDraft = (next: FilesSpaceDraft): void => setForm({ base: filesSpace, draft: next });
  const restart = (next: FilesSpace): void => {
    setForm({ base: next, draft: draftOf(next) });
    setGeneration((at) => at + 1);
  };
  const [askingFiles, setAskingFiles] = useState(false);
  const takeAnswered = useTakeAnswered();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: (steps: readonly FilesSpaceSaveStep[]) =>
      savedSteps(steps, (step) =>
        step.kind === "rename"
          ? renameFilesSpace(filesSpace.id, step.name)
          : changeFilesSpaceStorage(filesSpace.id, step.change),
      ),
    onSuccess: async ({ saved, refused }: FilesSpaceSaveOutcome, steps) => {
      setAskingFiles(false);
      if (saved !== undefined) await takeAnswered(saved);
      if (refused !== undefined) return;
      if (saved !== undefined) {
        restart(saved);
        showToast(savedWords(steps, saved));
      }
    },
  });
  const changed = draftChanged(draft, filesSpace);
  const problems = draftProblems(draft, filesSpace);
  const refused = saving.data?.refused;
  const checking =
    saving.isPending && (saving.variables ?? []).some((step) => step.kind === "storage");
  const save = (files?: FilesSpaceStorageChangeFiles): void => {
    const steps = saveStepsOf(draft, filesSpace, files);
    if (steps !== undefined) saving.mutate(steps);
  };
  return (
    <Card title={<SettingsCardTitle icon="hard-drive">Storage</SettingsCardTitle>}>
      <div className="files-space-storage">
        <StorageFields
          key={generation}
          draft={draft}
          saved={filesSpace}
          change={setDraft}
          disabled={copying}
        />
        {refused && <RefusalAlert title={refusalTitleOf(refused.step)} error={refused.error} />}
        <div className="settings-actions">
          <span className="settings-actions-state" role="status">
            {checking
              ? CHECKING_THE_STORAGE
              : copying
                ? readOnlyWhileCopiedWords(filesSpace.name)
                : changed && problems.length > 0
                  ? problems[0]
                  : changed
                    ? "Unsaved changes"
                    : ""}
          </span>
          <Button
            variant="secondary"
            disabled={!changed || saving.isPending}
            onClick={() => {
              restart(filesSpace);
              saving.reset();
            }}
          >
            Discard
          </Button>
          <Button
            loading={saving.isPending && !askingFiles}
            disabled={copying || !changed || problems.length > 0}
            title={copying ? readOnlyWhileCopiedWords(filesSpace.name) : problems[0]}
            onClick={() =>
              asksWhatHappensToTheFiles(draft, filesSpace) ? setAskingFiles(true) : save()
            }
          >
            Save
          </Button>
        </div>
      </div>
      {askingFiles && (
        <ChangeStorageDialog
          filesSpace={filesSpace}
          changing={saving.isPending}
          change={save}
          onClose={() => setAskingFiles(false)}
        />
      )}
    </Card>
  );
}

/** "Project spaces here": each Project whose Project space is a folder of this Files space. */
function ProjectSpacesCard({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const projects = useQuery(projectQueries.list());
  const rows = filesSpace.projectSpaces.toSorted((one, other) =>
    one.projectName.localeCompare(other.projectName),
  );
  return (
    <Card title={<SettingsCardTitle icon="folder-git-2">Project spaces here</SettingsCardTitle>}>
      {rows.length === 0 ? (
        <p className="settings-note">{NO_PROJECT_SPACE_HERE}</p>
      ) : (
        <ul className="files-space-project-spaces">
          {rows.map((row) => {
            const project = projects.data?.find(({ id }) => id === row.projectId);
            const path = project?.projectSpace?.path;
            return (
              <li key={row.projectId} className="files-space-project-space">
                {project ? (
                  <ProjectMark project={project} namedOnHover={false} />
                ) : (
                  <Icon name="folder-git-2" size={16} />
                )}
                <Link to="/projects/$projectId/project-space" params={{ projectId: row.projectId }}>
                  {row.projectName}
                </Link>
                {path !== undefined && path !== null && <code>/{path}</code>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
