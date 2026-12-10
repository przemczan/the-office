import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import type { FilesSpace, FilesSpaceEntry } from "@the-office/contracts";
import { Alert, Button, EmptyState, Icon, ProgressBar } from "@the-office/ui";
import { useContext, type ReactNode } from "react";
import { cancelFilesSpaceCopy, filesSpaceQueries, tryConnectionAgain } from "../../api/files.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import {
  ADD_A_FILES_SPACE,
  beingCopiedWords,
  cantBeRead,
  COPY_PROGRESS,
  FILES_SPACE_NOT_FOUND,
  fileNotFound,
  folderNotFound,
  goToRoot,
  inTheBinWords,
  lastAnsweredWords,
  NO_FILES_SPACE,
  OPEN_FILES_SPACES,
  OPEN_THE_BIN,
  openTheBinOf,
  PAGE_CANT_BE_READ,
  READING,
  readingFolder,
  sinceWords,
  TRY_AGAIN,
  TRYING_AGAIN,
  unreachableTitle,
} from "./files-spaces-words.ts";
import { OpenFilesSpaceContext } from "./open-files-space.tsx";
import "./files-space-states.css";

// The states of spec screens/files-spaces.md, "States".

/** No Files space yet: the empty page, with Add a Files space. */
export function NoFilesSpaceYet(): ReactNode {
  return (
    <div className="files-space-none">
      <EmptyState
        icon="folder"
        title={NO_FILES_SPACE}
        action={
          <Link to="/settings/files-spaces/new" className="link-button">
            <Icon name="plus" size={15} />
            {ADD_A_FILES_SPACE}
          </Link>
        }
      />
    </div>
  );
}

/**
 * The Files space's Unreachable band, with Try again; or its Being copied band, with Cancel. Null
 * when neither.
 */
export function FilesSpaceBand({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  if (filesSpace.unreachable !== null) return <UnreachableBand filesSpace={filesSpace} />;
  if (filesSpace.copy === null) return null;
  return <BeingCopiedBand filesSpace={filesSpace} />;
}

/** The Being copied band's Cancel. */
const CANCEL = "Cancel";

/** Cancel ends the copy, the Files space staying on its old storage (spec §2.17, "The copy"). */
function BeingCopiedBand({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const queryClient = useQueryClient();
  const cancelling = useMutation({
    mutationFn: () => cancelFilesSpaceCopy(filesSpace.id),
    onSuccess: async (answered) => {
      queryClient.setQueryData(filesSpaceQueries.one(filesSpace.id).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey });
    },
  });
  const { copy } = filesSpace;
  if (copy === null) return null;
  return (
    <div className="files-space-band" role="status">
      <Alert
        tone="info"
        title={beingCopiedWords(copy)}
        action={
          <Button
            size="sm"
            variant="secondary"
            loading={cancelling.isPending}
            onClick={() => cancelling.mutate()}
          >
            {CANCEL}
          </Button>
        }
      >
        <ProgressBar
          value={copy.files.done}
          max={Math.max(copy.files.total, 1)}
          tone="info"
          size="sm"
          label={COPY_PROGRESS}
        />
        {cancelling.error && <p className="files-space-band-error">{cancelling.error.message}</p>}
      </Alert>
    </div>
  );
}

function UnreachableBand({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const queryClient = useQueryClient();
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(filesSpace.id),
    onSuccess: async (answered) => {
      queryClient.setQueryData(filesSpaceQueries.one(filesSpace.id).queryKey, answered);
      await queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey });
    },
  });
  const unreachable = filesSpace.unreachable;
  if (unreachable === null) return null;
  return (
    <div className="files-space-band" role="alert">
      <Alert
        tone="danger"
        title={unreachableTitle(filesSpace.name)}
        action={
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            loading={trying.isPending}
            onClick={() => trying.mutate()}
          >
            {trying.isPending ? TRYING_AGAIN : TRY_AGAIN}
          </Button>
        }
      >
        <p className="files-space-band-error">{unreachable.error}</p>
        <p className="files-space-band-since">
          {sinceWords(unreachable.since)}
          {filesSpace.lastAnsweredAt !== null &&
            ` · ${lastAnsweredWords(filesSpace.lastAnsweredAt)}`}
        </p>
        {trying.error && <p className="files-space-band-error">{trying.error.message}</p>}
      </Alert>
    </div>
  );
}

/** An address whose Files space, folder or file isn't there. */
export function NotFound({
  what,
}: {
  readonly what: "files-space" | "folder" | "file";
}): ReactNode {
  // A Files space that isn't there has no layout around it, so no open Files space.
  const filesSpace = useContext(OpenFilesSpaceContext);
  if (what === "files-space" || filesSpace === undefined) {
    return (
      <div className="files-space-state">
        <EmptyState
          icon="folder-x"
          title={FILES_SPACE_NOT_FOUND}
          action={
            <Link to="/files-spaces" className="link-button">
              {OPEN_FILES_SPACES}
            </Link>
          }
        />
      </div>
    );
  }
  return (
    <div className="files-space-state">
      <EmptyState
        icon={what === "folder" ? "folder-x" : "file-x"}
        title={what === "folder" ? folderNotFound(filesSpace.name) : fileNotFound(filesSpace.name)}
        action={
          <Link
            to="/files-spaces/$filesSpaceId"
            params={{ filesSpaceId: filesSpace.id }}
            className="link-button"
          >
            {goToRoot(filesSpace.name)}
          </Link>
        }
      />
    </div>
  );
}

/**
 * An address whose folder or file this Files space doesn't hold, read by its id alone (spec
 * screens/files-spaces.md, "Where it is", "States"): one moved, to another Files space too, replaces
 * the address with where it is now; one in the bin, or below a folder there, says so; else not found.
 */
export function EntryElsewhere({
  what,
  entryId,
}: {
  readonly what: "folder" | "file";
  readonly entryId: string;
}): ReactNode {
  const filesSpace = useContext(OpenFilesSpaceContext);
  const whereabouts = useQuery(filesSpaceQueries.whereabouts(entryId));
  if (whereabouts.isPending) return <FilesSpaceLoading />;
  if (whereabouts.error !== null) {
    return <Unreadable error={whereabouts.error} onTryAgain={() => void whereabouts.refetch()} />;
  }
  const found = whereabouts.data;
  switch (found.state) {
    case "gone":
      return <NotFound what={what} />;
    case "in-bin":
      return (
        <InTheBin
          what={what}
          filesSpaceId={found.filesSpaceId}
          deleteForGoodAt={found.deleteForGoodAt}
        />
      );
    case "there": {
      const { entry } = found;
      // The address it was opened by already says where it is: the index and the storage disagree.
      if (entry.filesSpaceId === filesSpace?.id && entry.kind === what && entry.path !== "") {
        return <NotFound what={what} />;
      }
      return <AddressOf entry={entry} />;
    }
  }
}

/** Replaces the address with a file's or folder's own, a root folder's being its Files space's. */
function AddressOf({ entry }: { readonly entry: FilesSpaceEntry }): ReactNode {
  const filesSpaceId = entry.filesSpaceId;
  if (entry.kind === "file") {
    return (
      <Navigate
        to="/files-spaces/$filesSpaceId/files/$fileId"
        params={{ filesSpaceId, fileId: entry.id }}
        replace
      />
    );
  }
  if (entry.path === "") {
    return <Navigate to="/files-spaces/$filesSpaceId" params={{ filesSpaceId }} replace />;
  }
  return (
    <Navigate
      to="/files-spaces/$filesSpaceId/folders/$folderId"
      params={{ filesSpaceId, folderId: entry.id }}
      replace
    />
  );
}

/**
 * A file or folder in the bin, or below a folder there, with the day it goes for good and a way to
 * the Bin tab of the Files space whose bin holds it.
 */
export function InTheBin({
  what,
  filesSpaceId,
  deleteForGoodAt,
}: {
  readonly what: "file" | "folder";
  readonly filesSpaceId: string;
  readonly deleteForGoodAt: string;
}): ReactNode {
  const filesSpace = useContext(OpenFilesSpaceContext);
  const elsewhere = filesSpace?.id !== filesSpaceId;
  const filesSpaces = useQuery({ ...filesSpaceQueries.list(), enabled: elsewhere });
  const binOf = elsewhere ? filesSpaces.data?.find(({ id }) => id === filesSpaceId) : undefined;
  return (
    <div className="files-space-state">
      <EmptyState
        icon="trash-2"
        title={inTheBinWords(what, deleteForGoodAt)}
        action={
          <Link
            to="/files-spaces/$filesSpaceId/bin"
            params={{ filesSpaceId }}
            className="link-button"
          >
            {binOf === undefined ? OPEN_THE_BIN : openTheBinOf(binOf.name)}
          </Link>
        }
      />
    </div>
  );
}

/** A listing or a page loading: "Reading <folder>…" once its name is known. */
export function FilesSpaceLoading({ name }: { readonly name?: string } = {}): ReactNode {
  return (
    <p className="files-space-loading" role="status">
      <Icon name="loader-circle" size={14} />
      {name === undefined ? READING : readingFolder(name)}
    </p>
  );
}

/** A listing or page that couldn't be read, with the storage's error and Try again. */
export function Unreadable({
  onTryAgain,
  name,
  error,
}: {
  readonly onTryAgain: () => void;
  readonly name?: string;
  readonly error?: Error;
}): ReactNode {
  const title = name === undefined ? PAGE_CANT_BE_READ : cantBeRead(name);
  const action = (
    <Button size="sm" variant="secondary" onClick={onTryAgain}>
      {TRY_AGAIN}
    </Button>
  );
  return (
    <div className="files-space-state" role="alert">
      {error === undefined ? (
        <Alert tone="danger" title={title} action={action} />
      ) : (
        <RefusalAlert title={title} error={error} action={action} />
      )}
    </div>
  );
}
