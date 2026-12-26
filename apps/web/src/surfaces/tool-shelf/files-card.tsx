import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ShelfTool, ShelfToolFilesTrouble, ShelfToolFolder } from "@the-office/contracts";
import { Alert, Button, Card, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries, tryConnectionAgain } from "../../api/files.ts";
import { makeShelfToolFolder, SHELF_TOOLS, shelfToolQueries } from "../../api/shelf-tools.ts";
import { filesSpaceWhereWords } from "../../shell/files-spaces/files-space-link-words.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { filesTroubleTitle, folderSizeWords } from "./own-folder-words.ts";

/** The Data tab's Files: the tool's own folder and what keeps it from its files; none without either. */
export function FilesCard({ tool }: { readonly tool: ShelfTool }): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.ownFiles(tool.id));
  if (error && !data) return <RefusalAlert title="Its files can't be read" error={error} />;
  if (!data || (data.folder === null && data.trouble === null)) return null;
  const { folder, trouble } = data;
  const shown = folder && folder.path !== null && trouble?.kind !== "gone" ? folder : undefined;
  return (
    <Card title="Files" actions={shown && <OpenInFilesSpaces folder={shown} />}>
      <div className="tool-card-parts">
        {trouble && <Trouble tool={tool} trouble={trouble} />}
        {shown && (
          <>
            <p className="tool-folder-path">
              {filesSpaceWhereWords(shown.filesSpaceName, shown.path ?? "")}
            </p>
            <p>{folderSizeWords(shown, trouble?.kind === "unreachable")}</p>
          </>
        )}
      </div>
    </Card>
  );
}

function OpenInFilesSpaces({
  folder: { filesSpaceId, folderId },
}: {
  readonly folder: ShelfToolFolder;
}): ReactNode {
  return (
    <Link
      className="link-button"
      to="/files-spaces/$filesSpaceId/folders/$folderId"
      params={{ filesSpaceId, folderId }}
    >
      Open in Files spaces
    </Link>
  );
}

function Trouble({
  tool,
  trouble,
}: {
  readonly tool: ShelfTool;
  readonly trouble: ShelfToolFilesTrouble;
}): ReactNode {
  const title = filesTroubleTitle(trouble);
  switch (trouble.kind) {
    case "not-set":
      return (
        <Alert tone="warning" title={title}>
          {tool.name} may keep files, but there is nowhere to put them.
          <p className="tool-files-way">
            <Link className="link-button" to="/settings/tool-shelf">
              Choose one in Settings
            </Link>
          </p>
        </Alert>
      );
    case "unreachable":
      return <Unreachable tool={tool} trouble={trouble} title={title} />;
    case "gone":
      return <Gone tool={tool} title={title} />;
    case "being-moved":
      return (
        <Alert title={title}>
          {tool.name} can read its files, but not change them until it is there.
        </Alert>
      );
    case "being-copied":
      return (
        <Alert title={title}>
          {tool.name} can read its files, but not change them until the copy ends.
        </Alert>
      );
    case "full":
      return (
        <Alert tone="warning" title={title}>
          {tool.name} can read and delete its files, but not write.
        </Alert>
      );
  }
}

function Unreachable({
  tool,
  trouble: { filesSpaceId, unreachable },
  title,
}: {
  readonly tool: ShelfTool;
  readonly trouble: Extract<ShelfToolFilesTrouble, { readonly kind: "unreachable" }>;
  readonly title: string;
}): ReactNode {
  const queryClient = useQueryClient();
  const trying = useMutation({
    mutationFn: () => tryConnectionAgain(filesSpaceId),
    onSuccess: async (answered) => {
      queryClient.setQueryData(filesSpaceQueries.one(filesSpaceId).queryKey, answered);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey }),
        queryClient.invalidateQueries({ queryKey: SHELF_TOOLS }),
      ]);
    },
  });
  return (
    <Alert tone="danger" title={title}>
      <p>{unreachable.error}</p>
      <p>{tool.name} can't read or change its files until it answers.</p>
      {trying.error && <p>{trying.error.message}</p>}
      <p className="tool-files-way">
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<Icon name="refresh-cw" size={14} />}
          loading={trying.isPending}
          onClick={() => trying.mutate()}
        >
          Try again
        </Button>
      </p>
    </Alert>
  );
}

function Gone({ tool, title }: { readonly tool: ShelfTool; readonly title: string }): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const making = useMutation({
    mutationFn: () => makeShelfToolFolder(tool.id),
    onSuccess: async (files) => {
      queryClient.setQueryData(shelfToolQueries.ownFiles(tool.id).queryKey, files);
      if (files.trouble?.kind !== "gone") showToast(`${tool.name} has a new folder.`);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <>
      {making.error && <RefusalAlert title="No folder was made" error={making.error} />}
      <Alert tone="danger" title={title}>
        Bring it back where it was, or give {tool.name} a new, empty one.
        <p className="tool-files-way">
          <Button
            size="sm"
            variant="secondary"
            loading={making.isPending}
            onClick={() => making.mutate()}
          >
            Make a new folder
          </Button>
        </p>
      </Alert>
    </>
  );
}
