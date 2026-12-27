import type { InstalledAppRead } from "./installed-app-read.js";
import type { OfficeRead } from "./office-read.js";
import type { RepositoryRead } from "./repository-read.js";
import { isNothingPicked, NOTHING_PICKED, type RowProjects } from "./row-projects.js";
import type { ShelfTool } from "./shelf-tool.js";
import type { AccessKey } from "./tool-access.js";
import type { ThreadOrAttachmentRead } from "./thread-and-attachment-read.js";
import type { OfficeCreate } from "./tool-create.js";
import type { ToolFilesCall } from "./tool-file.js";
import type { ToolTellingCall } from "./tool-notification.js";
import type { ToolPeopleCall } from "./tool-question.js";
import type { OfficeWorkChange } from "./tool-work-change.js";

/** Why a tool's call is refused, for the tool's code (spec §2.19, "The way in"). */
export type ToolCallRefusalCode =
  | "not-allowed"
  | "no-projects"
  | "no-installed-apps"
  | "no-people"
  | "not-available"
  | "site-not-named"
  | "secret-not-for-site"
  | "secret-not-set"
  | "asked-and-declined"
  | "address-refused"
  | "limit"
  | "switched-off"
  | "alarm"
  | "test-instance"
  | "reload-first"
  | "convert-first"
  | "no-answer"
  | "files-not-set"
  | "files-unreachable"
  | "files-read-only"
  | "files-full"
  | "files-gone"
  | "changed-since"
  | "wrong-call";

/** A call of a tool that isn't done, with its code and the words for the user. */
export class ToolCallRefused extends Error {
  constructor(
    readonly code: ToolCallRefusalCode,
    message: string,
  ) {
    super(message);
    this.name = "ToolCallRefused";
  }
}

/** The Projects picked for a row that is allowed; one with none doesn't work yet. */
export function pickedFor({ projects }: Pick<ShelfTool, "projects">, key: AccessKey): RowProjects {
  const picked = projects[key] ?? NOTHING_PICKED;
  if (isNothingPicked(picked)) {
    throw new ToolCallRefused("no-projects", "No Project is picked for this yet.");
  }
  return picked;
}

/** A request to a site the tool didn't name, the one asked for or one it was redirected to. */
export class SiteNotNamed extends ToolCallRefused {
  constructor(
    readonly site: string,
    message = `This tool didn't name ${site} among its sites.`,
  ) {
    super("site-not-named", message);
  }
}

/** A request a tool sends by `office.fetch`. */
export interface ToolRequest {
  readonly address: string;
  readonly method: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: Uint8Array | null;
}

export interface ToolRequestAnswer {
  readonly status: number;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: Uint8Array;
  /** The address that answered, after any redirect. */
  readonly address: string;
}

/** Each call a tool makes of The Office, its shape checked; the values are JSON. */
export type ToolCall =
  | { readonly call: "data.get"; readonly name: string }
  | {
      readonly call: "data.set";
      readonly name: string;
      readonly value: unknown;
      readonly ifRevision?: number | undefined;
    }
  | {
      readonly call: "data.delete";
      readonly name: string;
      readonly ifRevision?: number | undefined;
    }
  | { readonly call: "data.list"; readonly startsWith: string }
  | { readonly call: "data.read-to-convert" }
  | {
      readonly call: "data.convert";
      readonly revision: number;
      readonly values: Readonly<Record<string, unknown>>;
    }
  | {
      readonly call: "fetch";
      readonly request: ToolRequest;
      /** The name of the secret it goes with. */
      readonly secret?: string | undefined;
    }
  | OfficeRead
  | RepositoryRead
  | ThreadOrAttachmentRead
  | InstalledAppRead
  | OfficeCreate
  | OfficeWorkChange
  | ToolPeopleCall
  | ToolFilesCall
  | ToolTellingCall;
