import type { NamedShelfTool, ShelfToolNotificationOpens } from "@the-office/contracts";
import { linkToOpen } from "../shelf-tools/tool-link-to-open.ts";

/** "The tool Release radar": who speaks, so a tool's words never read as The Office's. */
export function toolSpeakerWords({ name }: Pick<NamedShelfTool, "name">): string {
  return `The tool ${name}`;
}

/** The site a tool's own Notification opens, by name; undefined when it opens none. */
export function siteOpenedBy(opens: ShelfToolNotificationOpens): string | undefined {
  return opens.kind === "address" ? linkToOpen(opens.address)?.host : undefined;
}
