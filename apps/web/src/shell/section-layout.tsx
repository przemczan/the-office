import { Link, Navigate, useLinkProps, type LinkProps } from "@tanstack/react-router";
import { Icon, usePhone } from "@the-office/ui";
import { createContext, useId, type ComponentProps, type ReactNode } from "react";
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
  /** Whether it is the open one, when the page decides that and not the address. */
  readonly open?: boolean;
}

/** Sections under a heading of their own. */
export interface MenuGroup {
  readonly heading: string;
  readonly sections: readonly MenuSection[];
  /** What the group says while it has no section. */
  readonly emptyWords?: string;
}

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

interface SectionLayoutCommonProps {
  /** Names the menu for screen readers. */
  readonly label: string;
  /** What the sections' addresses leave open, such as the Project's id. */
  readonly params?: LinkProps["params"];
  /** `large`: taller items, for a list of records such as the Projects. */
  readonly size?: "default" | "large";
  /**
   * `side-column`: on a wide page the menu stands flush to the page's edges on a background of its
   * own, in view while the page scrolls, and the layout sets the page's padding
   * (`--section-page-padding`, the page's `--pad-page` when unset). `--section-side-width` is its width.
   */
  readonly look?: "plain" | "side-column";
  /** How the open item is marked: by its tint alone, or with an accent bar at the column's edge too. */
  readonly openMark?: "tint" | "accent-bar";
  /** Under the menu, such as a way to add an item. */
  readonly foot?: ReactNode;
  /** With nothing to list, leaves the menu and its foot out, so the open side has the whole page. */
  readonly withoutMenu?: boolean;
  readonly narrow?: SectionLayoutNarrow;
  /** An item is open, so a phone shows it alone (and a narrow page too, with `list-or-open`). */
  readonly showingOpen?: boolean;
  /** The way back to the menu: a link above the open item with `list-or-open`, and a phone's Back. */
  readonly back?: SectionBack;
  /** False when the page has its own way between the items on a narrow page, so draws no link. */
  readonly backLink?: boolean;
  /** A problem above the open item, or above the menu where the menu shows alone. */
  readonly notice?: ReactNode;
  /** The open section. */
  readonly children: ReactNode;
}

type SectionLayoutProps = SectionLayoutCommonProps &
  (
    | { readonly sections: readonly MenuSection[]; readonly groups?: never }
    | { readonly groups: readonly MenuGroup[]; readonly sections?: never }
  );

/** A page of sections, each with its own address: the left-hand menu beside the open one. */
export function SectionLayout({
  label,
  sections,
  groups,
  params,
  size = "default",
  look = "plain",
  openMark = "tint",
  foot,
  withoutMenu = false,
  narrow = "row",
  showingOpen = false,
  back,
  backLink = true,
  notice,
  children,
}: SectionLayoutProps): ReactNode {
  const classes = [
    "section-layout",
    size === "large" && "size-large",
    look === "side-column" && "side-column",
    openMark === "accent-bar" && "accent-bar",
    withoutMenu && "without-menu",
    narrow === "list-or-open" && "narrow-list-or-open",
    showingOpen && "showing-open",
  ].filter(Boolean);
  const itemOf = (section: MenuSection): ReactNode => (
    <SectionMenuItem
      key={section.key ?? section.to}
      section={section}
      params={params}
      namedOnHover={size === "large"}
    />
  );
  return (
    <SectionBackContext value={showingOpen ? back : undefined}>
      <div className={classes.join(" ")}>
        {!withoutMenu && (
          <div className="section-side">
            <nav className="section-menu" aria-label={label}>
              {sections?.map(itemOf)}
              {groups?.map((group) => (
                <SectionMenuGroup key={group.heading} group={group} itemOf={itemOf} />
              ))}
            </nav>
            {foot !== undefined && <div className="section-foot">{foot}</div>}
          </div>
        )}
        <div className="section-body">
          {Boolean(notice) && <div className="section-notice">{notice}</div>}
          {narrow === "list-or-open" && backLink && back !== undefined && (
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

function SectionMenuGroup({
  group,
  itemOf,
}: {
  readonly group: MenuGroup;
  readonly itemOf: (section: MenuSection) => ReactNode;
}): ReactNode {
  const heading = useId();
  return (
    <div className="section-menu-group" role="group" aria-labelledby={heading}>
      <div id={heading} className="section-menu-heading">
        {group.heading}
      </div>
      {group.sections.length === 0 && group.emptyWords !== undefined ? (
        <p className="section-menu-empty">{group.emptyWords}</p>
      ) : (
        group.sections.map(itemOf)
      )}
    </div>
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
 * One item of the menu, or a link drawn as one in its foot. With a description, the item is named
 * by its label alone and described by the second line and what stands at its end, so it reads as
 * the record's name.
 */
export function SectionMenuItem({
  section,
  params,
  namedOnHover = false,
}: {
  readonly section: MenuSection;
  readonly params?: LinkProps["params"];
  /** A record's name may be cut, so its item names it whole on hover. */
  readonly namedOnHover?: boolean;
}): ReactNode {
  const id = useId();
  const described = section.description !== undefined;
  const hasTrailing = Boolean(section.trailing);
  const link = {
    to: section.to,
    params: section.params ?? params,
    className: described ? "section-item described" : "section-item",
    "aria-labelledby": described ? `${id}-label` : undefined,
    "aria-describedby": described
      ? [`${id}-description`, hasTrailing && `${id}-trailing`].filter(Boolean).join(" ")
      : undefined,
  };
  const content = (
    <>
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
      {hasTrailing && (
        <span id={`${id}-trailing`} className="section-menu-trailing">
          {section.trailing}
        </span>
      )}
      <span className="section-menu-chevron" aria-hidden>
        <Icon name="chevron-right" size={16} />
      </span>
    </>
  );
  if (section.open !== undefined) {
    return (
      <PageDecidedLink {...link} open={section.open}>
        {content}
      </PageDecidedLink>
    );
  }
  return (
    <Link
      {...link}
      activeProps={{ className: "active" }}
      // An exact match compares the search too, and the Needs you panel adds to it.
      activeOptions={{ exact: section.onlyAtItsAddress ?? false, includeSearch: false }}
    >
      {content}
    </Link>
  );
}

/** A link the page marks as the open one; the router's own marks, by the address, are left out. */
function PageDecidedLink({
  open,
  className,
  children,
  ...link
}: Pick<LinkProps, "to" | "params"> &
  Pick<ComponentProps<"a">, "className" | "children" | "aria-labelledby" | "aria-describedby"> & {
    readonly open: boolean;
  }): ReactNode {
  const props = useLinkProps({ ...link, activeProps: {} });
  return (
    <a
      {...props}
      className={open ? `${className} active` : className}
      data-status={open ? "active" : undefined}
      aria-current={open ? "page" : undefined}
    >
      {children}
    </a>
  );
}
