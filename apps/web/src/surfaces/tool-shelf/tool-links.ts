import type { ShelfTool } from "@the-office/contracts";

/** The longest address the tool of named sites may open (spec 2.19.1, "The ways round it"). */
const LINK_LENGTH = 2_000;

export type LinkRule = "open" | "ask" | "refuse";

/** What becomes of a link pressed in a tool that may reach `sites`, any at all with null. */
export function ruleOfLink(sites: ShelfTool["sites"], address: URL): LinkRule {
  if (sites === null) return "open";
  if (address.href.length > LINK_LENGTH) return "refuse";
  const isNamed = sites.some(({ site, allowed }) => allowed && site === siteOf(address));
  return isNamed && address.protocol === "https:" ? "open" : "ask";
}

export function openInNewTab(address: URL): void {
  window.open(address.href, "_blank", "noopener,noreferrer");
}

/** The address as it is opened, in three: what stands before its host, the host, and the rest. */
export function partsOfLink({ href, host, protocol, username, password }: URL): {
  readonly before: string;
  readonly host: string;
  readonly after: string;
} {
  // A name before the host may be written like a site, so the host is found past it.
  const signIn = username !== "" || password !== "" ? href.indexOf("@") + 1 : 0;
  const start = signIn > 0 ? signIn : `${protocol}//`.length;
  return {
    before: href.slice(0, start),
    host,
    after: href.slice(start + host.length),
  };
}

/** The site of an address as the service names it (`siteOf` of its `named-sites.ts`). */
function siteOf({ host }: URL): string {
  return host.replace(/\.+(?=:\d+$|$)/, "");
}
