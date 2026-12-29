import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project, ProjectSharedCache, SharedCacheSetting } from "@the-office/contracts";
import { Alert, Button, Dialog, Icon, Select, Textarea } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  changeSharedCache,
  clearSharedCache,
  fillSharedCache,
  sharedCacheQuery,
} from "../../api/shared-caches.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { CommandsBeforeField } from "./commands-before-field.tsx";
import { ProjectBlock } from "./project-block.tsx";
import {
  contentsWords,
  filesFrom,
  fillWords,
  NO_FILL_COMMAND,
  SHARED_CACHE_LABEL,
} from "./shared-cache-words.ts";
import { notACommandWords } from "./test-target-words.ts";

/**
 * The Project's Shared cache (spec §5.5, "The Shared cache"): how it is filled from the base
 * branch, what it holds and since when, its fill, Fill now and Clear.
 */
export function SharedCacheBlock({ project }: { readonly project: Project }): ReactNode {
  const sharedCache = useQuery(sharedCacheQuery(project.id));
  const data = sharedCache.data;
  return (
    <ProjectBlock icon="database" title="Shared cache">
      <p className="project-block-text">
        What the Project&apos;s tools download, filled from {project.baseBranch} alone. Each new
        Task, Experiment and Action run starts with its own copy of it, in the volumes of the
        Project&apos;s compose file labelled <code>{SHARED_CACHE_LABEL}</code>.
      </p>
      {sharedCache.error && (
        <RefusalAlert title="The Shared cache wasn't read" error={sharedCache.error} />
      )}
      {/* Starts again from the saved setting whenever it changes, by this page's Save or elsewhere. */}
      {data && (
        <SharedCacheEditor
          key={JSON.stringify(data.setting)}
          project={project}
          sharedCache={data}
        />
      )}
    </ProjectBlock>
  );
}

interface SettingDraft {
  /** Empty for none. */
  readonly commandKey: string;
  readonly commandsBefore: readonly string[];
  /** One per line, as typed. */
  readonly files: string;
}

function draftOf({ commandKey, commandsBefore, files }: SharedCacheSetting): SettingDraft {
  return { commandKey: commandKey ?? "", commandsBefore, files: files.join("\n") };
}

function settingOf({ commandKey, commandsBefore, files }: SettingDraft): SharedCacheSetting {
  return {
    commandKey: commandKey === "" ? null : commandKey,
    commandsBefore: [...commandsBefore],
    files: filesFrom(files),
  };
}

function SharedCacheEditor({
  project,
  sharedCache,
}: {
  readonly project: Project;
  readonly sharedCache: ProjectSharedCache;
}): ReactNode {
  const { setting } = sharedCache;
  const [draft, setDraft] = useState(() => draftOf(setting));
  const queryClient = useQueryClient();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: (edited: SharedCacheSetting) => changeSharedCache(project.id, edited),
    onSuccess: async (saved) => {
      showToast("Shared cache saved.");
      // The answer may equal the setting held, which keeps this editor: start it again here.
      setDraft(draftOf(saved));
      await queryClient.invalidateQueries({ queryKey: sharedCacheQuery(project.id).queryKey });
    },
  });
  const changed = JSON.stringify(settingOf(draft)) !== JSON.stringify(settingOf(draftOf(setting)));
  const change = (fields: Partial<SettingDraft>): void => setDraft({ ...draft, ...fields });
  const listed =
    draft.commandKey === "" || project.commands.some(({ key }) => key === draft.commandKey);
  return (
    <>
      <form
        className="environment-editor"
        aria-label="How the Shared cache is filled"
        onSubmit={(event) => {
          event.preventDefault();
          saving.mutate(settingOf(draft));
        }}
      >
        <Select
          label="Command that fills it"
          hint="Run on the base branch. Choose one that really downloads what the checks need, even when nothing changed."
          size="sm"
          disabled={saving.isPending}
          options={[
            { value: "", label: NO_FILL_COMMAND },
            // One the Project no longer has stays shown, so the select says what was chosen.
            ...(listed ? [] : [{ value: draft.commandKey, label: draft.commandKey }]),
            ...project.commands.map(({ key, name }) => ({ value: key, label: `${key} · ${name}` })),
          ]}
          value={draft.commandKey}
          onChange={(commandKey) => change({ commandKey })}
        />
        {!listed && (
          <span className="test-target-warning">
            <Icon name="triangle-alert" size={13} />
            {notACommandWords(draft.commandKey)}
          </span>
        )}
        <CommandsBeforeField
          project={project}
          label="Commands before it"
          hint="Run in the checkout before the command, in this order."
          commandsBefore={draft.commandsBefore}
          change={(commandsBefore) => change({ commandsBefore })}
        />
        <Textarea
          label="Files that start a fill"
          hint="Files and folders in the repository, one per line. A change of one, or of .devcontainer/, on the base branch starts a fill. With none, it is filled only by Fill now."
          placeholder="gradle/libs.versions.toml"
          rows={3}
          value={draft.files}
          onChange={(event) => change({ files: event.target.value })}
          disabled={saving.isPending}
          style={{ fontFamily: "var(--font-mono)" }}
        />
        {saving.error && <RefusalAlert title="It wasn't saved" error={saving.error} />}
        <div className="project-row">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={saving.isPending}
            disabled={!changed}
            title={changed ? undefined : "Change how it is filled to save."}
          >
            Save
          </Button>
          {changed && (
            <Button
              variant="secondary"
              size="sm"
              disabled={saving.isPending}
              onClick={() => {
                saving.reset();
                setDraft(draftOf(setting));
              }}
            >
              Undo changes
            </Button>
          )}
        </div>
      </form>
      <SharedCacheNow project={project} sharedCache={sharedCache} unsaved={changed} />
    </>
  );
}

/** What it holds now and its fill, with Fill now and Clear. */
function SharedCacheNow({
  project,
  sharedCache,
  unsaved,
}: {
  readonly project: Project;
  readonly sharedCache: ProjectSharedCache;
  /** Whether the setting above differs from the saved one, which a fill uses. */
  readonly unsaved: boolean;
}): ReactNode {
  const { contents, fill, lastFailure } = sharedCache;
  const [clearing, setClearing] = useState(false);
  const queryClient = useQueryClient();
  const filling = useMutation({
    mutationFn: () => fillSharedCache(project.id),
    onSuccess: (now) => queryClient.setQueryData(sharedCacheQuery(project.id).queryKey, now),
  });
  const whyNoFill = whyNotFilled(project, sharedCache, unsaved);
  const fillLine = fillWords(fill);
  return (
    <div role="group" aria-label="What the Shared cache holds">
      <div className="project-row">
        <span className="project-row-label">Holds</span>
        <span className="project-cache-line">{contentsWords(contents)}</span>
      </div>
      {fillLine !== undefined && (
        <div className="project-row">
          <span className="project-row-label">Fill</span>
          <span className="project-cache-line" role="status">
            {fillLine}
          </span>
        </div>
      )}
      {lastFailure && (
        <div className="shared-cache-failure">
          <Alert tone="danger" title={`The last fill failed, ${momentWords(lastFailure.failedAt)}`}>
            {lastFailure.because}{" "}
            {contents
              ? "Tasks go on with what it held before."
              : "Tasks go on starting with empty caches."}{" "}
            It isn&apos;t tried again until the files that start a fill change, or you press Fill
            now.
          </Alert>
          {lastFailure.output !== "" && (
            <pre className="environment-check-output" aria-label="Output">
              {lastFailure.output}
            </pre>
          )}
        </div>
      )}
      {filling.error && <RefusalAlert title="No fill was asked for" error={filling.error} />}
      <div className="run-environment-actions">
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Icon name="refresh-cw" size={14} />}
          loading={filling.isPending}
          disabled={whyNoFill !== undefined}
          title={whyNoFill}
          onClick={() => filling.mutate()}
        >
          Fill now
        </Button>
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<Icon name="trash-2" size={14} />}
          disabled={contents === null}
          title={contents === null ? "The Shared cache is empty." : undefined}
          onClick={() => setClearing(true)}
        >
          Clear
        </Button>
      </div>
      {clearing && <ClearDialog project={project} onClose={() => setClearing(false)} />}
    </div>
  );
}

function whyNotFilled(
  { runEnvironment }: Project,
  { setting, fill }: ProjectSharedCache,
  unsaved: boolean,
): string | undefined {
  if (unsaved) return "Save or undo your changes first.";
  if (runEnvironment !== "on") return "It is filled only while Run environment is On.";
  if (setting.commandKey === null) return "Choose the command that fills it first.";
  if (fill.state === "running") return "A fill is running.";
  return undefined;
}

function ClearDialog({
  project,
  onClose,
}: {
  readonly project: Project;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const clearing = useMutation({
    mutationFn: () => clearSharedCache(project.id),
    onSuccess: (now) => {
      queryClient.setQueryData(sharedCacheQuery(project.id).queryKey, now);
      showToast(`Shared cache of ${project.name} cleared.`);
      onClose();
    },
  });
  return (
    <Dialog
      size="small"
      title="Clear the Shared cache?"
      onClose={onClose}
      actions={
        <Button variant="danger" loading={clearing.isPending} onClick={() => clearing.mutate()}>
          Clear
        </Button>
      }
    >
      <div className="dialog-stack">
        {clearing.error && <RefusalAlert title="It wasn't cleared" error={clearing.error} />}
        <p className="dialog-text">
          New Tasks of {project.name} start with empty caches until the next fill passes. Tasks that
          already have their own copy keep it.
        </p>
      </div>
    </Dialog>
  );
}
