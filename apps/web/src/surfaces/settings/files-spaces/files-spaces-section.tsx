import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type { FilesSpace } from "@the-office/contracts";
import { Card, Icon, PickList, PickListItem, Tooltip } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries } from "../../../api/files.ts";
import { STORAGE_KIND_ICONS } from "../../../shell/files-spaces/files-space-words.ts";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { FilesSpaceDetail } from "./files-space-detail.tsx";
import { rootFolderWords, STORAGE_KIND_WORDS } from "./files-space-storage-draft.ts";
import {
  ADD_A_FILES_SPACE,
  ALL_FILES_SPACES,
  BEING_COPIED,
  FILES_SPACES_LIST,
  NO_FILES_SPACE_YET,
  UNREACHABLE,
} from "./files-space-words.ts";
import { NewFilesSpaceForm } from "./new-files-space-form.tsx";
import "./files-spaces.css";

/**
 * Settings › Files spaces (spec screens/settings.md, "Files spaces"): the Files spaces beside the
 * open one, or the new form (`making`), which is open too while there is none. On a narrow page
 * the list or the open Files space shows, with "‹ All Files spaces" back.
 */
export function FilesSpacesSection({ making = false }: { readonly making?: boolean }): ReactNode {
  usePageHeading({ title: "Settings", crumb: "Files spaces" });
  const { filesSpaceId } = useParams({ strict: false });
  const list = useQuery(filesSpaceQueries.list());
  if (!list.data) {
    return <SettingsProblem title="The Files spaces can't be read" error={list.error} />;
  }
  const filesSpaces = list.data.toSorted((one, other) => one.name.localeCompare(other.name));
  const open =
    filesSpaceId === undefined ? filesSpaces[0] : filesSpaces.find(({ id }) => id === filesSpaceId);
  const listed = filesSpaces.length > 0;
  // With none listed the list and the new form show together, one under the other.
  const showingDetail = listed && (making || filesSpaceId !== undefined);
  return (
    <div className="files-spaces-settings">
      <div className={showingDetail ? "settings-split showing-detail" : "settings-split"}>
        <div className="library-lists">
          <FilesSpaceList filesSpaces={filesSpaces} openId={making ? undefined : open?.id} />
        </div>
        <div className="library-detail">
          {listed && (
            <Link className="settings-back" to="/settings/files-spaces">
              <Icon name="chevron-left" size={14} />
              {ALL_FILES_SPACES}
            </Link>
          )}
          {making || !listed ? (
            <NewFilesSpaceForm listed={listed} />
          ) : open ? (
            // Each Files space starts its own draft.
            <FilesSpaceDetail key={open.id} filesSpace={open} />
          ) : (
            <Card>
              <p className="settings-note">This Files space isn't here any more.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function FilesSpaceList({
  filesSpaces,
  openId,
}: {
  readonly filesSpaces: readonly FilesSpace[];
  readonly openId: string | undefined;
}): ReactNode {
  return (
    <PickList
      name={FILES_SPACES_LIST}
      count={filesSpaces.length}
      action={
        <Link className="link-button files-space-add" to="/settings/files-spaces/new">
          <Icon name="plus" size={14} />
          {ADD_A_FILES_SPACE}
        </Link>
      }
      empty={NO_FILES_SPACE_YET}
    >
      {filesSpaces.map((filesSpace) => (
        <PickListItem
          key={filesSpace.id}
          picked={filesSpace.id === openId}
          icon={{
            glyph: <Icon name={STORAGE_KIND_ICONS[filesSpace.storage.kind]} size={16} />,
            label: STORAGE_KIND_WORDS[filesSpace.storage.kind],
          }}
          name={filesSpace.name}
          line={`${STORAGE_KIND_WORDS[filesSpace.storage.kind]} · ${rootFolderWords(filesSpace)}`}
          aside={<FilesSpaceMark filesSpace={filesSpace} />}
          renderLink={(parts) => (
            <Link
              to="/settings/files-spaces/$filesSpaceId"
              params={{ filesSpaceId: filesSpace.id }}
              {...parts}
            />
          )}
        />
      ))}
    </PickList>
  );
}

/** A row's danger mark while Unreachable, or its info mark while it is being copied. */
function FilesSpaceMark({ filesSpace }: { readonly filesSpace: FilesSpace }): ReactNode {
  const [tone, icon, words] =
    filesSpace.unreachable !== null
      ? (["danger", "circle-alert", UNREACHABLE] as const)
      : filesSpace.copy !== null
        ? (["info", "info", BEING_COPIED] as const)
        : [undefined, undefined, undefined];
  if (tone === undefined) return null;
  return (
    <Tooltip content={words}>
      <span className={`files-space-mark ${tone}`} role="img" aria-label={words}>
        <Icon name={icon} size={15} />
      </span>
    </Tooltip>
  );
}
