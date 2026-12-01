import { Link, Navigate, useMatchRoute, type LinkProps } from "@tanstack/react-router";
import { Icon, usePhone } from "@the-office/ui";
import { createContext, useId, type ReactNode } from "react";
import "./section-layout.css";

export interface MenuSection {
  readonly to: NonNullable<LinkProps["to"]>;
  /** What this section's address leaves open, when it isn't the layout's `params`. */
  readonly params?: LinkProps["params"];
  /** Tells apart sections that share an address and differ by their `params`. */
  readonly key?: string;
  readonly icon?: string;
  /** In place of the icon, such as a Project's mark. */
  readonly leading?: ReactNode;
  readonly label: string;
  /** A second line under the label, such as where a Project lives. */
  readonly description?: ReactNode;
  /** At the item's far end, such as a badge. */
  readonly trailing?: ReactNode;
  /** For a section at its parent's own address, which every other section's address starts with. */
  readonly onlyAtItsAddress?: boolean;
  /** How wide the section may grow while it is open, in place of the layout's `width`. */
  readonly width?: SectionWidth;
}

/**
 * How wide the open section may grow (UI rules 4.1 "Wide pages"): `section`, a form, to the section
 * width; `split`, a list beside its open item, to the split width. The menu and the open section
 * stop together at the menu, the gap and that width, and centre (section-layout.css).
 */
export type SectionWidth = "section" | "split";

/** Where Back goes from the open item to the menu: what a phone's top bar links to. */
export interface SectionBack {
  readonly label: string;
  readonly to: NonNullable<LinkProps["to"]>;
}

/** The open item's way back to the menu, given only while an item is open; undefined otherwise. */
export const SectionBackContext = createContext<SectionBack | undefined>(undefined);

/**
 * How the layout folds on a narrow page: `row` puts the menu in a row above the open section;
 * `list-or-open` shows the menu alone while nothing is open, else the open item alone with a link
 * back to the menu.
 */
export type SectionLayoutNarrow = "row" | "list-or-open";

interface SectionLayoutProps {
  /** Names the menu for screen readers. */
  readonly label: string;
  readonly sections: readonly MenuSection[];
  /** What the sections' addresses leave open, such as the Project's id. */
  readonly params?: LinkProps["params"];
  /** `large`: taller items, for a list of records such as the Projects. */
  readonly size?: "default" | "large";
  /** Under the menu, such as a way to add an item. */
  readonly foot?: ReactNode;
  readonly narrow?: SectionLayoutNarrow;
  /** An item is open, so a phone shows it alone (and a narrow page too, with `list-or-open`). */
  readonly showingOpen?: boolean;
  /** The way back to the menu: a link above the open item with `list-or-open`, and a phone's Back. */
  readonly back?: SectionBack;
  /** How wide the open section may grow, unless the open one has its own `width`. */
  readonly width?: SectionWidth;
  /** The open section. */
  readonly children: ReactNode;
}

/** A page of sections, each with its own address: the left-hand menu beside the open one. */
export function SectionLayout({
  label,
  sections,
  params,
  size = "default",
  foot,
  narrow = "row",
  showingOpen = false,
  back,
  width = "section",
  children,
}: SectionLayoutProps): ReactNode {
  const matchRoute = useMatchRoute();
  // The open section, as its menu item marks it active.
  const open = sections.find(
    (section) =>
      matchRoute({
        to: section.to,
        params: section.params ?? params,
        fuzzy: !(section.onlyAtItsAddress ?? false),
      }) !== false,
  );
  const classes = [
    "section-layout",
    size === "large" && "size-large",
    (open?.width ?? width) === "split" && "width-split",
    narrow === "list-or-open" && "narrow-list-or-open",
    showingOpen && "showing-open",
  ].filter(Boolean);
  return (
    <SectionBackContext value={showingOpen ? back : undefined}>
      <div className={classes.join(" ")}>
        <div className="section-side">
          <nav className="section-menu" aria-label={label}>
            {sections.map((section) => (
              <SectionMenuItem
                key={section.key ?? section.to}
                section={section}
                params={params}
                namedOnHover={size === "large"}
              />
            ))}
          </nav>
          {foot !== undefined && <div className="section-foot">{foot}</div>}
        </div>
        <div className="section-body">
          {narrow === "list-or-open" && back !== undefined && (
            <Link className="section-back" to={back.to}>
              ‹ {back.label}
            </Link>
          )}
          {children}
        </div>
      </div>
    </SectionBackContext>
  );
}

/**
 * The page at a section menu's own address: a window wide enough to show the open section beside
 * the menu opens the first one, and a phone shows the menu alone.
 */
export function OpensFirstSection({
  to,
}: {
  readonly to: NonNullable<LinkProps["to"]>;
}): ReactNode {
  const phone = usePhone();
  return phone ? null : <Navigate to={to} replace />;
}

/**
 * One item of the menu. With a description, the item is named by its label alone and described by
 * the second line, so it reads as the record's name.
 */
function SectionMenuItem({
  section,
  params,
  namedOnHover,
}: {
  readonly section: MenuSection;
  readonly params: LinkProps["params"];
  /** A record's name may be cut, so its item names it whole on hover. */
  readonly namedOnHover: boolean;
}): ReactNode {
  const id = useId();
  const described = section.description !== undefined;
  return (
    <Link
      to={section.to}
      params={section.params ?? params}
      activeProps={{ className: "active" }}
      // An exact match compares the search too, and the Needs you panel adds to it.
      activeOptions={{ exact: section.onlyAtItsAddress ?? false, includeSearch: false }}
      aria-labelledby={described ? `${id}-label` : undefined}
      aria-describedby={described ? `${id}-description` : undefined}
    >
      {section.leading ??
        (section.icon !== undefined && <Icon name={section.icon} size={16} strokeWidth={1.6} />)}
      <span className="section-menu-words">
        <span
          id={`${id}-label`}
          className="section-menu-label"
          title={namedOnHover ? section.label : undefined}
        >
          {section.label}
        </span>
        {described && (
          <span id={`${id}-description`} className="section-menu-description">
            {section.description}
          </span>
        )}
      </span>
      {section.trailing}
      <span className="section-menu-chevron" aria-hidden>
        <Icon name="chevron-right" size={16} />
      </span>
    </Link>
  );
}
