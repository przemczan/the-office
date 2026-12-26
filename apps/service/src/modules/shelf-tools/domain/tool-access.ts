/** What a tool may ask for in its declaration (spec §2.19, "The access list"), as the contract lists it. */
export const ACCESS_KEYS = [
  "read-projects",
  "read-tasks",
  "read-initiatives",
  "read-ideas",
  "read-stats",
  "reach-home-network",
] as const;
export type AccessKey = (typeof ACCESS_KEYS)[number];

/** The access the users allowed a tool; what isn't there is Off. */
export type ToolAccess = Readonly<Partial<Record<AccessKey, "allowed">>>;

export type AccessSetting = "off" | "allowed";

/** What a version asks for, each with the tool's reason. */
export type AskedAccess = Readonly<Partial<Record<AccessKey, string>>>;

export function isAccessKey(key: string): key is AccessKey {
  return ACCESS_KEYS.some((each) => each === key);
}

export function askedKeys(asked: AskedAccess): AccessKey[] {
  return ACCESS_KEYS.filter((key) => asked[key] !== undefined);
}

export function withAccess(access: ToolAccess, key: AccessKey, setting: AccessSetting): ToolAccess {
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
