import { z } from "zod";
import { shelfToolCreateCallSchemas, type ShelfToolCreateAnswers } from "./shelf-tool-creates.js";
import { shelfToolFilesCallSchemas, type ShelfToolFilesAnswers } from "./shelf-tool-files.js";
import {
  shelfToolInstalledAppCallSchemas,
  type ShelfToolInstalledAppAnswers,
} from "./shelf-tool-installed-apps.js";
import {
  shelfToolTellingCallSchemas,
  type ShelfToolTellingAnswers,
} from "./shelf-tool-notifications.js";
import {
  shelfToolQuestionCallSchemas,
  type ShelfToolQuestionAnswers,
} from "./shelf-tool-questions.js";
import { shelfToolReadCallSchemas, type ShelfToolReadAnswers } from "./shelf-tool-reads.js";
import {
  shelfToolRepositoryCallSchemas,
  type ShelfToolRepositoryAnswers,
} from "./shelf-tool-repository.js";
import { shelfToolRequestSchema } from "./shelf-tool-requests.js";
import {
  shelfToolThreadAndAttachmentCallSchemas,
  type ShelfToolThreadAndAttachmentAnswers,
} from "./shelf-tool-threads-and-attachments.js";
import {
  shelfToolWorkChangeCallSchemas,
  type ShelfToolWorkChangeAnswers,
} from "./shelf-tool-work-changes.js";

// The one channel between a Shelf tool and The Office (spec 2.19, "The way in"): each call a tool
// makes, what it answers, and why it may be refused. `office.js` speaks it, and the service checks it.

/** How long a saved value's name may be, how much one value holds, and how much a tool keeps. */
export const SHELF_TOOL_VALUE_NAME_MAX_LENGTH = 200;
export const SHELF_TOOL_VALUE_MAX_BYTES = 1024 * 1024;
export const SHELF_TOOL_DATA_MAX_BYTES = 20 * 1024 * 1024;
export const SHELF_TOOL_DATA_MAX_VALUES = 10_000;

const valueNameSchema = z.string();
/** A saved value. It came as JSON, so all there is to check is that one was given. */
const valueSchema = z
  .unknown()
  .refine((value) => value !== undefined, "A saved value is anything JSON holds, not undefined.");
/** The value's revision the change was made from: 0 when there was none; left out, any. */
const ifRevisionSchema = z.int().nonnegative().optional();
const revisionSchema = z.int().nonnegative();

/** Each call a tool makes of the service. What isn't one of these is refused as `wrong-call`. */
export const shelfToolCallSchema = z.discriminatedUnion("call", [
  z.strictObject({ call: z.literal("data.get"), name: valueNameSchema }),
  z.strictObject({
    call: z.literal("data.set"),
    name: valueNameSchema,
    value: valueSchema,
    ifRevision: ifRevisionSchema,
  }),
  z.strictObject({
    call: z.literal("data.delete"),
    name: valueNameSchema,
    ifRevision: ifRevisionSchema,
  }),
  z.strictObject({ call: z.literal("data.list"), startsWith: z.string().default("") }),
  /** What `office.data.convert` starts from: every value, when the version needs them converted. */
  z.strictObject({ call: z.literal("data.read-to-convert") }),
  /** Every value in the version's new shape, saved whole unless the data changed since `revision`. */
  z.strictObject({
    call: z.literal("data.convert"),
    revision: revisionSchema,
    values: z.record(z.string(), valueSchema),
  }),
  z.strictObject({
    call: z.literal("fetch"),
    address: z.string(),
    method: z.string().default("GET"),
    headers: z.array(z.tuple([z.string(), z.string()])).default([]),
    /** The body in base64; null for none. */
    body: z.base64().nullable().default(null),
    /** The name of one of the version's secrets, which The Office adds; the tool never has its value. */
    secret: z.string().optional(),
  }),
  ...shelfToolReadCallSchemas,
  ...shelfToolRepositoryCallSchemas,
  ...shelfToolThreadAndAttachmentCallSchemas,
  ...shelfToolInstalledAppCallSchemas,
  ...shelfToolCreateCallSchemas,
  ...shelfToolWorkChangeCallSchemas,
  ...shelfToolQuestionCallSchemas,
  ...shelfToolFilesCallSchemas,
  ...shelfToolTellingCallSchemas,
]);
export type ShelfToolCall = z.infer<typeof shelfToolCallSchema>;

/** What each call answers, by its name. */
export interface ShelfToolCallAnswers
  extends
    ShelfToolReadAnswers,
    ShelfToolRepositoryAnswers,
    ShelfToolThreadAndAttachmentAnswers,
    ShelfToolInstalledAppAnswers,
    ShelfToolCreateAnswers,
    ShelfToolWorkChangeAnswers,
    ShelfToolQuestionAnswers,
    ShelfToolFilesAnswers,
    ShelfToolTellingAnswers {
  readonly "data.get": { readonly value?: unknown; readonly revision: number };
  /** `saved` is false when the value changed since `ifRevision`. */
  readonly "data.set": { readonly saved: boolean };
  readonly "data.delete": { readonly saved: boolean };
  readonly "data.list": { readonly names: readonly string[] };
  readonly "data.read-to-convert":
    | { readonly needed: false }
    | {
        readonly needed: true;
        /** The shape the values have now, the `dataFormat` of the version that saved them. */
        readonly from: number;
        readonly revision: number;
        readonly values: Readonly<Record<string, unknown>>;
      };
  readonly "data.convert": { readonly saved: boolean };
  readonly fetch: {
    readonly status: number;
    readonly headers: readonly (readonly [string, string])[];
    /** The body in base64. */
    readonly body: string;
    /** The address that answered, after any redirect. */
    readonly address: string;
  };
}

/** Why a call was refused, for the tool's code; the words beside it are for the user. */
export const shelfToolCallRefusalCodeSchema = z.enum([
  /** Access the tool lacks, which a user could give. */
  "not-allowed",
  /** The access is allowed, but no user picked a Project for it yet. */
  "no-projects",
  /** The access is allowed, but no user picked an Installed app for it yet. */
  "no-installed-apps",
  /** The access is allowed, but no user picked a person for it yet. */
  "no-people",
  /** What it asked to read can't be read, such as a Project not on GitHub; the words say why. */
  "not-available",
  /** The tool names its sites, and this one isn't among those it may reach. */
  "site-not-named",
  /** The request names a secret that is for another site. */
  "secret-not-for-site",
  /** The user typed no value for the secret yet. */
  "secret-not-set",
  /** The user chose not to have it done, such as Don't create it, or didn't answer. */
  "asked-and-declined",
  /** An address no tool ever reaches, whatever it is allowed. */
  "address-refused",
  /** Past a limit of size, number or time. */
  "limit",
  "switched-off",
  /** The fire alarm is on: ASAP nothing is created or changed, and under any way no Installed app is read, nobody asked and no Task started. */
  "alarm",
  /** This is a test instance of The Office, which connects to no Server and runs no session. */
  "test-instance",
  /** The version open no longer goes with the data or the version in use: a reload opens one that does. */
  "reload-first",
  /** The data has an older shape than the version open reads: `office.data.convert` comes first. */
  "convert-first",
  /** The request was sent, or tried, and nothing usable came back. */
  "no-answer",
  /** No folder is chosen for tools yet, so the tool has none of its own. */
  "files-not-set",
  /** The storage its folder is on doesn't answer. */
  "files-unreachable",
  /** Its Files space is being copied, or its folder moved: it reads, and writes later. */
  "files-read-only",
  /** The storage is full. */
  "files-full",
  /** Its folder is gone, until the user has The Office make a new one; never a path inside it. */
  "files-gone",
  /** The file, Task or Idea isn't as the tool read it, or something is there it didn't know of. */
  "changed-since",
  /** The call itself is wrong: the tool's code needs a fix. */
  "wrong-call",
]);
export type ShelfToolCallRefusalCode = z.infer<typeof shelfToolCallRefusalCodeSchema>;

/**
 * POST /shelf-tools/:id/calls, its body. The tool's id, its version and `page` are The Office's own
 * page's words, never the tool's; `call` is what the tool sent, checked by `shelfToolCallSchema`.
 * `page` names this opening of the tool, so its own changes of the data aren't told back to it.
 */
export const shelfToolCallRequestSchema = z.object({
  version: z.int().positive(),
  page: z.uuid(),
  call: z.unknown(),
});
export type ShelfToolCallRequest = z.infer<typeof shelfToolCallRequestSchema>;

export const shelfToolCallRefusedSchema = z.object({
  refusal: z.object({ code: shelfToolCallRefusalCodeSchema, message: z.string() }),
});
export type ShelfToolCallRefused = z.infer<typeof shelfToolCallRefusedSchema>;

/** What GET /shelf-tools/:toolId/files/entry answers: the file to open, or why it doesn't, for the tool to read. */
export const shelfToolFileToOpenSchema = z.union([
  shelfToolCallRefusedSchema,
  z.object({ filesSpaceId: z.uuid(), entryId: z.uuid() }),
]);
export type ShelfToolFileToOpen = z.infer<typeof shelfToolFileToOpenSchema>;

/** How a tool's call ended: answered, or refused with why, for the tool to read. */
export const shelfToolCallOutcomeSchema = z.union([
  shelfToolCallRefusedSchema,
  z.object({ answer: z.unknown() }),
]);
export type ShelfToolCallOutcome = z.infer<typeof shelfToolCallOutcomeSchema>;

/**
 * What POST /shelf-tools/:id/calls answers: how the call ended or, with `asked`, that the user
 * answers first. The Office's page asks them, while the tool goes on waiting and isn't told.
 */
export const shelfToolCallResponseSchema = z.union([
  z.object({ asked: shelfToolRequestSchema }),
  shelfToolCallOutcomeSchema,
]);
export type ShelfToolCallResponse = z.infer<typeof shelfToolCallResponseSchema>;
