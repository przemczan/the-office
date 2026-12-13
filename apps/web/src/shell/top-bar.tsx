import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { Button, Icon, IconButton, TextButton, useBackCloses, usePhone } from "@the-office/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { taskQueries } from "../api/work.ts";
import { DocumentDialog } from "./attachments/attachment-chips.tsx";
import { ChatButton } from "./chat/chat-button.tsx";
import { AlarmButton } from "./fire-alarm/alarm-button.tsx";
import type { PageBack, PageHeading } from "./page-heading.tsx";
import { onlyProjectShown } from "./project-filter/project-filter-choices.ts";
import { ProjectFilterMenu } from "./project-filter/project-filter-menu.tsx";
import { useProjectFilter } from "./project-filter/use-project-filter.ts";
import { TopBarSearch } from "./search/top-bar-search.tsx";
import { UserMenu } from "./user-menu.tsx";
import { useSectionPage, useSectionSheet } from "./section-sheet.tsx";
import { CreateDialog } from "./work/create-dialog.tsx";

/** How far the page scrolls before a Back page's title takes the top bar. */
const MINI_TITLE_SCROLL_PX = 40;

/** Whether the page has scrolled far enough that the top bar shows the title on a phone. */
function usePageScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const page = document.querySelector(".shell-main");
    if (page === null) return;
    const note = (): void => setScrolled(page.scrollTop > MINI_TITLE_SCROLL_PX);
    note();
    page.addEventListener("scroll", note, { passive: true });
    return () => page.removeEventListener("scroll", note);
  }, []);
  return scrolled;
}

/**
 * The page's title with its crumb, the Project filter, the search, "Create", which opens one window
 * to add a Task or capture an Idea from any page, the fire alarm, the user menu (Account, Sign out),
 * and the Chat button at the end, above where the drawer opens.
 *
 * On a phone (600px or less) the user menu and the Chat button move to More and the Chat tab, the
 * crumb gives way to Back for a page with a parent (its title shown once the page scrolls), and
 * Search is an icon button that shows the field across the bar. On a surface's section the title
 * becomes a button that opens that surface's section sheet.
 */
export function TopBar({ title, crumb, parent, back }: Partial<PageHeading>): ReactNode {
  const phone = usePhone();
  const phoneBack: PageBack | undefined = parent ?? back;
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [reading, setReading] = useState<{ readonly id: string; readonly name: string }>();
  const bar = useRef<HTMLElement>(null);
  const scrolled = usePageScrolled();
  const sectionPage = useSectionPage();
  const sectionSheet = useSectionSheet();
  // On a Project's or a Task's page what is created starts in that Project, and elsewhere in the
  // one Project the filter shows, unless the user chooses otherwise.
  const { projectId, taskId } = useParams({ strict: false });
  const task = useQuery({ ...taskQueries.one(taskId ?? ""), enabled: taskId !== undefined });
  const { filter } = useProjectFilter();
  const startingProjectId = projectId ?? task.data?.projectId ?? onlyProjectShown(filter) ?? null;
  // On a phone Search fills the page, so it is a layer Back closes, as Cancel and Escape do.
  const closeSearchByUser = useBackCloses(searching, () => setSearching(false));
  useEffect(() => {
    if (searching) bar.current?.querySelector<HTMLInputElement>(".top-search-field")?.focus();
  }, [searching]);
  return (
    <header
      ref={bar}
      className="shell-top"
      data-searching={searching}
      data-has-parent={phoneBack !== undefined}
      data-scrolled={scrolled}
    >
      {phoneBack && (
        <Link
          to={phoneBack.to}
          params={phoneBack.params}
          className="shell-top-back"
          aria-label={`Back to ${phoneBack.label}`}
        >
          <Icon name="chevron-left" size={20} />
        </Link>
      )}
      <h1>
        {phone && sectionPage ? (
          <button
            type="button"
            className="shell-top-switcher"
            aria-haspopup="dialog"
            aria-expanded={sectionSheet.isOpen}
            aria-label={`${title}: ${sectionPage.section.label}. Choose a section`}
            onClick={sectionSheet.open}
          >
            <span className="shell-top-switcher-words">
              <span className="shell-top-switcher-overline">{title}</span>
              <span className="shell-top-switcher-name">{sectionPage.section.label}</span>
            </span>
            <Icon name="chevron-down" size={16} />
          </button>
        ) : phone && parent === undefined && back !== undefined ? (
          (crumb ?? title)
        ) : (
          title
        )}
      </h1>
      {(crumb !== undefined || parent !== undefined) && (
        <span className="shell-top-crumb">
          {parent && (
            <>
              <Link to={parent.to}>{parent.label}</Link>
              {" › "}
            </>
          )}
          {crumb}
        </span>
      )}
      <span className="shell-grow" />
      <ProjectFilterMenu />
      <span className="shell-top-search-button">
        <IconButton
          icon={<Icon name="search" />}
          label="Search"
          onClick={() => setSearching(true)}
        />
      </span>
      <div
        className="shell-top-search"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setSearching(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") closeSearchByUser();
        }}
      >
        <TopBarSearch onOpenDocument={setReading} />
        <TextButton className="top-search-cancel" onClick={closeSearchByUser}>
          Cancel
        </TextButton>
      </div>
      <Button
        variant="accent"
        className="shell-top-create"
        iconLeft={<Icon name="plus" size={14} />}
        aria-label="Create"
        onClick={() => setCreating(true)}
      >
        <span className="shell-top-words">Create</span>
      </Button>
      <AlarmButton />
      <span className="shell-top-account">
        <UserMenu />
        <ChatButton />
      </span>
      {creating && (
        <CreateDialog projectId={startingProjectId} onClose={() => setCreating(false)} />
      )}
      {reading && (
        <DocumentDialog
          document={reading}
          shownAs="markdown"
          onClose={() => setReading(undefined)}
        />
      )}
    </header>
  );
}
