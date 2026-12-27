/** How much is answered at a time, and how large a file may be (spec §2.19.1, "Threads and Attachments"). */
export const MESSAGES_A_PAGE = 100;
export const ATTACHMENT_TEXT_LENGTH = 200_000;
export const ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;

/** What holds the Threads a tool reads; a chat is on neither, so none names it. */
export interface ThreadHome {
  readonly kind: "task" | "initiative";
  readonly id: string;
}

export interface AttachmentHome {
  readonly kind: "task" | "idea" | "initiative";
  readonly id: string;
}

/** What a tool reads of Threads and Attachments (spec §2.19.1, "Threads and Attachments"). */
export type ThreadOrAttachmentRead =
  | { readonly call: "threads.list"; readonly of: ThreadHome }
  | {
      readonly call: "threads.messages";
      readonly thread: string;
      /** The last message of the page before. */
      readonly after?: string | undefined;
    }
  | { readonly call: "attachments.list"; readonly of: AttachmentHome }
  | { readonly call: "attachments.zip-files"; readonly id: string }
  | {
      readonly call: "attachments.text";
      readonly id: string;
      readonly zipFile?: string | undefined;
      /** The character it starts at, counted from 0. */
      readonly from: number;
    }
  | { readonly call: "attachments.file"; readonly id: string };

export interface ThreadLine {
  readonly id: string;
  readonly kind: "person" | "stage" | "consultation";
  readonly title: string | null;
  readonly person: string;
  readonly startedAt: Date;
}

export interface MessageLine {
  readonly id: string;
  readonly at: Date;
  readonly writtenBy: string;
  readonly text: string;
}

export interface AttachmentLine {
  readonly id: string;
  readonly kind: "document" | "image" | "file" | "link" | "files-space-link";
  readonly name: string;
  readonly mediaType: string | null;
  readonly size: number | null;
  readonly address: string | null;
  readonly addedAt: Date;
}

export interface ZipFileLine {
  readonly path: string;
  readonly size: number;
}

/** Whether the read opens an Attachment's file, which may take tens of MB of memory. */
export function opensAttachment({ call }: ThreadOrAttachmentRead): boolean {
  return call.startsWith("attachments.") && call !== "attachments.list";
}

/** What each read answers, null for a record that isn't there for this tool. */
export type ThreadOrAttachmentAnswer =
  | { readonly threads: readonly ThreadLine[] | null }
  | { readonly messages: readonly MessageLine[] | null; readonly next: string | null }
  | { readonly attachments: readonly AttachmentLine[] | null }
  | { readonly files: readonly ZipFileLine[] | null }
  | { readonly text: string | null; readonly next: number | null }
  | { readonly file: { readonly bytes: Uint8Array; readonly size: number } | null };

export function isThreadOrAttachmentRead(call: {
  readonly call: string;
}): call is ThreadOrAttachmentRead {
  return call.call.startsWith("threads.") || call.call.startsWith("attachments.");
}
