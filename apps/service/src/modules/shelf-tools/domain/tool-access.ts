import {
  SHELF_TOOL_ACCESS_KEYS,
  SHELF_TOOL_FILES_SETTINGS,
  shelfToolAccessEntry,
  type ShelfToolAccessCall,
  type ShelfToolAccessKey as AccessKey,
  type ShelfToolAccessSettingName as AccessSetting,
  type ShelfToolFilesSetting as FilesSetting,
} from "@the-office/contracts/shelf-tool-access-list";
import { ShelfToolRefused } from "./shelf-tool-refused.js";

export {
  SHELF_TOOL_ACCESS_KEYS as ACCESS_KEYS,
  SHELF_TOOL_FILES_SETTINGS as FILES_SETTINGS,
  type AccessKey,
  type AccessSetting,
  type FilesSetting,
};

/** Running the background part, which the declaration asks for by its `background`. */
export const BACKGROUND_ACCESS = "run-in-background" satisfies AccessKey;
/** Running it at set times, which the declaration asks for by the `schedule` in its `background`. */
export const SCHEDULE_ACCESS = "run-on-schedule" satisfies AccessKey;
/** Keeping files in a folder of its own, the one access whose declaration says a setting too. */
export const FILES_ACCESS = "own-folder" satisfies AccessKey;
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

/** What a refusal of the access says after "This tool may not". */
export function mayNotOf(key: AccessKey): string {
  return shelfToolAccessEntry(key).mayNot;
}

/** The access the users allowed a tool; what isn't there is Off. */
export type ToolAccess = Readonly<Partial<Record<AccessKey, Exclude<AccessSetting, "off">>>>;

/** What a version asks of its own folder: how far, and the tool's reason (spec §2.19.1, "Files"). */
export interface AskedFiles {
  readonly setting: FilesSetting;
  readonly why: string;
}

/** What a version asks for, each with the tool's reason. */
export type AskedAccess = Readonly<
  Partial<Record<Exclude<AccessKey, typeof FILES_ACCESS>, string>> & {
    readonly [FILES_ACCESS]?: AskedFiles;
  }
>;

/** The tool's reason for an access; undefined for one it doesn't ask for. */
export function reasonFor(asked: AskedAccess, key: AccessKey): string | undefined {
  return key === FILES_ACCESS ? asked[key]?.why : asked[key];
}

/** The most the version asks for; undefined for an access that says no setting. */
export function settingAsked(asked: AskedAccess, key: AccessKey): FilesSetting | undefined {
  return key === FILES_ACCESS ? asked[key]?.setting : undefined;
}

export function isAccessKey(key: string): key is AccessKey {
  return SHELF_TOOL_ACCESS_KEYS.some((each) => each === key);
}

export function askedKeys(asked: AskedAccess): AccessKey[] {
  return SHELF_TOOL_ACCESS_KEYS.filter((key) => asked[key] !== undefined);
}

/**
 * The access with one of its entries set, as far as the version `asked` for it. A setting the entry
 * doesn't have, or more than was asked, is refused.
 */
export function withAccess(
  access: ToolAccess,
  asked: AskedAccess,
  key: AccessKey,
  setting: AccessSetting,
): ToolAccess {
  const { settings, title } = shelfToolAccessEntry(key);
  if (!settings.includes(setting)) {
    throw new ShelfToolRefused([
      setting === "asked"
        ? "Only creating, changing and starting work and asking people can be set to Asked first."
        : `${title} has no such setting.`,
    ]);
  }
  const most = settingAsked(asked, key);
  if (most !== undefined && isMore(key, setting, most)) {
    throw new ShelfToolRefused(["This version asks for Read only, so it can't be given more."]);
  }
  const { [key]: _before, ...others } = access;
  return setting === "off" ? others : { ...others, [key]: setting };
}

/** The access without what the version doesn't ask for: a tool's access never passes that. */
export function narrowedTo(asked: AskedAccess, access: ToolAccess): ToolAccess {
  return Object.fromEntries(
    askedKeys(asked).flatMap((key) => {
      const allowed = access[key];
      if (allowed === undefined) return [];
      const most = settingAsked(asked, key);
      return [[key, most !== undefined && isMore(key, allowed, most) ? most : allowed]];
    }),
  );
}

/** What the version asks for beyond what is allowed. */
export function askedBeyond(asked: AskedAccess, access: ToolAccess): AccessKey[] {
  return askedKeys(asked).filter((key) => {
    const allowed = access[key];
    const most = settingAsked(asked, key);
    return allowed === undefined || (most !== undefined && isMore(key, most, allowed));
  });
}

/** Whether `one` gives more than `other`: an entry's settings run from the least to the most. */
function isMore(key: AccessKey, one: AccessSetting, other: AccessSetting): boolean {
  const { settings } = shelfToolAccessEntry(key);
  return settings.indexOf(one) > settings.indexOf(other);
}
