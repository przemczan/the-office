import { useQuery } from "@tanstack/react-query";
import type { ShelfToolsFolder } from "@the-office/contracts";
import { useState, type ReactNode } from "react";
import {
  chooseShelfToolsFolder,
  shelfToolsFolderQueries,
} from "../../../api/shelf-tools-folder.ts";
import { CardProblem } from "../../../shell/card-parts.tsx";
import {
  FilesSpacePicker,
  type PickedFolderAt,
  type PickedToolsFolder,
} from "../../../shell/files-space-picker/files-space-picker.tsx";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { LeftoversCard, MoveOfToolFolders } from "./move-of-tool-folders.tsx";
import { MoveToolFoldersDialog } from "./move-tool-folders-dialog.tsx";
import { ToolFoldersCard } from "./tool-folders-card.tsx";
import {
  alreadyToolsFolderWords,
  insideToolFolderWords,
  movableOf,
  rootFolderWords,
  toolsFolderSetToast,
} from "./tool-shelf-words.ts";
import { ToolsFolderCard } from "./tools-folder-card.tsx";
import { useToolsFolderChange } from "./use-tools-folder-change.ts";
import "./tool-shelf.css";

/** Settings › Tool shelf (spec screens/settings.md, "Tool shelf"): where tools keep their files. */
export function ToolShelfSection(): ReactNode {
  usePageHeading({ title: "Settings", crumb: "Tool shelf" });
  const { data, error } = useQuery(shelfToolsFolderQueries.shown());
  if (!data) return <CardProblem title="The tools' folder can't be read" error={error} />;
  return <ToolShelfSettings shown={data} />;
}

function ToolShelfSettings({ shown }: { readonly shown: ShelfToolsFolder }): ReactNode {
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState<PickedToolsFolder>();
  const showToast = useToast();
  const choosing = useToolsFolderChange(chooseShelfToolsFolder);
  const { folder } = shown;
  const movable = movableOf(shown.tools);

  const choose = async (to: PickedToolsFolder): Promise<void> => {
    if (movable.length > 0) {
      setAsking(to);
      return;
    }
    await choosing.mutateAsync({ filesSpaceId: to.filesSpaceId, folderId: to.folderId });
    showToast(toolsFolderSetToast(to.filesSpaceName, to.path));
  };

  return (
    <div className="tool-shelf-settings">
      <MoveOfToolFolders shown={shown} />
      <ToolsFolderCard
        folder={folder}
        moving={shown.move?.state === "moving"}
        onChoose={() => setPicking(true)}
      />
      <ToolFoldersCard shown={shown} />
      <LeftoversCard leftovers={shown.leftovers} />
      {picking && (
        <FilesSpacePicker
          use={{
            kind: "set-tools-folder",
            ...(folder !== null &&
              folder.path !== null && {
                startAt: { filesSpaceId: folder.filesSpaceId, folderId: folder.folderId },
              }),
            refuse: (to) => refusalOf(shown, to),
            onSet: choose,
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {asking && (
        <MoveToolFoldersDialog
          tools={movable}
          from={folder}
          to={asking}
          onClose={() => setAsking(undefined)}
        />
      )}
    </div>
  );
}

/** Why the folder can't be the tools' folder, but for a Project space, which the picker knows of. */
function refusalOf({ folder, tools }: ShelfToolsFolder, to: PickedFolderAt): string | undefined {
  if (folder?.filesSpaceId === to.filesSpaceId && folder.path === to.path) {
    return alreadyToolsFolderWords(to.filesSpaceName, to.path);
  }
  if (to.path === "") return rootFolderWords(to.filesSpaceName);
  const inside = tools.find(
    ({ folder: own }) =>
      own.filesSpaceId === to.filesSpaceId &&
      own.path !== null &&
      (to.path === own.path || to.path.startsWith(`${own.path}/`)),
  );
  return inside && insideToolFolderWords(to.folderName, inside.name);
}
