import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet, useParams } from "@tanstack/react-router";
import type { FilesSpace } from "@the-office/contracts";
import { Alert, usePhone } from "@the-office/ui";
import type { ReactNode } from "react";
import { filesSpaceQueries } from "../../api/files.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { SectionLayout, SectionMenuItem, type MenuSection } from "../../shell/section-layout.tsx";
import { FilesSpaceLoading, NoFilesSpaceYet } from "./files-space-states.tsx";
import { OPEN_IN_SETTINGS, PAGE_TITLE, PLACES_NAV } from "./files-spaces-words.ts";
import { byName, usePlaceGroups } from "./places.tsx";
import "./files-spaces.css";

// The Files spaces page (spec screens/files-spaces.md, "Layout"): the Places column beside the open
// Files space, which is its child route.

/** The Places column's foot. */
const IN_SETTINGS: MenuSection = {
  to: "/settings/files-spaces",
  icon: "settings",
  label: OPEN_IN_SETTINGS,
};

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
  const groups = usePlaceGroups(filesSpaces);
  return (
    <div className="files-spaces-page">
      <SectionLayout
        label={PLACES_NAV}
        groups={groups}
        look="side-column"
        openMark="accent-bar"
        narrow="list-or-open"
        showingOpen={filesSpaceId !== undefined}
        back={{ label: PAGE_TITLE, to: "/files-spaces" }}
        // The head's select of the places does its job on a narrow page.
        backLink={false}
        // With none, the page holds only the empty page's words (States).
        withoutMenu={filesSpaces.length === 0}
        foot={<SectionMenuItem section={IN_SETTINGS} />}
        notice={list.error && <Alert tone="danger" title={list.error.message} />}
      >
        <Outlet />
      </SectionLayout>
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
