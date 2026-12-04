import { useRouterState } from "@tanstack/react-router";
import { Icon, Sheet } from "@the-office/ui";
import { useSyncExternalStore, type ReactNode } from "react";
import { CurrentLink } from "./current-link.tsx";
import { useShowingPage } from "./showing-page.ts";
import { sectionCountWords, useWorkSectionCounts } from "./work/use-work-section-counts.ts";
import {
  sectionPageShown,
  sectionsName,
  SURFACES,
  type Section,
  type Surface,
} from "./surfaces.ts";

const ROW_ICON_SIZE = 18;

/** Whether the section sheet is open: the top bar's title and the Tab bar's Work tab both open it. */
let sheetOpen = false;
const listeners = new Set<() => void>();

function setSheetOpen(open: boolean): void {
  sheetOpen = open;
  for (const listener of listeners) listener();
}

export interface SectionSheetControls {
  readonly isOpen: boolean;
  readonly open: () => void;
  readonly close: () => void;
}

export function useSectionSheet(): SectionSheetControls {
  const isOpen = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => sheetOpen,
  );
  return { isOpen, open: () => setSheetOpen(true), close: () => setSheetOpen(false) };
}

export interface SectionPage {
  readonly surface: Surface;
  readonly section: Section;
}

/** The section whose own page shows, with its surface, which the phone's section sheet switches. */
export function useSectionPage(): SectionPage | undefined {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  for (const surface of SURFACES) {
    const section = sectionPageShown(surface, pathname);
    if (section) return { surface, section };
  }
  return undefined;
}

/**
 * The phone's section sheet, over the page: the sections of the surface shown as 48px rows, with
 * their counts where they have them and a check on the one shown. A row goes to its section and
 * closes the sheet.
 */
export function SectionSheet(): ReactNode {
  const { isOpen, close } = useSectionSheet();
  const counts = useWorkSectionCounts();
  const page = useSectionPage();
  const showPage = useShowingPage();
  if (page === undefined) return null;
  const { surface, section: shown } = page;
  return (
    <Sheet open={isOpen} title={surface.label} onClose={close}>
      <nav aria-label={sectionsName(surface)}>
        {surface.sections?.map((section) => {
          const count = counts[section.key as keyof typeof counts];
          const words = sectionCountWords(section, count);
          const isShown = shown.key === section.key;
          return (
            <CurrentLink
              key={section.key}
              to={section.to}
              current={isShown}
              className="shell-more-row"
              label={words ? `${section.label}, ${words}` : section.label}
              onNavigate={(event) => {
                close();
                showPage(section.to)(event);
              }}
            >
              <Icon name={section.icon} size={ROW_ICON_SIZE} />
              <span className="shell-section-sheet-name">{section.label}</span>
              {count !== undefined && (
                <span className="shell-section-sheet-count" aria-hidden="true">
                  {count}
                </span>
              )}
              {isShown && <Icon name="check" size={ROW_ICON_SIZE} />}
            </CurrentLink>
          );
        })}
      </nav>
    </Sheet>
  );
}
