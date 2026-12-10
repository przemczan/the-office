import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  filesSpaceEntryPath,
  type FilesSpaceEntryLink,
  type FilesSpaceLinkState,
} from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries, tryConnectionAgain } from "../api/files.ts";
import {
  filesSpaceLinkItemCount,
  filesSpaceLinkKind,
  filesSpaceLinkName,
  filesSpaceLinkStateWords,
  filesSpaceLinkTooltip,
  TRY_AGAIN,
} from "./files-spaces/files-space-link-words.ts";
import { ENTRY_KIND_ICONS, entryKindShown } from "./files-spaces/files-space-words.ts";
import "./files-space-mention.css";
import "./record-mention.css";

/**
 * A file or folder of a Files space mentioned in a text (spec §2.4.4, "Mentioning a file or
 * folder"), shown as a chip named as it is now, "<Files space> › <path>" in its tooltip and a
 * folder's item count; it opens the file's or folder's page. One no longer there shows its state
 * instead of opening (spec §2.17, "What a link shows"). Until its state is read, the words written
 * stand. Its `data-markdown-href` is the link it was written as, which copying writes back with its
 * `data-markdown-words`, the name alone.
 */
export function FilesSpaceMention({
  link,
  written,
}: {
  readonly link: FilesSpaceEntryLink;
  /** The link's own words in the text. */
  readonly written: ReactNode;
}): ReactNode {
  const shown = useQuery(filesSpaceQueries.linkState(link.filesSpaceId, link.entryId)).data;
  const name = (
    <span data-markdown-words="">
      {(shown && filesSpaceLinkName(shown)) ?? writtenWords(written, link)}
    </span>
  );
  const icon = <Icon name={iconOf(link, shown)} size={12} />;
  const tooltip = shown && filesSpaceLinkTooltip(shown);
  const source = filesSpaceEntryPath(link);
  const missing = shown && filesSpaceLinkStateWords(shown);
  if (missing !== undefined) {
    return (
      <span
        data-markdown-href={source}
        className="record-mention files-space-mention-missing"
        title={tooltip}
      >
        {icon}
        {name}
        <span className="files-space-mention-state">
          <AfterName />
          {missing}
        </span>
        {shown?.state === "unreachable" && <TryAgain filesSpaceId={link.filesSpaceId} />}
      </span>
    );
  }
  const itemCount = shown && filesSpaceLinkItemCount(shown);
  const words = (
    <>
      {icon}
      {name}
      {itemCount !== undefined && (
        <span className="files-space-mention-count">
          <AfterName />
          {itemCount}
        </span>
      )}
    </>
  );
  const { filesSpaceId, entryId } = link;
  return link.kind === "folder" ? (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/files-spaces/$filesSpaceId/folders/$folderId"
      params={{ filesSpaceId, folderId: entryId }}
      title={tooltip}
    >
      {words}
    </Link>
  ) : (
    <Link
      data-markdown-href={source}
      className="record-mention"
      to="/files-spaces/$filesSpaceId/files/$fileId"
      params={{ filesSpaceId, fileId: entryId }}
      title={tooltip}
    >
      {words}
    </Link>
  );
}

/** Sets the name apart from the words after it for a screen reader; the chip's gap shows it. */
function AfterName(): ReactNode {
  return <span className="visually-hidden">, </span>;
}

/**
 * Try again on an Unreachable Files space runs its connection check, since its links answer
 * Unreachable until that clears it (spec §2.17, "The connection check"); then they are read again.
 */
function TryAgain({ filesSpaceId }: { readonly filesSpaceId: string }): ReactNode {
  const queryClient = useQueryClient();
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(filesSpaceId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: linkStatesOf(filesSpaceId), exact: false }),
  });
  return (
    <button
      type="button"
      className="files-space-mention-try-again"
      disabled={trying.isPending}
      aria-busy={trying.isPending}
      onClick={() => trying.mutate()}
    >
      {TRY_AGAIN}
    </button>
  );
}

/** The key every link state read of the Files space starts with. */
function linkStatesOf(filesSpaceId: string): readonly unknown[] {
  return filesSpaceQueries.linkState(filesSpaceId, "").queryKey.slice(0, -1);
}

/** Its kind's icon while it is there; a plain file or folder icon otherwise. */
function iconOf(link: FilesSpaceEntryLink, shown: FilesSpaceLinkState | undefined): string {
  if (shown?.state === "there") return ENTRY_KIND_ICONS[entryKindShown(shown.entry)];
  const kind = (shown && filesSpaceLinkKind(shown)) ?? link.kind;
  return ENTRY_KIND_ICONS[kind === "folder" ? "folder" : "file"];
}

/** The words written for the link, without the `@`; a pasted URL shows as "file" or "folder". */
function writtenWords(written: ReactNode, link: FilesSpaceEntryLink): ReactNode {
  if (typeof written !== "string") return written;
  if (/^(https?:\/\/|\/)/.test(written)) return link.kind;
  return written.replace(/^@/, "");
}
