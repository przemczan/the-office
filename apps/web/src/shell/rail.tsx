import { Link, useRouterState } from "@tanstack/react-router";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { useBrandTone } from "./brand-tone.ts";
import { CurrentLink } from "./current-link.tsx";
import { OfficeMark } from "./office-mark.tsx";
import { ThemeMenu } from "./theme-menu.tsx";
import { RailItemFace, RailItemTooltip } from "./rail-item.tsx";
import { useRailExpansion, useRailSectionsFold } from "./rail-store.ts";
import {
  isOnSurface,
  sectionShown,
  sectionsName,
  SETTINGS,
  SURFACES,
  type Surface,
} from "./surfaces.ts";
import { sectionCountWords, useWorkSectionCounts } from "./work/use-work-section-counts.ts";

const RAIL_ID = "shell-rail";

/**
 * The rail: the mark, the surfaces, then Settings, the palette and the toggle at its foot. Icons
 * only until the user expands it to show the labels too. The surfaces scroll by themselves in a short
 * window; the foot stays put.
 */
export function Rail(): ReactNode {
  const { expanded } = useRailExpansion();
  return (
    <nav id={RAIL_ID} className="shell-rail" aria-label="Surfaces" data-expanded={expanded}>
      <Link to="/now" className="shell-rail-mark" aria-label="The Office">
        <OfficeMark size={30} tone={useBrandTone()} />
        {expanded && (
          <span className="shell-rail-name" aria-hidden="true">
            <span className="shell-rail-name-the">the</span> office
          </span>
        )}
      </Link>
      <div className="shell-rail-list">
        {SURFACES.map((surface) =>
          surface.sections ? (
            <RailGroup key={surface.to} surface={surface} />
          ) : (
            <RailLink key={surface.to} surface={surface} />
          ),
        )}
      </div>
      <RailLink surface={SETTINGS} />
      <ThemeMenu />
      <RailToggle />
    </nav>
  );
}

function RailLink({ surface }: { readonly surface: Surface }): ReactNode {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const alsoActive = surface.alsoOn?.some((start) => pathname.startsWith(start)) ?? false;
  return (
    <RailItemTooltip label={surface.label}>
      <Link
        to={surface.to}
        className={alsoActive ? "shell-rail-item active" : "shell-rail-item"}
        aria-current={alsoActive ? "page" : undefined}
        activeProps={{ className: "active", "aria-current": "page" }}
        aria-label={surface.label}
      >
        <RailItemFace icon={surface.icon} label={surface.label} />
      </Link>
    </RailItemTooltip>
  );
}

/**
 * A surface with sections: its own item, then its sections under it. The expanded rail lists them
 * on every page until the user folds them; the icon rail hangs a tray of their icons under it on the
 * surface's pages. The surface is lit only while its sections are out of sight.
 */
function RailGroup({ surface }: { readonly surface: Surface }): ReactNode {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { expanded } = useRailExpansion();
  const fold = useRailSectionsFold(surface.label);
  const onSurface = isOnSurface(surface, pathname);
  const sectionsShown = expanded ? fold.shown : onSurface;
  const lit = onSurface && !sectionsShown;
  const name = sectionsName(surface);
  const listId = `${RAIL_ID}-${surface.label.toLowerCase()}-sections`;
  return (
    <div className="shell-rail-group">
      <div className="shell-rail-group-head">
        <RailItemTooltip label={surface.label}>
          <CurrentLink
            to={surface.to}
            current={lit}
            className="shell-rail-item"
            label={surface.label}
          >
            <RailItemFace icon={surface.icon} label={surface.label} />
          </CurrentLink>
        </RailItemTooltip>
        {expanded && (
          <button
            type="button"
            className="shell-rail-fold"
            aria-label={fold.shown ? `Hide ${name}` : `Show ${name}`}
            aria-expanded={fold.shown}
            aria-controls={listId}
            onClick={fold.toggle}
          >
            <Icon name={fold.shown ? "chevron-down" : "chevron-right"} size={14} />
          </button>
        )}
      </div>
      {sectionsShown && <RailSections surface={surface} listId={listId} name={name} />}
    </div>
  );
}

function RailSections({
  surface,
  listId,
  name,
}: {
  readonly surface: Surface;
  readonly listId: string;
  readonly name: string;
}): ReactNode {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { expanded } = useRailExpansion();
  const counts = useWorkSectionCounts();
  const shown = sectionShown(surface, pathname);
  return (
    <ul id={listId} className="shell-rail-sections" aria-label={name} data-tray={!expanded}>
      {surface.sections?.map((section) => {
        const count = counts[section.key as keyof typeof counts];
        const words = sectionCountWords(section, count);
        const lit = shown?.key === section.key;
        return (
          <li key={section.key}>
            <RailItemTooltip label={words ? `${section.label} · ${words}` : section.label}>
              <CurrentLink
                to={section.to}
                current={lit}
                className="shell-rail-section"
                label={words ? `${section.label}, ${words}` : section.label}
              >
                <Icon name={section.icon} size={15} strokeWidth={1.6} />
                {expanded && <span className="shell-rail-label">{section.label}</span>}
                {expanded && count !== undefined && (
                  <span className="shell-rail-count" aria-hidden="true">
                    {count}
                  </span>
                )}
              </CurrentLink>
            </RailItemTooltip>
          </li>
        );
      })}
    </ul>
  );
}

function RailToggle(): ReactNode {
  const { expanded, toggle } = useRailExpansion();
  const label = expanded ? "Collapse sidebar" : "Expand sidebar";
  return (
    <RailItemTooltip label={label}>
      <button
        type="button"
        className="shell-rail-item shell-rail-toggle"
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={RAIL_ID}
        onClick={toggle}
      >
        <RailItemFace icon={expanded ? "panel-left-close" : "panel-left-open"} label={label} />
      </button>
    </RailItemTooltip>
  );
}
