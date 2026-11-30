import type { LinkProps } from "@tanstack/react-router";

export interface Surface {
  readonly to: NonNullable<LinkProps["to"]>;
  readonly label: string;
  readonly icon: string;
  /** Pages outside its path that belong to it, by the start of their path. */
  readonly alsoOn?: readonly string[];
  /** Where it is on a phone: a tab of the tab bar, or an item of the More sheet. */
  readonly phone: "tab" | "more";
}

export const SURFACES: readonly Surface[] = [
  { to: "/now", label: "Now", icon: "inbox", phone: "tab" },
  { to: "/work", label: "Work", icon: "kanban", alsoOn: ["/tasks/"], phone: "tab" },
  { to: "/projects", label: "Projects", icon: "folder-git-2", phone: "more" },
  { to: "/people", label: "People", icon: "users", phone: "more" },
  { to: "/stats", label: "Stats", icon: "chart-column", phone: "more" },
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

/** Whether `pathname` is the surface's page or one that belongs to it. */
export function isOnSurface(surface: Surface, pathname: string): boolean {
  return (
    pathname === surface.to ||
    pathname.startsWith(`${surface.to}/`) ||
    (surface.alsoOn?.some((start) => pathname.startsWith(start)) ?? false)
  );
}
