/** What a tool may ask for in its declaration (spec §2.19, "The access list"), as the contract lists it. */
export const ACCESS_KEYS = ["reach-home-network"] as const;
export type AccessKey = (typeof ACCESS_KEYS)[number];

/** The access the users allowed a tool; what isn't there is Off. */
export type ToolAccess = Readonly<Partial<Record<AccessKey, "allowed">>>;

export type AccessSetting = "off" | "allowed";

export function isAccessKey(key: string): key is AccessKey {
  return ACCESS_KEYS.some((each) => each === key);
}

export function withAccess(access: ToolAccess, key: AccessKey, setting: AccessSetting): ToolAccess {
  const { [key]: _before, ...others } = access;
  return setting === "off" ? others : { ...others, [key]: setting };
}
