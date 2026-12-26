import type { OfficeRead } from "./office-read.js";
import type { OfficeCreate } from "./tool-create.js";

/** Why a tool's call is refused, for the tool's code (spec §2.19, "The way in"). */
export type ToolCallRefusalCode =
  | "not-allowed"
  | "asked-and-declined"
  | "address-refused"
  | "limit"
  | "switched-off"
  | "alarm"
  | "reload-first"
  | "convert-first"
  | "no-answer"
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
  | { readonly call: "fetch"; readonly request: ToolRequest }
  | OfficeRead
  | OfficeCreate;
