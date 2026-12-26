import {
  SHELF_TOOL_ACCESS_KEYS,
  shelfToolAccessEntry,
  type ShelfToolAccessCall,
  type ShelfToolAccessKey as AccessKey,
} from "@the-office/contracts/shelf-tool-access-list";
import { ShelfToolRefused } from "./shelf-tool-refused.js";

export { SHELF_TOOL_ACCESS_KEYS as ACCESS_KEYS, type AccessKey };

/** Running the background part, which the declaration asks for by its `background`. */
export const BACKGROUND_ACCESS = "run-in-background" satisfies AccessKey;
/** What the declaration asks for by its `access`. */
export const DECLARED_ACCESS_KEYS = SHELF_TOOL_ACCESS_KEYS.filter(
  (key) => shelfToolAccessEntry(key).askedBy === "access",
);

/** The access a call needs, and what its refusal says after "This tool may not". */
export function accessOfCall(call: ShelfToolAccessCall): {
  readonly key: AccessKey;
  readonly mayNot: string;
} {
  const key = SHELF_TOOL_ACCESS_KEYS.find((each) =>
    shelfToolAccessEntry(each).calls.includes(call),
  );
  if (key === undefined) throw new Error(`No entry of the access list has the call ${call}.`);
  return { key, mayNot: shelfToolAccessEntry(key).mayNot };
}

/** The access the users allowed a tool; what isn't there is Off. */
export type ToolAccess = Readonly<Partial<Record<AccessKey, Exclude<AccessSetting, "off">>>>;

/** `asked` is Asked first: the user answers each create before it is made. */
export type AccessSetting = "off" | "asked" | "allowed";

/** What a version asks for, each with the tool's reason. */
export type AskedAccess = Readonly<Partial<Record<AccessKey, string>>>;

export function isAccessKey(key: string): key is AccessKey {
  return SHELF_TOOL_ACCESS_KEYS.some((each) => each === key);
}

export function askedKeys(asked: AskedAccess): AccessKey[] {
  return SHELF_TOOL_ACCESS_KEYS.filter((key) => asked[key] !== undefined);
}

/** The access with one of its entries set; Asked first is refused for what isn't a create. */
export function withAccess(access: ToolAccess, key: AccessKey, setting: AccessSetting): ToolAccess {
  if (!shelfToolAccessEntry(key).settings.includes(setting)) {
    throw new ShelfToolRefused(["Only creating Ideas and Tasks can be set to Asked first."]);
  }
  const { [key]: _before, ...others } = access;
  return setting === "off" ? others : { ...others, [key]: setting };
}

/** The access without what the version doesn't ask for: a tool's access never passes that. */
export function narrowedTo(asked: AskedAccess, access: ToolAccess): ToolAccess {
  return Object.fromEntries(
    askedKeys(asked).flatMap((key) => (access[key] === undefined ? [] : [[key, access[key]]])),
  );
}

/** What the version asks for beyond what is allowed. */
export function askedBeyond(asked: AskedAccess, access: ToolAccess): AccessKey[] {
  return askedKeys(asked).filter((key) => access[key] === undefined);
}
