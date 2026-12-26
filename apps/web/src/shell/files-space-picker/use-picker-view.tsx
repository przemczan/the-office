import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FILES_SPACE_ATTACH_LIMIT,
  filesSpacePathRefusals,
  type FilesSpace,
  type FilesSpaceEntry,
  type FilesSpaceOnClash,
  type FilesSpaceWriteRefusal,
  type FilesSpaceWritten,
  type ProjectSpaceChoice,
} from "@the-office/contracts";
import {
  Alert,
  Button,
  Icon,
  Input,
  RadioList,
  usePhone,
  type DialogMoreAction,
  type DialogStep,
} from "@the-office/ui";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError, RefusedAs } from "../../api/api-client.ts";
import { filesSpaceQueries, makeFolder, ROOT_FOLDER, tryConnectionAgain } from "../../api/files.ts";
import { projectQueries } from "../../api/projects.ts";
import { ClashOptions } from "../files-spaces/files-space-progress-provider.tsx";
import {
  clashTitle,
  CONTINUE,
  ENTRY_KIND_ICONS,
  entryKindShown,
  type ClashChoice,
} from "../files-spaces/files-space-words.ts";
import { RefusalAlert } from "../refusal-alert.tsx";
import { useNotices, useToast } from "../toasts.tsx";
import type {
  AttachedAs,
  FilesSpacePickerUse,
  PickedEntry,
  PickedFolder,
  PickedFolderAt,
  PickedToolsFolder,
} from "./files-space-picker-use.ts";
import {
  ATTACH_COPIES,
  ATTACH_TITLE,
  attachLinksLabel,
  beingCopiedWords,
  CHOOSE_TOOLS_FOLDER_TITLE,
  copiesAttachedToast,
  FILES_SPACES_UNREADABLE,
  FIND_BY_NAME,
  A_NEW_FOLDER,
  FOLDER_CRUMB,
  FOLDER_IS_A_LINK,
  leaveOutLabel,
  linksAttachedToast,
  MAKE_FOLDER,
  MAKE_THE_FOLDER_AND_SET_IT,
  NAME_FIELD,
  NAME_NEEDED,
  nameAlreadyInFolder,
  NEW_FOLDER,
  newFolderIn,
  NO_FILES_SPACE,
  NOT_ATTACHED,
  NOT_SAVED,
  NOT_SET,
  newFolderNamedWords,
  OPEN,
  OPEN_SETTINGS,
  overAttachLimit,
  PICK_FIRST,
  PICKED_STRIP,
  pickedWords,
  pickerFolderPathWords,
  PLACES,
  PROJECT_SPACE_FORM,
  SAVE_HERE,
  SAVE_TITLE,
  savedToast,
  SET_AS_PROJECT_SPACE,
  SET_PROJECT_SPACE_TITLE,
  THE_FOLDER_BELOW,
  TOOLS_FOLDER_NOT_CHANGED,
  unreachableWords,
  USE_AS_TOOLS_FOLDER,
} from "./files-space-picker-words.ts";
import "./files-space-picker.css";
import { FolderRows, type RowPicking } from "./folder-rows.tsx";
import { PlacesList } from "./places-list.tsx";
import {
  overlapRefusal,
  projectSpaceChoiceOf,
  projectSpaceRefusal,
  type ProjectSpaceAs,
} from "./project-space-choice.ts";
import {
  byName,
  everyProjectSpace,
  forgetLastFolder,
  rememberLastFolder,
  rootOfFirst,
  startOf,
  workSpaces,
  type PickerPlace,
} from "./picker-start.ts";

/** How long typing in Find by name rests before the Files space is asked. */
export const FIND_BY_NAME_PAUSE_MS = 250;

/** What the picker shows in a window, or in a step that takes a host window. */
export interface PickerView {
  readonly title: string;
  readonly content: ReactNode;
  readonly actions: ReactNode;
  readonly moreActions: readonly DialogMoreAction[] | undefined;
  /** New folder's name or Save's "A name already there", over the bar. */
  readonly innerStep: DialogStep | undefined;
  readonly unsavedChanges: boolean;
}

interface PickerState {
  /** Undefined until where the use starts is settled, once the Files spaces and the work are read. */
  readonly shown: PickerPlace | undefined;
  /** The folder shown is the one this browser remembered, and the user hasn't moved from it. */
  readonly showingRemembered: boolean;
  readonly showingPlaces: boolean;
  readonly newFolderName: string | undefined;
  readonly newFolderRefusal: string | undefined;
  readonly picks: readonly PickedEntry[];
  readonly find: string;
  /** Save's "A name already there" while it asks: the folder it saves to and the choice made. */
  readonly clash: { readonly choice: ClashChoice; readonly to: PickedFolderAt } | undefined;
  readonly refusal: { readonly title: string; readonly error: Error } | undefined;
  /** The folder this browser remembered no longer reads, so it is forgotten. */
  readonly forgetLast: boolean;
  /** Set the Project space's form: A new folder at first. */
  readonly projectSpaceAs: ProjectSpaceAs;
}

const FRESH: PickerState = {
  shown: undefined,
  showingRemembered: false,
  showingPlaces: false,
  newFolderName: undefined,
  newFolderRefusal: undefined,
  picks: [],
  find: "",
  clash: undefined,
  refusal: undefined,
  forgetLast: false,
  projectSpaceAs: "new-folder",
};

/**
 * The Files space picker for a use (spec screens/files-space-picker.md), the one logic behind its
 * window and its step: undefined while `use` is, starting afresh each time it opens. `asStep` puts
 * the inner step in the body, as a step that takes a window has no bar of its own to open over.
 */
export function usePickerView(
  use: FilesSpacePickerUse | undefined,
  onClose: () => void,
  asStep: boolean,
): PickerView | undefined {
  const open = use !== undefined;
  const phone = usePhone();
  const queryClient = useQueryClient();
  const showToast = useToast();
  const notices = useNotices();
  const [state, setState] = useState<PickerState>(FRESH);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setState(FRESH);
  }
  const change = (changes: Partial<PickerState>): void =>
    setState((current) => ({ ...current, ...changes }));

  const filesSpaces = useQuery({ ...filesSpaceQueries.list(), enabled: open });
  const projects = useQuery({ ...projectQueries.list(), enabled: open });
  const list = filesSpaces.data ?? [];
  // Settled once, so the picker never opens in one folder and jumps to another as the work is read.
  if (state.shown === undefined && use !== undefined && !filesSpaces.isPending) {
    const start = startOf(use, list);
    if (start !== undefined) {
      setState((current) => ({
        ...current,
        shown: start.place,
        showingRemembered: start.remembered,
      }));
    }
  }
  const shown = state.shown;
  const filesSpace = list.find(({ id }) => id === shown?.filesSpaceId);
  const reachable = filesSpace !== undefined && filesSpace.unreachable === null;
  const folder = useInfiniteQuery({
    ...filesSpaceQueries.folder(shown?.filesSpaceId ?? "", shown?.folderId ?? ROOT_FOLDER),
    enabled: open && reachable,
  });
  const rested = useRested(state.find.trim(), FIND_BY_NAME_PAUSE_MS);
  // Emptied, the folder shows at once rather than once typing rests.
  const findName = state.find.trim() === "" ? "" : rested;
  const hits = useQuery({
    ...filesSpaceQueries.search(findName, shown?.filesSpaceId),
    enabled: open && reachable && findName !== "",
  });
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(shown?.filesSpaceId ?? ""),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey }),
  });

  // A remembered folder that is gone is forgotten, and the picker starts at the root; one that
  // failed otherwise, as on a lost connection, stays, with Try again.
  if (state.showingRemembered && isNotFound(folder.error)) {
    setState((current) => ({
      ...current,
      shown: rootOfFirst(list)?.place,
      showingRemembered: false,
      forgetLast: true,
    }));
  }
  const forgetKind =
    state.forgetLast && (use?.kind === "attach" || use?.kind === "save") ? use.kind : undefined;
  useEffect(() => {
    if (forgetKind !== undefined) forgetLastFolder(forgetKind);
  }, [forgetKind]);

  const firstPage = folder.data?.pages[0];
  const folderEntry = firstPage?.folder;
  const folderName =
    folderEntry === undefined || filesSpace === undefined
      ? (filesSpace?.name ?? "")
      : folderEntry.path === ""
        ? filesSpace.name
        : folderEntry.name;
  const chosen: PickedFolderAt | undefined =
    filesSpace !== undefined && folderEntry !== undefined
      ? {
          filesSpaceId: filesSpace.id,
          filesSpaceName: filesSpace.name,
          folderId: folderEntry.path === "" ? null : folderEntry.id,
          folderName,
          path: folderEntry.path,
        }
      : undefined;

  const goTo = (place: PickerPlace): void =>
    change({
      // What was refused is another folder's.
      refusal: undefined,
      shown: place,
      showingRemembered: false,
      showingPlaces: false,
      find: "",
    });
  const openParent = (): void => {
    const parent = firstPage?.ancestors.at(-1);
    if (parent === undefined || shown === undefined) return;
    goTo({ filesSpaceId: shown.filesSpaceId, folderId: parent.path === "" ? null : parent.id });
  };

  const making = useMutation({
    mutationFn: (name: string) =>
      makeFolder(shown?.filesSpaceId ?? "", chosen?.folderId ?? null, name.trim()),
    onSuccess: ({ entry }) => {
      change({ newFolderName: undefined, newFolderRefusal: undefined });
      if (entry !== null) goTo({ filesSpaceId: entry.filesSpaceId, folderId: entry.id });
    },
    onError: (error, name) =>
      change({ newFolderRefusal: newFolderRefusalWords(error, name.trim(), folderName) }),
  });

  const attaching = useMutation({
    mutationFn: async ({
      picks,
      as,
    }: {
      readonly picks: readonly PickedEntry[];
      readonly as: AttachedAs;
    }): Promise<number> => (use?.kind === "attach" ? use.onAttach(picks, as) : 0),
    // The count the use answers, since a link the work has already isn't attached again.
    onSuccess: (attached, { as }) => {
      if (shown !== undefined) rememberLastFolder("attach", shown);
      const held = use?.kind === "attach" && use.heldUntilAdded === true;
      if (!held) {
        showToast(as === "links" ? linksAttachedToast(attached) : copiesAttachedToast(attached));
      }
      onClose();
    },
    onError: (error) => change({ refusal: { title: NOT_ATTACHED, error } }),
  });

  const saving = useMutation({
    mutationFn: async ({
      to,
      onClash,
    }: {
      readonly to: PickedFolderAt;
      readonly onClash: FilesSpaceOnClash;
    }): Promise<FilesSpaceWritten> => {
      if (use?.kind !== "save") return { entry: null };
      return use.onSave(withoutPath(to), onClash);
    },
    onSuccess: ({ entry }, { to }) => {
      rememberLastFolder("save", { filesSpaceId: to.filesSpaceId, folderId: to.folderId });
      if (entry !== null) showSaved(entry, to);
      onClose();
    },
    onError: (error, { to, onClash }) => {
      if (onClash === "ask" && writeRefusalOf(error)?.kind === "name-already-there") {
        change({ clash: { choice: "keep-both", to }, refusal: undefined });
        return;
      }
      change({ clash: undefined, refusal: { title: NOT_SAVED, error } });
    },
  });

  const setting = useMutation({
    mutationFn: (choice: ProjectSpaceChoice): Promise<unknown> =>
      use?.kind === "set-project-space" ? use.onSet(choice) : Promise.resolve(undefined),
    onSuccess: () => onClose(),
    onError: (error) => change({ refusal: { title: NOT_SET, error } }),
  });

  const settingToolsFolder = useMutation({
    mutationFn: (to: PickedToolsFolder): Promise<unknown> =>
      use?.kind === "set-tools-folder" ? use.onSet(to) : Promise.resolve(undefined),
    onSuccess: () => onClose(),
    onError: (error) => change({ refusal: { title: TOOLS_FOLDER_NOT_CHANGED, error } }),
  });

  const showSaved = (entry: FilesSpaceEntry, to: PickedFolderAt): void => {
    const key = `files-space-saved-${entry.id}`;
    notices.show({
      key,
      title: savedToast(entry.name, to.filesSpaceName, to.path),
      description: (
        <Link
          to="/files-spaces/$filesSpaceId/files/$fileId"
          params={{ filesSpaceId: entry.filesSpaceId, fileId: entry.id }}
          onClick={() => notices.dismiss(key)}
        >
          {OPEN}
        </Link>
      ),
    });
  };

  if (use === undefined) return undefined;
  const title = titleOf(use);
  if (filesSpaces.data !== undefined && filesSpaces.data.length === 0) {
    return {
      title,
      content: (
        <div className="files-space-picker-none">
          <p className="dialog-text">{NO_FILES_SPACE}</p>
          <p className="dialog-text">
            <a href="/settings/files-spaces">{OPEN_SETTINGS}</a>
          </p>
        </div>
      ),
      actions: null,
      moreActions: undefined,
      innerStep: undefined,
      unsavedChanges: false,
    };
  }

  const choosing = use.kind !== "attach";
  const readOnly = readOnlyWords(filesSpace);
  const canMakeFolder = choosing && chosen !== undefined && readOnly === undefined;
  const startNewFolder = (): void => change({ newFolderName: "", newFolderRefusal: undefined });

  const innerStep =
    state.clash !== undefined && use.kind === "save"
      ? clashStep(use.name, state.clash.to, state.clash.choice)
      : state.newFolderName !== undefined
        ? newFolderStep(state.newFolderName)
        : undefined;

  function clashStep(name: string, to: PickedFolderAt, choice: ClashChoice): DialogStep {
    return {
      content: (
        <div className="files-space-picker-step">
          <p className="files-space-picker-step-title">{clashTitle(name, to.folderName)}</p>
          <ClashOptions
            clash={{ name, folderName: to.folderName, write: "save", moreCount: 0 }}
            choice={choice}
            onChoice={(next) => change({ clash: { choice: next, to } })}
          />
        </div>
      ),
      actions: (
        <Button
          variant="primary"
          loading={saving.isPending}
          onClick={() => {
            // Skip saves nothing: the picker goes as a skipped upload's row does.
            if (choice === "skip") onClose();
            else saving.mutate({ to, onClash: choice });
          }}
        >
          {CONTINUE}
        </Button>
      ),
      onCancel: () => change({ clash: undefined }),
    };
  }

  function newFolderStep(newFolderName: string): DialogStep {
    const nameRefusal = namingRefusal(newFolderName, chosen?.path ?? "");
    return {
      content: (
        <form
          className="files-space-picker-step"
          onSubmit={(event) => {
            event.preventDefault();
            if (nameRefusal === undefined && !making.isPending) making.mutate(newFolderName);
          }}
        >
          <p className="files-space-picker-step-title">{newFolderIn(folderName)}</p>
          <Input
            label={NAME_FIELD}
            placeholder={NEW_FOLDER}
            value={newFolderName}
            autoFocus
            error={
              state.newFolderRefusal ?? (newFolderName.trim() === "" ? undefined : nameRefusal)
            }
            onChange={(event) =>
              change({ newFolderName: event.target.value, newFolderRefusal: undefined })
            }
          />
        </form>
      ),
      actions: (
        <Button
          variant="primary"
          disabled={nameRefusal !== undefined || state.newFolderRefusal !== undefined}
          title={nameRefusal ?? state.newFolderRefusal}
          loading={making.isPending}
          onClick={() => making.mutate(newFolderName)}
        >
          {MAKE_FOLDER}
        </Button>
      ),
      onCancel: () => change({ newFolderName: undefined, newFolderRefusal: undefined }),
    };
  }

  const picking: RowPicking = choosing
    ? { kind: "folder" }
    : {
        kind: "entries",
        isPicked: (entry) => state.picks.some((pick) => pick.entry.id === entry.id),
        refusal: () =>
          state.picks.length >= FILES_SPACE_ATTACH_LIMIT
            ? overAttachLimit(FILES_SPACE_ATTACH_LIMIT)
            : undefined,
        onPick: (entry) =>
          setState((current) => ({
            ...current,
            picks: current.picks.some((pick) => pick.entry.id === entry.id)
              ? current.picks.filter((pick) => pick.entry.id !== entry.id)
              : [...current.picks, { entry, filesSpaceName: filesSpace?.name ?? "" }],
          })),
      };

  const places = shown !== undefined && (
    <PlacesList
      filesSpaces={byName(list)}
      forThisWork={use.kind === "attach" || use.kind === "save" ? workSpaces(list, use.work) : []}
      projectSpaces={choosing && use.kind !== "save" ? everyProjectSpace(list) : []}
      projects={projects.data}
      shown={shown}
      ancestorIds={firstPage?.ancestors.map(({ id }) => id) ?? []}
      shownFolderId={folderEntry?.id}
      phone={phone}
      onOpen={goTo}
    />
  );

  const folderColumn = shown !== undefined && (
    <div className="files-space-picker-folder">
      {use.kind === "set-project-space" && (
        <div className="files-space-picker-project-space">
          <RadioList
            label={PROJECT_SPACE_FORM}
            name={`project-space-as-${use.projectId}`}
            options={[
              {
                value: "new-folder",
                label: A_NEW_FOLDER,
                detail: <p className="dialog-hint">{newFolderNamedWords(use.projectName)}</p>,
              },
              { value: "folder-below", label: THE_FOLDER_BELOW },
            ]}
            value={state.projectSpaceAs}
            disabled={setting.isPending}
            onChange={(picked) =>
              change({ projectSpaceAs: picked === "folder-below" ? "folder-below" : "new-folder" })
            }
          />
        </div>
      )}
      <div className="files-space-picker-top">
        <nav className="files-space-picker-crumbs" aria-label={FOLDER_CRUMB}>
          {phone && (
            <>
              <button
                type="button"
                className="files-space-picker-crumb"
                onClick={() => change({ showingPlaces: true })}
              >
                <Icon name="chevron-left" size={14} />
                {PLACES}
              </button>
              <span className="files-space-picker-crumb-gap" aria-hidden="true">
                ›
              </span>
            </>
          )}
          {firstPage?.ancestors.map((ancestor) => (
            <span key={ancestor.id} className="files-space-picker-crumb-part">
              <button
                type="button"
                className="files-space-picker-crumb"
                onClick={() =>
                  goTo({
                    filesSpaceId: shown.filesSpaceId,
                    folderId: ancestor.path === "" ? null : ancestor.id,
                  })
                }
              >
                {ancestor.path === "" ? (filesSpace?.name ?? "") : ancestor.name}
              </button>
              <span className="files-space-picker-crumb-gap" aria-hidden="true">
                ›
              </span>
            </span>
          ))}
          <span className="files-space-picker-crumb current" aria-current="page">
            {folderName}
          </span>
        </nav>
        {reachable && (
          <span className="files-space-picker-find">
            <Input
              aria-label={FIND_BY_NAME}
              placeholder={FIND_BY_NAME}
              type="search"
              size="sm"
              iconLeft={<Icon name="search" size={14} />}
              value={state.find}
              onChange={(event) => change({ find: event.target.value })}
            />
          </span>
        )}
        {choosing && !phone && (
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="folder-plus" size={14} />}
            disabled={!canMakeFolder}
            title={readOnly}
            onClick={startNewFolder}
          >
            {NEW_FOLDER}
          </Button>
        )}
      </div>
      <FolderRows
        filesSpace={filesSpace}
        folderName={folderName}
        folder={folder}
        trying={trying}
        find={findName === "" ? undefined : { name: findName, hits }}
        picking={picking}
        onOpen={(entry) => goTo({ filesSpaceId: entry.filesSpaceId, folderId: entry.id })}
        onOpenParent={openParent}
      />
    </div>
  );

  const refuse =
    use.kind === "set-project-space"
      ? (at: PickedFolderAt): string | undefined =>
          projectSpaceRefusal(
            use,
            state.projectSpaceAs,
            at,
            folder.data?.pages.flatMap(({ entries }) => entries) ?? [],
            projects.data ?? [],
          )
      : use.kind === "move" || use.kind === "copy"
        ? use.refuse
        : use.kind === "set-tools-folder"
          ? (at: PickedFolderAt): string | undefined =>
              overlapRefusal(at, projects.data ?? []) ?? use.refuse?.(at)
          : undefined;
  const folderRefusal = chosen === undefined ? undefined : refuse?.(chosen);

  const content = (
    <div className={`files-space-picker${phone ? " phone" : ""}`}>
      {filesSpaces.error && (
        <RefusalAlert title={FILES_SPACES_UNREADABLE} error={filesSpaces.error} />
      )}
      <div className="files-space-picker-columns">
        {phone ? (state.showingPlaces ? places : folderColumn) : places}
        {!phone && folderColumn}
      </div>
      {use.kind === "attach" && state.picks.length > 0 && (
        <PickedStrip
          picks={state.picks}
          onLeaveOut={(entryId) =>
            setState((current) => ({
              ...current,
              picks: current.picks.filter((pick) => pick.entry.id !== entryId),
            }))
          }
        />
      )}
      {use.kind === "set-tools-folder" && folderRefusal !== undefined && (
        <div role="alert">
          <Alert tone="danger" title={folderRefusal} />
        </div>
      )}
      {state.refusal && <RefusalAlert title={state.refusal.title} error={state.refusal.error} />}
      {asStep && innerStep && (
        <div className="dialog-step files-space-picker-inner-step">{innerStep.content}</div>
      )}
    </div>
  );

  const bar =
    use.kind === "attach"
      ? attachBar(
          state.picks,
          attaching.isPending ? attaching.variables.as : undefined,
          phone,
          (as) => {
            change({ refusal: undefined });
            attaching.mutate({ picks: state.picks, as });
          },
        )
      : chooseBar(
          chooseLabelOf(use, state.projectSpaceAs),
          chosen,
          refusalOf(filesSpace, chosen, refuse),
          saving.isPending || setting.isPending || settingToolsFolder.isPending,
          (to) => {
            if (use.kind === "save") {
              change({ refusal: undefined });
              saving.mutate({ to, onClash: "ask" });
            } else if (use.kind === "set-project-space") {
              if (folderEntry === undefined) return;
              change({ refusal: undefined });
              setting.mutate(
                projectSpaceChoiceOf(state.projectSpaceAs, to.filesSpaceId, folderEntry.id),
              );
            } else if (use.kind === "set-tools-folder") {
              if (folderEntry === undefined) return;
              change({ refusal: undefined });
              settingToolsFolder.mutate({ ...to, folderId: folderEntry.id });
            } else {
              use.onChoose(withoutPath(to));
            }
          },
        );

  return {
    title,
    content,
    actions: bar.actions,
    moreActions: choosing
      ? phone
        ? [
            {
              label: NEW_FOLDER,
              disabled: !canMakeFolder,
              disabledReason: readOnly,
              onSelect: startNewFolder,
            },
          ]
        : undefined
      : bar.moreActions,
    innerStep,
    unsavedChanges:
      (state.newFolderName !== undefined && state.newFolderName !== "") || state.picks.length > 0,
  };
}

function titleOf(use: FilesSpacePickerUse): string {
  switch (use.kind) {
    case "attach":
      return ATTACH_TITLE;
    case "save":
      return SAVE_TITLE;
    case "set-project-space":
      return SET_PROJECT_SPACE_TITLE;
    case "set-tools-folder":
      return CHOOSE_TOOLS_FOLDER_TITLE;
    default:
      return use.title;
  }
}

/** The main action's name: Save here, Set as Project space (or Make the folder and set it), or the use's own. */
function chooseLabelOf(
  use: Exclude<FilesSpacePickerUse, { readonly kind: "attach" }>,
  projectSpaceAs: ProjectSpaceAs,
): string {
  switch (use.kind) {
    case "save":
      return SAVE_HERE;
    case "set-project-space":
      return projectSpaceAs === "new-folder" ? MAKE_THE_FOLDER_AND_SET_IT : SET_AS_PROJECT_SPACE;
    case "set-tools-folder":
      return USE_AS_TOOLS_FOLDER;
    default:
      return use.chooseLabel;
  }
}

interface Bar {
  readonly actions: ReactNode;
  readonly moreActions?: readonly DialogMoreAction[];
}

/** Attach's bar: Attach <n> links, Attach copies (More actions on a phone). */
function attachBar(
  picks: readonly PickedEntry[],
  pending: AttachedAs | undefined,
  phone: boolean,
  onAttach: (as: AttachedAs) => void,
): Bar {
  const nothing = picks.length === 0 ? PICK_FIRST : undefined;
  const copiesRefusal =
    nothing ?? (picks.some(({ entry }) => entry.kind === "folder") ? FOLDER_IS_A_LINK : undefined);
  const busy = pending !== undefined;
  const links = (
    <Button
      variant="primary"
      disabled={nothing !== undefined || busy}
      title={nothing}
      loading={pending === "links"}
      onClick={() => onAttach("links")}
    >
      {attachLinksLabel(picks.length)}
    </Button>
  );
  if (phone) {
    return {
      actions: links,
      moreActions: [
        {
          label: ATTACH_COPIES,
          disabled: copiesRefusal !== undefined || busy,
          disabledReason: copiesRefusal,
          onSelect: () => onAttach("copies"),
        },
      ],
    };
  }
  return {
    actions: (
      <>
        {links}
        <Button
          variant="secondary"
          disabled={copiesRefusal !== undefined || busy}
          title={copiesRefusal}
          loading={pending === "copies"}
          onClick={() => onAttach("copies")}
        >
          {ATTACH_COPIES}
        </Button>
      </>
    ),
  };
}

/** Save, Move and Copy's bar: the main action names it, the folder's path in its tooltip. */
function chooseBar(
  label: string,
  chosen: PickedFolderAt | undefined,
  refusal: string | undefined,
  pending: boolean,
  onChoose: (to: PickedFolderAt) => void,
): Bar {
  return {
    actions: (
      <Button
        variant="primary"
        disabled={chosen === undefined || refusal !== undefined}
        loading={pending}
        title={
          refusal ??
          (chosen === undefined
            ? undefined
            : pickerFolderPathWords(chosen.filesSpaceName, chosen.path))
        }
        onClick={() => {
          if (chosen !== undefined && refusal === undefined) onChoose(chosen);
        }}
      >
        {label}
      </Button>
    ),
  };
}

/** The strip above the bar: what is picked, each to leave out, and how many. */
function PickedStrip({
  picks,
  onLeaveOut,
}: {
  readonly picks: readonly PickedEntry[];
  readonly onLeaveOut: (entryId: string) => void;
}): ReactNode {
  return (
    <div className="files-space-picker-strip" role="group" aria-label={PICKED_STRIP}>
      <ul className="files-space-picker-chips">
        {picks.map(({ entry }) => (
          <li key={entry.id} className="files-space-picker-chip">
            <Icon name={ENTRY_KIND_ICONS[entryKindShown(entry)]} size={14} />
            <span className="files-space-picker-chip-name">{entry.name}</span>
            <button
              type="button"
              aria-label={leaveOutLabel(entry.name)}
              onClick={() => onLeaveOut(entry.id)}
            >
              <Icon name="x" size={12} />
            </button>
          </li>
        ))}
      </ul>
      <span className="files-space-picker-count">{pickedWords(picks.length)}</span>
    </div>
  );
}

/** Why the folder shown can't be chosen, or undefined when it can. */
function refusalOf(
  filesSpace: FilesSpace | undefined,
  chosen: PickedFolderAt | undefined,
  refuse: ((folder: PickedFolderAt) => string | undefined) | undefined,
): string | undefined {
  if (filesSpace === undefined) return undefined;
  return readOnlyWords(filesSpace) ?? (chosen === undefined ? undefined : refuse?.(chosen));
}

/** Why nothing can be written in the Files space shown (no folder made), or undefined when it can. */
function readOnlyWords(filesSpace: FilesSpace | undefined): string | undefined {
  if (filesSpace === undefined) return undefined;
  if (filesSpace.unreachable !== null) return unreachableWords(filesSpace.name);
  if (filesSpace.copy !== null) return beingCopiedWords(filesSpace.name);
  return undefined;
}

/** The folder chosen as a use takes it, without its path. */
function withoutPath({ path: _path, ...folder }: PickedFolderAt): PickedFolder {
  return folder;
}

/** The Files space or folder asked for is gone, as a remembered folder deleted since. */
function isNotFound(error: Error | null): boolean {
  return error instanceof ApiError && error.status === 404;
}

/** Why a new folder's name can't be made, by the name rule, or undefined when it can. */
function namingRefusal(name: string, parentPath: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === "") return NAME_NEEDED;
  return filesSpacePathRefusals(parentPath === "" ? trimmed : `${parentPath}/${trimmed}`)[0];
}

function writeRefusalOf(error: Error): FilesSpaceWriteRefusal | undefined {
  return error instanceof RefusedAs
    ? (error as RefusedAs<FilesSpaceWriteRefusal>).refusal
    : undefined;
}

function newFolderRefusalWords(error: Error, name: string, folderName: string): string {
  const refusal = writeRefusalOf(error);
  if (refusal === undefined) return error.message;
  return refusal.kind === "name-already-there"
    ? nameAlreadyInFolder(name, folderName)
    : refusal.message;
}

/** The value once it has stayed the same for `pauseMs`. */
function useRested(value: string, pauseMs: number): string {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    if (value === rested) return;
    const timer = setTimeout(() => setRested(value), pauseMs);
    return () => clearTimeout(timer);
  }, [value, rested, pauseMs]);
  return rested;
}
