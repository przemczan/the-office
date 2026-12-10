import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useParams } from "@tanstack/react-router";
import type { FilesSpace } from "@the-office/contracts";
import { Alert, usePhone } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries } from "../../api/files.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { SectionBackContext } from "../../shell/section-layout.tsx";
import { FilesSpaceLoading, NoFilesSpaceYet } from "./files-space-states.tsx";
import { PAGE_TITLE } from "./files-spaces-words.ts";
import { byName, PlacesColumn } from "./places.tsx";
import "./files-spaces.css";

// The Files spaces page (spec screens/files-spaces.md, "Layout"): the Places column beside the open
// Files space, which is its child route.

/** Where this browser keeps the Files space opened last, which `/files-spaces` opens. */
export const LAST_OPENED_STORAGE_KEY = "the-office.files-space-last-opened";

export function rememberLastOpened(filesSpaceId: string): void {
  try {
    localStorage.setItem(LAST_OPENED_STORAGE_KEY, filesSpaceId);
  } catch {
    // A browser that keeps nothing opens the first by name next time.
  }
}

function lastOpened(): string | null {
  try {
    return localStorage.getItem(LAST_OPENED_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The Files space `/files-spaces` opens: the one last opened in this browser, else the first by name. */
export function filesSpaceToOpen(
  filesSpaces: readonly FilesSpace[],
  last: string | null,
): FilesSpace | undefined {
  return filesSpaces.find(({ id }) => id === last) ?? byName(filesSpaces)[0];
}

export function FilesSpacesPage(): ReactNode {
  const list = useQuery(filesSpaceQueries.list());
  const { filesSpaceId } = useParams({ strict: false });
  const filesSpaces = list.data ?? [];
  // With none, the page holds only the empty page's words (States).
  const withPlaces = filesSpaces.length > 0;
  const classes = [
    "files-spaces-page",
    withPlaces && "with-places",
    filesSpaceId !== undefined && "showing-open",
  ].filter(Boolean);
  return (
    <div className={classes.join(" ")}>
      {withPlaces && <PlacesColumn filesSpaces={filesSpaces} />}
      <div className="files-spaces-open">
        {list.error && <Alert tone="danger" title={list.error.message} />}
        {/* A phone's Back, from an open Files space to the Places alone. */}
        <SectionBackContext
          value={
            filesSpaceId === undefined ? undefined : { label: PAGE_TITLE, to: "/files-spaces" }
          }
        >
          <Outlet />
        </SectionBackContext>
      </div>
    </div>
  );
}

/**
 * `/files-spaces`: the Files space last opened in this browser, else the first by name; with none,
 * the empty page. A phone shows the Places column alone here.
 */
export function FilesSpacesHome(): ReactNode {
  const list = useQuery(filesSpaceQueries.list());
  const phone = usePhone();
  usePageHeading({ title: PAGE_TITLE });
  if (list.isPending) return <FilesSpaceLoading />;
  const filesSpaces = list.data ?? [];
  if (filesSpaces.length === 0) return list.error ? null : <NoFilesSpaceYet />;
  if (phone) return null;
  const open = filesSpaceToOpen(filesSpaces, lastOpened());
  if (open === undefined) return null;
  return <Navigate to="/files-spaces/$filesSpaceId" params={{ filesSpaceId: open.id }} replace />;
}
