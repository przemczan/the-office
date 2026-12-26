import { Link } from "@tanstack/react-router";
import type { ShelfToolsFolder } from "@the-office/contracts";
import { Badge, Button, Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { sizeWords } from "../../../shell/files-spaces/files-space-words.ts";
import { ToolMark } from "../../../shell/tool-mark.tsx";
import {
  NO_TOOL_FOLDER,
  REMOVED,
  SETTING_WORDS,
  sumWords,
  TOOL_FOLDERS,
  troubleWords,
  TRY_AGAIN,
  type ToolWithFolder,
} from "./tool-shelf-words.ts";
import { useTryStorageAgain } from "./use-tools-folder-change.ts";

/** Every tool with a folder: what it may do there, how much it holds and what is wrong with it. */
export function ToolFoldersCard({
  shown: { folder, tools },
}: {
  readonly shown: ShelfToolsFolder;
}): ReactNode {
  return (
    <Card
      padding={tools.length === 0 ? "md" : "none"}
      title={
        <span className="card-title">
          <Icon name="wrench" size={15} strokeWidth={1.6} />
          {TOOL_FOLDERS}
          {tools.length > 0 && <span className="settings-count">{sumWords(tools, folder)}</span>}
        </span>
      }
    >
      {tools.length === 0 ? (
        <p className="card-note">{NO_TOOL_FOLDER}</p>
      ) : (
        <ul className="tool-folder-rows" aria-label={TOOL_FOLDERS}>
          {tools.map((tool) => (
            <ToolFolderRow key={tool.toolId} tool={tool} toolsFilesSpaceId={folder?.filesSpaceId} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ToolFolderRow({
  tool,
  toolsFilesSpaceId,
}: {
  readonly tool: ToolWithFolder;
  /** The tools' folder's, whose Try again is in its own card. */
  readonly toolsFilesSpaceId: string | undefined;
}): ReactNode {
  const { name, icon, colour, removed, setting, folder, trouble } = tool;
  // The row's own badge says it is being moved.
  const troubleShown = trouble?.kind === "being-moved" && tool.move !== null ? null : trouble;
  return (
    <li className="tool-folder-row">
      <ToolMark tool={{ icon, colour }} />
      <span className="tool-folder-words">
        <b>{name}</b>
        <span className="tool-folder-facts">
          {removed ? REMOVED : SETTING_WORDS[setting]}
          {folder.path !== null && (
            <>
              {" · "}
              <Link
                to="/files-spaces/$filesSpaceId/folders/$folderId"
                params={{ filesSpaceId: folder.filesSpaceId, folderId: folder.folderId }}
              >
                {folder.path.slice(folder.path.lastIndexOf("/") + 1)}
              </Link>
            </>
          )}
        </span>
        {troubleShown !== null && (
          <span className="tool-folder-trouble">
            {troubleWords(troubleShown, removed)}
            {troubleShown.kind === "unreachable" &&
              troubleShown.filesSpaceId !== toolsFilesSpaceId && (
                <TryAgain filesSpaceId={troubleShown.filesSpaceId} />
              )}
          </span>
        )}
      </span>
      <span className="tool-folder-size">{sizeWords(folder.bytes)}</span>
      <MoveBadge tool={tool} />
    </li>
  );
}

function TryAgain({ filesSpaceId }: { readonly filesSpaceId: string }): ReactNode {
  const trying = useTryStorageAgain(filesSpaceId);
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        loading={trying.isPending}
        onClick={() => trying.mutate()}
      >
        {TRY_AGAIN}
      </Button>
      {trying.error && <span role="alert">{trying.error.message}</span>}
    </>
  );
}

/** Where its folder is in the move under way, or in the last one that left some behind. */
function MoveBadge({ tool: { move, folder } }: { readonly tool: ToolWithFolder }): ReactNode {
  switch (move?.state) {
    case undefined:
      return null;
    case "moved":
      return <Badge tone="success">Moved</Badge>;
    case "moving":
      return <Badge tone="info">Moving</Badge>;
    case "waiting":
      return <Badge>Waiting</Badge>;
    case "left":
      return <Badge tone="warning">{`On ${folder.filesSpaceName}`}</Badge>;
  }
}
