/** Settings › Office limits' tabs, in their order. */
export const OFFICE_LIMITS_TABS = [
  "at-once",
  "usage",
  "context-policy",
  "services",
  "keeping",
] as const;

export type OfficeLimitsTab = (typeof OFFICE_LIMITS_TABS)[number];

export const OFFICE_LIMITS_TAB_LABELS: Readonly<Record<OfficeLimitsTab, string>> = {
  "at-once": "At once",
  usage: "Usage",
  "context-policy": "Context policy",
  services: "Services",
  keeping: "Keeping",
};

/** The open tab, in the address, so a link or a reload opens the same one; At once when left out. */
export interface OfficeLimitsSearch {
  readonly tab?: OfficeLimitsTab;
}

const isTab = (value: unknown): value is OfficeLimitsTab =>
  OFFICE_LIMITS_TABS.some((tab) => tab === value);

/** The search Settings › Office limits keeps: a tab it doesn't know is left out. */
export function officeLimitsSearchOf(search: Record<string, unknown>): OfficeLimitsSearch {
  return isTab(search.tab) ? { tab: search.tab } : {};
}

/** The tab a search opens. */
export const openTabOf = ({ tab }: OfficeLimitsSearch): OfficeLimitsTab => tab ?? "at-once";

/** The tab an arrow key moves to from `tab`, round the ends; undefined for any other key. */
export function tabAfterKey(tab: OfficeLimitsTab, key: string): OfficeLimitsTab | undefined {
  const at = OFFICE_LIMITS_TABS.indexOf(tab);
  const count = OFFICE_LIMITS_TABS.length;
  switch (key) {
    case "ArrowRight":
      return OFFICE_LIMITS_TABS[(at + 1) % count];
    case "ArrowLeft":
      return OFFICE_LIMITS_TABS[(at + count - 1) % count];
    case "Home":
      return OFFICE_LIMITS_TABS[0];
    case "End":
      return OFFICE_LIMITS_TABS[count - 1];
    default:
      return undefined;
  }
}
