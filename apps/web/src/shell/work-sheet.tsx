import { useRouterState } from "@tanstack/react-router";
import { Icon, Sheet } from "@the-office/ui";
import { useSyncExternalStore, type ReactNode } from "react";
import { CurrentLink } from "./current-link.tsx";
import { useShowingPage } from "./showing-page.ts";
import { sectionCountWords, useWorkSectionCounts } from "./work/use-work-section-counts.ts";
import { sectionPageShown, SURFACES, type Surface } from "./surfaces.ts";

const ROW_ICON_SIZE = 18;

/** Work, the surface whose sections the sheet lists. */
const WORK: Surface = SURFACES.find((surface) => surface.sections !== undefined) ?? SURFACES[0]!;

/** Whether the Work sheet is open: the top bar's title and the Tab bar's Work tab both open it. */
let sheetOpen = false;
const listeners = new Set<() => void>();

function setSheetOpen(open: boolean): void {
  sheetOpen = open;
  for (const listener of listeners) listener();
}

export interface WorkSheetControls {
  readonly isOpen: boolean;
  readonly open: () => void;
  readonly close: () => void;
}

export function useWorkSheet(): WorkSheetControls {
  const isOpen = useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => sheetOpen,
  );
  return { isOpen, open: () => setSheetOpen(true), close: () => setSheetOpen(false) };
}

/** The Work section whose own page shows, which the phone's Work sheet switches. */
export function useWorkSectionPage(): ReturnType<typeof sectionPageShown> {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return sectionPageShown(WORK, pathname);
}

/**
 * The phone's Work sheet, over the page: Work's sections as 48px rows with their counts and a check
 * on the one shown. A row goes to its section and closes the sheet.
 */
export function WorkSheet(): ReactNode {
  const { isOpen, close } = useWorkSheet();
  const counts = useWorkSectionCounts();
  const shown = useWorkSectionPage();
  const showPage = useShowingPage();
  return (
    <Sheet open={isOpen} title={WORK.label} onClose={close}>
      <nav aria-label={`${WORK.label}'s sections`}>
        {WORK.sections?.map((section) => {
          const count = counts[section.key as keyof typeof counts];
          const words = sectionCountWords(section, count);
          const isShown = shown?.key === section.key;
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
              <span className="shell-work-sheet-name">{section.label}</span>
              {count !== undefined && (
                <span className="shell-work-sheet-count" aria-hidden="true">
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
