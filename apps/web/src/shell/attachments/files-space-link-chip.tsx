import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Attachment, FilesSpaceEntryKind, FilesSpaceLinkState } from "@the-office/contracts";
import { Button, Icon, PlainMark } from "@the-office/ui";
import type { ReactNode } from "react";
import { tryConnectionAgain } from "../../api/files.ts";
import { ATTACHMENTS } from "../../api/work.ts";
import {
  filesSpaceLinkItemCount,
  filesSpaceLinkKind,
  filesSpaceLinkStateWords,
  filesSpaceWhereWords,
  folderPathOf,
  TRY_AGAIN,
} from "../files-spaces/files-space-link-words.ts";
import { filesSpaceLinkIcon, linkMarkWords } from "./files-space-link-attachment-words.ts";
import { LinkedFileDownload, linkWindowKindOf } from "./files-space-link-window.tsx";
import "./files-space-link-chip.css";

export type FilesSpaceLinkAttachment = Extract<Attachment, { kind: "files-space-link" }>;

/** "<Files space> › <folder path>", where the link's file or folder is or was; undefined unknown. */
function placeOf(link: FilesSpaceLinkState): string | undefined {
  switch (link.state) {
    case "there":
      return filesSpaceWhereWords(link.filesSpaceName, folderPathOf(link.entry.path));
    case "in-bin":
      return filesSpaceWhereWords(link.filesSpaceName, folderPathOf(link.wasAt));
    case "unreachable":
      return link.filesSpaceName;
    case "deleted":
    case "gone":
    case "files-space-removed":
      return undefined;
  }
}

/**
 * A Files space link's chip content (spec screens/task-page.md, "Files space links"): the kind's
 * icon, the name, where it is and a folder's item count, opening as its kind opens; then the link
 * mark, and its state while its file or folder is missing, with Try again while Unreachable.
 */
export function FilesSpaceLinkChipContent({
  attachment,
  onOpenHere,
}: {
  readonly attachment: FilesSpaceLinkAttachment;
  readonly onOpenHere: () => void;
}): ReactNode {
  const { link } = attachment;
  const place = placeOf(link);
  const count = filesSpaceLinkItemCount(link);
  const label = (
    <>
      <Icon name={filesSpaceLinkIcon(link)} size={14} />
      <span className="attachment-chip-lines">
        <span className="attachment-chip-name">{attachment.name}</span>
        {place !== undefined && (
          <span className="attachment-chip-caption">
            {place}
            {count !== undefined && ` · ${count}`}
          </span>
        )}
      </span>
    </>
  );
  const stateWords = filesSpaceLinkStateWords(link);
  return (
    <>
      <LinkOpener attachment={attachment} onOpenHere={onOpenHere}>
        {label}
      </LinkOpener>
      <FilesSpaceLinkMark kind={filesSpaceLinkKind(link)} />
      {stateWords !== undefined && <LinkState attachment={attachment} words={stateWords} />}
    </>
  );
}

/** The small link mark that tells a Files space link from a file Attachment. */
export function FilesSpaceLinkMark({
  kind,
}: {
  readonly kind: FilesSpaceEntryKind | undefined;
}): ReactNode {
  return (
    <PlainMark words={linkMarkWords(kind)} className="files-space-link-mark">
      <Icon name="link" size={12} />
    </PlainMark>
  );
}

function LinkOpener({
  attachment,
  onOpenHere,
  children,
}: {
  readonly attachment: FilesSpaceLinkAttachment;
  readonly onOpenHere: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const { link } = attachment;
  if (link.state !== "there") {
    return <span className="attachment-open files-space-link-missing">{children}</span>;
  }
  const { entry } = link;
  if (entry.kind === "folder") {
    return (
      <Link
        className="attachment-open"
        to="/files-spaces/$filesSpaceId/folders/$folderId"
        params={{ filesSpaceId: entry.filesSpaceId, folderId: entry.id }}
      >
        {children}
      </Link>
    );
  }
  if (linkWindowKindOf(entry) !== undefined) {
    return (
      <button type="button" className="attachment-open" onClick={onOpenHere}>
        {children}
      </button>
    );
  }
  return (
    <LinkedFileDownload className="attachment-open" entry={entry}>
      {children}
    </LinkedFileDownload>
  );
}

/** The link's state words; Unreachable says its error on hover and offers Try again. */
function LinkState({
  attachment,
  words,
}: {
  readonly attachment: FilesSpaceLinkAttachment;
  readonly words: string;
}): ReactNode {
  const queryClient = useQueryClient();
  const tryAgain = useMutation({
    mutationFn: () => tryConnectionAgain(attachment.filesSpaceId),
    // Every record's links to this Files space wait on the same check, not only this chip's owner.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ATTACHMENTS }),
  });
  const { link } = attachment;
  if (link.state !== "unreachable") {
    return <span className="files-space-link-state">{words}</span>;
  }
  return (
    <>
      <span className="files-space-link-state">{words}</span>
      <PlainMark
        words={`${link.filesSpaceName}: ${link.unreachable.error}`}
        className="files-space-link-error"
      >
        <Icon name="info" size={12} />
      </PlainMark>
      <Button
        size="sm"
        variant="ghost"
        loading={tryAgain.isPending}
        onClick={() => tryAgain.mutate()}
      >
        {TRY_AGAIN}
      </Button>
    </>
  );
}
