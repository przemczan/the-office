import type { LinkProps } from "@tanstack/react-router";

/** One of a surface's sections: a place listed under it in the rail and, on a phone, in its sheet. */
export interface Section {
  readonly key: string;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly label: string;
  readonly icon: string;
  /** What the page's top bar shows after the title while the section is shown. */
  readonly crumb: string;
  /** Says what its count counts, after the number: "3 new". Sections with no count leave it out. */
  readonly countWords?: string;
  /** Pages outside its path that belong to it, by the start of their path. */
  readonly alsoOn?: readonly string[];
}

export interface Surface {
  readonly to: NonNullable<LinkProps["to"]>;
  readonly label: string;
  readonly icon: string;
  /** Pages outside its path that belong to it, by the start of their path. */
  readonly alsoOn?: readonly string[];
  /** Where it is on a phone: a tab of the tab bar, or an item of the More sheet. */
  readonly phone: "tab" | "more";
  /** The places listed under it, in order; the first is the surface's own page. */
  readonly sections?: readonly Section[];
}

/** Work's sections: the rail, the section sheet and the Work page read this one list. */
export const WORK_SECTIONS = [
  {
    key: "tasks",
    to: "/work",
    label: "Tasks",
    icon: "square-check-big",
    crumb: "Tasks by state",
    countWords: "open",
    alsoOn: ["/tasks/"],
  },
  {
    key: "ideas",
    to: "/work/ideas",
    label: "Ideas",
    icon: "lightbulb",
    crumb: "Ideas",
    countWords: "new",
  },
  {
    key: "initiatives",
    to: "/work/initiatives",
    label: "Initiatives",
    icon: "flag",
    crumb: "Initiatives",
    countWords: "in Shaping or Active",
  },
  {
    key: "experiments",
    to: "/work/experiments",
    label: "Experiments",
    icon: "flask-conical",
    crumb: "Experiments",
    countWords: "going on",
  },
  {
    key: "roadmaps",
    to: "/work/roadmaps",
    label: "Roadmaps",
    icon: "route",
    crumb: "Roadmaps",
    countWords: "active",
  },
  {
    key: "pull-requests",
    to: "/work/pull-requests",
    label: "Pull requests",
    icon: "git-pull-request",
    crumb: "Pull requests",
    countWords: "open",
  },
  {
    key: "ci-runs",
    to: "/work/ci",
    label: "CI runs",
    icon: "workflow",
    crumb: "CI runs",
    countWords: "running or queued",
  },
  { key: "days", to: "/work/days", label: "Days", icon: "calendar", crumb: "Days" },
  { key: "archived", to: "/work/archived", label: "Archived", icon: "archive", crumb: "Archived" },
] as const satisfies readonly Section[];

export type WorkSectionKey = (typeof WORK_SECTIONS)[number]["key"];

/** People's sections: a person's page and the hire page belong to People. */
export const PEOPLE_SECTIONS = [
  {
    key: "people",
    to: "/people",
    label: "People",
    icon: "users",
    crumb: "People",
    alsoOn: ["/hire"],
  },
  {
    key: "authority",
    to: "/authority",
    label: "Authority",
    icon: "shield-check",
    crumb: "Authority",
  },
] as const satisfies readonly Section[];

/** Stats' sections. */
export const STATS_SECTIONS = [
  {
    key: "tokens-and-cost",
    to: "/stats",
    label: "Tokens and cost",
    icon: "coins",
    crumb: "Tokens and cost",
  },
  {
    key: "system-health",
    to: "/stats/system-health",
    label: "System health",
    icon: "activity",
    crumb: "System health",
  },
] as const satisfies readonly Section[];

export const SURFACES: readonly Surface[] = [
  { to: "/now", label: "Now", icon: "inbox", phone: "tab" },
  {
    to: "/work",
    label: "Work",
    icon: "kanban",
    alsoOn: ["/tasks/"],
    phone: "tab",
    sections: WORK_SECTIONS,
  },
  { to: "/projects", label: "Projects", icon: "folder-git-2", phone: "more" },
  { to: "/servers", label: "Servers", icon: "server", phone: "more" },
  { to: "/files-spaces", label: "Files spaces", icon: "folder", phone: "more" },
  { to: "/tools", label: "Tool shelf", icon: "wrench", phone: "more" },
  {
    to: "/people",
    label: "People",
    icon: "users",
    alsoOn: ["/authority", "/hire"],
    phone: "more",
    sections: PEOPLE_SECTIONS,
  },
  {
    to: "/stats",
    label: "Stats",
    icon: "chart-column",
    phone: "more",
    sections: STATS_SECTIONS,
  },
  { to: "/live-view", label: "Live view", icon: "building-2", phone: "more" },
];

export const SETTINGS: Surface = {
  to: "/settings",
  label: "Settings",
  icon: "settings-2",
  phone: "more",
};

/** The pages that light More with Account: it has no item of its own on the rail. */
export const ACCOUNT_PATH = "/account";

/** What the surface's list of sections is called: "Work's sections", "Stats' sections". */
export function sectionsName(surface: Surface): string {
  return `${surface.label}${surface.label.endsWith("s") ? "'" : "'s"} sections`;
}

/** Whether `pathname` is the surface's page or one that belongs to it. */
export function isOnSurface(surface: Surface, pathname: string): boolean {
  return (
    pathname === surface.to ||
    pathname.startsWith(`${surface.to}/`) ||
    (surface.alsoOn?.some((start) => pathname.startsWith(start)) ?? false)
  );
}

/**
 * The section of the surface that `pathname` shows: the one it belongs to by `alsoOn` (Tasks on a
 * Task's page), else the one with the longest path it is on. Undefined off the surface.
 */
export function sectionShown(surface: Surface, pathname: string): Section | undefined {
  const { sections } = surface;
  if (sections === undefined || !isOnSurface(surface, pathname)) return undefined;
  const belongsTo = sections.find((section) =>
    section.alsoOn?.some((start) => pathname.startsWith(start)),
  );
  if (belongsTo) return belongsTo;
  return sections
    .filter((section) => pathname === section.to || pathname.startsWith(`${section.to}/`))
    .toSorted((a, b) => b.to.length - a.to.length)[0];
}

/**
 * The section whose own page `pathname` is: not a page inside it, such as an Initiative's, which
 * has its own Back. Where the phone's section sheet is offered.
 */
export function sectionPageShown(surface: Surface, pathname: string): Section | undefined {
  const page = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  return surface.sections?.find((section) => section.to === page);
}
