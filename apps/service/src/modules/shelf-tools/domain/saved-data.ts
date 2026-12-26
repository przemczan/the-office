import { ToolCallRefused } from "./tool-call.js";

/** Spec §2.19, "Data limits", as the contract tells them. */
export const VALUE_NAME_LENGTH = 200;
export const VALUE_BYTES = 1024 * 1024;
export const DATA_BYTES = 20 * 1024 * 1024;
export const DATA_VALUES = 10_000;
/** Spec §2.19, "Copies of the data". */
export const KEPT_COPIES = 5;
export const COPY_KEPT_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DataSize {
  readonly values: number;
  readonly bytes: number;
}

/** What a copy was taken before. */
export type CopyBefore =
  | { readonly kind: "version" | "going-back"; readonly version: number }
  | { readonly kind: "bring-back" | "clear" };

export interface DataCopy extends DataSize {
  readonly id: string;
  readonly before: CopyBefore;
  readonly takenAt: Date;
  readonly dataFormat: number;
}

/** How a tool's saved data stands, without the values. */
export interface SavedData extends DataSize {
  /** The shape the values have: the `dataFormat` of the version that saved them. */
  readonly dataFormat: number;
  readonly changedAt: Date | null;
  /** The copies kept, newest first. */
  readonly copies: readonly DataCopy[];
}

/** What a change of the tool does to its data, a copy kept first when `copyBefore` says so. */
export interface DataChange {
  readonly copyBefore: CopyBefore | null;
  readonly values: "stay" | "go" | { readonly fromCopy: string };
  readonly dataFormat: number;
  readonly at: Date;
}

export function copyKeptUntil(takenAt: Date): Date {
  return new Date(takenAt.getTime() + COPY_KEPT_DAYS * DAY_MS);
}

/** The oldest moment a copy still kept at `now` was taken. */
export function oldestCopyKept(now: Date): Date {
  return new Date(now.getTime() - COPY_KEPT_DAYS * DAY_MS);
}

/** Whether a version of this `dataFormat` can't read the data, so a user chooses what it starts with. */
export function needsOlderData(data: SavedData, dataFormat: number): boolean {
  return data.values > 0 && dataFormat < data.dataFormat;
}

/**
 * What putting `next` in use in place of `before` does to data `next` can read or convert. Data of
 * an older shape keeps it until the version converts it, a copy taken as the shape changes.
 */
export function dataAsVersionStarts(
  data: SavedData,
  before: { readonly dataFormat: number } | undefined,
  next: { readonly number: number; readonly dataFormat: number },
  at: Date,
): DataChange | undefined {
  if (data.dataFormat === next.dataFormat) return undefined;
  if (data.values === 0) {
    return { copyBefore: null, values: "stay", dataFormat: next.dataFormat, at };
  }
  if (before?.dataFormat === next.dataFormat) return undefined;
  return {
    copyBefore: { kind: "version", version: next.number },
    values: "stay",
    dataFormat: data.dataFormat,
    at,
  };
}

/** Where a call stands: the shapes of the data, of the version open and of the one in use. */
export interface DataFormats {
  readonly data: number;
  /** Undefined when the version open isn't kept any more. */
  readonly open: number | undefined;
  /** Undefined while no version is in use. */
  readonly inUse: number | undefined;
}

const RELOAD_FIRST = "Another version of this tool is in use now. Reload the tool.";

/** Refuses a call of a version that doesn't read the data as it is now. */
export function refuseUnlessReadable({ data, open }: DataFormats): void {
  if (open === undefined || open < data) throw new ToolCallRefused("reload-first", RELOAD_FIRST);
  if (open > data) {
    throw new ToolCallRefused(
      "convert-first",
      "This version keeps its data in a new shape and hasn't converted what was saved.",
    );
  }
}

/**
 * The shape the version open converts the data to, undefined with nothing to convert; refused for a
 * version the data has gone past.
 */
export function convertsDataTo({ data, open, inUse }: DataFormats): number | undefined {
  if (open === undefined || open < data || open !== inUse) {
    throw new ToolCallRefused("reload-first", RELOAD_FIRST);
  }
  return open > data ? open : undefined;
}

export function refuseBadName(name: string): void {
  if (name === "") throw new ToolCallRefused("wrong-call", "A saved value needs a name.");
  if (name.length > VALUE_NAME_LENGTH) {
    throw new ToolCallRefused(
      "limit",
      `A saved value's name is at most ${VALUE_NAME_LENGTH} characters.`,
    );
  }
  // The database keeps neither a NUL nor half a character, and "__proto__" is lost in an object of the values.
  if (/[\p{Cc}\p{Cs}]/u.test(name) || name === "__proto__") {
    throw new ToolCallRefused("wrong-call", "A saved value can't have this name.");
  }
}

/** A value as it is kept: its JSON, and how much it holds. */
export interface StoredValue {
  readonly name: string;
  readonly json: string;
  readonly bytes: number;
}

export function storedValue(name: string, value: unknown): StoredValue {
  refuseBadName(name);
  const json = JSON.stringify(value);
  const bytes = Buffer.byteLength(json);
  if (bytes > VALUE_BYTES) {
    throw new ToolCallRefused("limit", `"${name}" is over 1 MB, the most one saved value holds.`);
  }
  return { name, json, bytes };
}

export function refusePastLimits({ values, bytes }: DataSize): void {
  if (values > DATA_VALUES) {
    throw new ToolCallRefused("limit", "A tool saves at most 10,000 values.");
  }
  if (bytes > DATA_BYTES) throw new ToolCallRefused("limit", "A tool saves at most 20 MB.");
}
