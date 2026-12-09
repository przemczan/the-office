// The words of Work's Files space links (spec §2.17, "Linking files and folders"), as its tables
// keep them: text with no CHECK, so a later value needs no contracting migration.

/** The text of a record that can mention a file or folder. */
export type MentioningRecordKind =
  "description" | "idea-notes" | "initiative-outcome" | "plan" | "handover-note";

/** The work whose History shows an Agent's changes (spec §2.17, "Changes on the work's History"). */
export type ChangedWorkKind = "task" | "initiative";

/** One change an Agent made in a Files space, the file it changed by its link's address. */
export interface FilesSpaceWorkChange {
  readonly change: string;
  readonly filesSpaceId: string;
  readonly entryId: string | null;
  readonly path: string | null;
  readonly toPath: string | null;
}
