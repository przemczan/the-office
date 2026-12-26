import { Link } from "@tanstack/react-router";
import { Alert, Badge, Button, Card } from "@the-office/ui";
import type { ReactNode } from "react";
import { CardTitle } from "../../../shell/card-parts.tsx";
import { pickerFolderPathWords } from "../../../shell/files-space-picker/files-space-picker-words.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { reachableWords, UNREACHABLE } from "../files-spaces/files-space-words.ts";
import {
  cantBeReachedWords,
  CHOOSE_A_FOLDER,
  CHOOSE_ANOTHER,
  NO_TOOLS_FOLDER,
  TOOLS_FOLDER,
  TOOLS_FOLDER_GONE,
  TOOLS_FOLDER_GONE_NOTE,
  TOOLS_FOLDER_NOTE,
  TRY_AGAIN,
  UNREACHABLE_NOTE,
  type ToolsFolderSet,
} from "./tool-shelf-words.ts";
import { useTryStorageAgain } from "./use-tools-folder-change.ts";

/** The one choice of Settings › Tool shelf: the folder that holds every tool's own. */
export function ToolsFolderCard({
  folder,
  moving,
  onChoose,
}: {
  readonly folder: ToolsFolderSet | null;
  readonly moving: boolean;
  readonly onChoose: () => void;
}): ReactNode {
  return (
    <Card title={<CardTitle icon="folder">{TOOLS_FOLDER}</CardTitle>}>
      <div className="tools-folder">
        <p className="card-note">{TOOLS_FOLDER_NOTE}</p>
        {folder === null ? (
          <div className="tools-folder-place">
            <span className="tools-folder-state">{NO_TOOLS_FOLDER}</span>
            <Button variant="primary" onClick={onChoose}>
              {CHOOSE_A_FOLDER}
            </Button>
          </div>
        ) : (
          <FolderSet folder={folder} moving={moving} onChoose={onChoose} />
        )}
      </div>
    </Card>
  );
}

function FolderSet({
  folder,
  moving,
  onChoose,
}: {
  readonly folder: ToolsFolderSet;
  readonly moving: boolean;
  readonly onChoose: () => void;
}): ReactNode {
  const { filesSpaceId, filesSpaceName, folderId, path, unreachable, lastAnsweredAt } = folder;
  const trying = useTryStorageAgain(filesSpaceId);
  return (
    <>
      {unreachable !== null && (
        <div role="alert">
          <Alert tone="danger" title={cantBeReachedWords(filesSpaceName)}>
            {unreachable.error} {UNREACHABLE_NOTE}
          </Alert>
        </div>
      )}
      {path === null && (
        <div role="alert">
          <Alert tone="danger" title={TOOLS_FOLDER_GONE}>
            {TOOLS_FOLDER_GONE_NOTE}
          </Alert>
        </div>
      )}
      {trying.error && (
        <RefusalAlert title={cantBeReachedWords(filesSpaceName)} error={trying.error} />
      )}
      <div className="tools-folder-place">
        {path === null ? (
          <span className="tools-folder-path">{filesSpaceName}</span>
        ) : (
          <Link
            className="tools-folder-path"
            to="/files-spaces/$filesSpaceId/folders/$folderId"
            params={{ filesSpaceId, folderId }}
          >
            {pickerFolderPathWords(filesSpaceName, path)}
          </Link>
        )}
        <span className="tools-folder-state">
          {unreachable === null ? (
            reachableWords(lastAnsweredAt)
          ) : (
            <Badge tone="danger">{UNREACHABLE}</Badge>
          )}
        </span>
        {unreachable !== null && (
          <Button variant="secondary" loading={trying.isPending} onClick={() => trying.mutate()}>
            {TRY_AGAIN}
          </Button>
        )}
        {!moving && (
          <Button variant="secondary" onClick={onChoose}>
            {CHOOSE_ANOTHER}
          </Button>
        )}
      </div>
    </>
  );
}
