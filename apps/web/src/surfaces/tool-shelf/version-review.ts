import { useNavigate } from "@tanstack/react-router";
import {
  isShelfToolCreateAccess,
  type ShelfTool,
  type ShelfToolAccessKey,
  type ShelfToolAccessSetting,
  type ShelfToolAskedAccess,
  type ShelfToolBackground,
  type ShelfToolVersion,
} from "@the-office/contracts";
import { shelfToolAccessLabel } from "../../shell/shelf-tool-words.ts";

const LIST_WORDS = new Intl.ListFormat("en", { type: "conjunction" });

/** Whether an access is one of The Office, which In which Projects narrows. */
export function isOfOffice({ key }: { readonly key: ShelfToolAccessKey }): boolean {
  return key !== "reach-home-network" && key !== "run-in-background";
}

/** Whether an access lets the tool read something, which it could send on. */
export function isReading({ key }: { readonly key: ShelfToolAccessKey }): boolean {
  return !isShelfToolCreateAccess(key) && key !== "run-in-background";
}

/** The setting an access starts at on a review: a create at Asked first. */
export function startingSetting(key: ShelfToolAccessKey): ShelfToolAccessSetting {
  return isShelfToolCreateAccess(key) ? "asked" : "allowed";
}

/** What of the version's access the tool is allowed now. */
export function allowedAlready(
  tool: ShelfTool,
  { asksFor }: ShelfToolVersion,
): readonly ShelfToolAskedAccess[] {
  return asksFor.filter(({ key }) => isAllowed(tool, key));
}

/** What the version asks for beyond what the tool is allowed now. */
export function askedBeyond(
  tool: ShelfTool,
  { asksFor }: ShelfToolVersion,
): readonly ShelfToolAskedAccess[] {
  return asksFor.filter(({ key }) => !isAllowed(tool, key));
}

function isAllowed({ access }: ShelfTool, key: ShelfToolAccessKey): boolean {
  return access.some((given) => given.key === key && given.setting !== "off");
}

/** Whether a user reviews the version before it is used (spec 2.19, "A version that waits for you"). */
export function needsReview(tool: ShelfTool, version: ShelfToolVersion): boolean {
  if (version.number === tool.versionInUse) return false;
  return (
    version.number === tool.waitingVersion ||
    version.waitsFor.length > 0 ||
    askedBeyond(tool, version).length > 0
  );
}

/** The version that waits for the user, while there is one. */
export function waitingVersionOf(tool: ShelfTool): ShelfToolVersion | undefined {
  return tool.versions.find(({ number }) => number === tool.waitingVersion);
}

/** When and why The Office stopped its background part, while it is stopped. */
export function stopOf({
  backgroundState,
  background,
}: ShelfTool): NonNullable<ShelfToolBackground["stopped"]> | undefined {
  // One turned off since isn't stopped any more, whatever stopped it before.
  return backgroundState === "stopped" ? (background?.stopped ?? undefined) : undefined;
}

/** "It asks for your Ideas and the Stats figures.", or nothing when it asks for no more. */
export function asksForWords(tool: ShelfTool, version: ShelfToolVersion): string {
  const labels = askedBeyond(tool, version).map(({ key }) => shelfToolAccessLabel(key));
  return labels.length === 0 ? "" : `It asks for ${LIST_WORDS.format(labels)}.`;
}

/** Opens a version's review over the tab shown, by the address. */
export function useOpenReview(): (version: number) => void {
  const navigate = useNavigate();
  return (version) =>
    void navigate({
      to: ".",
      search: (shown) => ({ ...shown, review: version }),
      resetScroll: false,
    });
}
