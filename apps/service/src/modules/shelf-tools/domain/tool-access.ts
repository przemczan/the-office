import { ShelfToolRefused } from "./shelf-tool-refused.js";

/** What a tool may ask for in its declaration (spec §2.19, "The access list"), as the contract lists it. */
export const ACCESS_KEYS = [
  "read-projects",
  "read-tasks",
  "read-initiatives",
  "read-ideas",
  "read-stats",
  "create-ideas",
  "create-tasks",
  "reach-home-network",
  "run-in-background",
] as const;
export type AccessKey = (typeof ACCESS_KEYS)[number];

/** Running the background part, which the declaration asks for by its `background`. */
export const BACKGROUND_ACCESS = "run-in-background" satisfies AccessKey;
/** What the declaration asks for by its `access`. */
export const DECLARED_ACCESS_KEYS = ACCESS_KEYS.filter((key) => key !== BACKGROUND_ACCESS);

/** The access the users allowed a tool; what isn't there is Off. */
export type ToolAccess = Readonly<Partial<Record<AccessKey, Exclude<AccessSetting, "off">>>>;

/** `asked` is Asked first: the user answers each create before it is made. */
export type AccessSetting = "off" | "asked" | "allowed";

/** The access whose setting may be Asked first: the creates alone. */
const ASKABLE: readonly AccessKey[] = ["create-ideas", "create-tasks"];

/** What a version asks for, each with the tool's reason. */
export type AskedAccess = Readonly<Partial<Record<AccessKey, string>>>;

export function isAccessKey(key: string): key is AccessKey {
  return ACCESS_KEYS.some((each) => each === key);
}

export function askedKeys(asked: AskedAccess): AccessKey[] {
  return ACCESS_KEYS.filter((key) => asked[key] !== undefined);
}

/** The access with one of its entries set; Asked first is refused for what isn't a create. */
export function withAccess(access: ToolAccess, key: AccessKey, setting: AccessSetting): ToolAccess {
  if (setting === "asked" && !ASKABLE.includes(key)) {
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
