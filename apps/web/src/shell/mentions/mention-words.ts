import {
  filesSpaceEntryPath,
  recordPath,
  type Decision,
  type FilesSpaceSearchHit,
  type Idea,
  type Initiative,
  type ProjectSpace,
  type TaskSummary,
} from "@the-office/contracts";
import { filesSpaceWhereWords, folderPathOf } from "../files-spaces/files-space-link-words.ts";
import { ENTRY_KIND_ICONS, entryKindShown } from "../files-spaces/files-space-words.ts";

/** The kinds of record a message can mention, in the UI's words. */
export const MENTION_KINDS = {
  task: { word: "Task", icon: "square-check-big" },
  initiative: { word: "Initiative", icon: "flag" },
  decision: { word: "Decision", icon: "circle-help" },
  idea: { word: "Idea", icon: "lightbulb" },
  server: { word: "Server", icon: "server" },
  "installed-app": { word: "Installed app", icon: "layout-grid" },
  "shelf-tool": { word: "tool", icon: "wrench" },
} as const;

export type MentionKind = keyof typeof MENTION_KINDS;

/** A record the `@` picker offers: its kind, the words it shows, and the link it writes. */
export interface Mentionable {
  readonly kind: MentionKind;
  readonly label: string;
  readonly path: string;
}

/** A record, file or folder a draft mentions: the words after its `@`, and the page they link to. */
export type PickedMention = Pick<Mentionable | FileMentionable, "label" | "path">;

/** The picker's name, and the composer's `@` button's (spec screens/thread.md, "Mentions"). */
export const MENTION_PICKER_NAME = "Mention a record or file";

/** The heading of the files and folders the picker offers after the records. */
export const FILES_GROUP = "Files";

/** A file or folder of a Files space the `@` picker offers: its name, where it is, and its link. */
export interface FileMentionable {
  readonly kind: "file" | "folder";
  readonly label: string;
  readonly path: string;
  readonly icon: string;
  /** "<Files space> › <folder path>", the folder it is in. */
  readonly where: string;
}

/**
 * What the `@` picker writes for the page open beside the chat drawer (spec §2.4): a message that
 * still holds it goes with that page's record.
 */
export const OPEN_PAGE_MENTION = "open page";

/** Whether the picker offers the Open page for the query: by its words, or as the current page. */
export function offersOpenPage(query: string): boolean {
  const words = query.trim().toLowerCase();
  return OPEN_PAGE_MENTION.startsWith(words) || "current page".startsWith(words);
}

const OPEN_PAGE_MENTIONED = new RegExp(`(?:^|\\s)@${OPEN_PAGE_MENTION}(?![\\p{L}\\p{N}_-])`, "iu");

/** Whether a message mentions the Open page, as `@open page` standing on its own, in any case. */
export function mentionsOpenPage(text: string): boolean {
  return OPEN_PAGE_MENTIONED.test(text);
}

/** The `@` being typed before the caret: where it starts, and what follows it so far. */
export interface MentionQuery {
  readonly start: number;
  readonly query: string;
}

/** How many records the picker shows at once (prototypes/app/conversation.js). */
export const MENTIONS_SHOWN = 8;

/**
 * The `@` the user is typing at the caret, if any: one at the start or after a space, followed by
 * up to 40 characters on the same line.
 */
export function mentionQueryAt(text: string, caret: number): MentionQuery | undefined {
  const match = /(?:^|\s)@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  if (!match) return undefined;
  const query = match[1] ?? "";
  return { start: caret - query.length - 1, query };
}

/** The Tasks, Initiatives, open Decisions and Ideas a message can mention; dropped ones are left out. */
export function mentionables(
  tasks: readonly TaskSummary[],
  initiatives: readonly Initiative[],
  decisions: readonly Decision[],
  ideas: readonly Idea[],
): Mentionable[] {
  const titleOf = (taskId: string): string =>
    tasks.find(({ id }) => id === taskId)?.title ?? "a Task";
  return [
    ...tasks
      .filter(({ state }) => state !== "dropped")
      .map(({ id, title }) => ({
        kind: "task" as const,
        label: title,
        path: recordPath({ kind: "task", taskId: id }),
      })),
    ...initiatives
      .filter(({ state }) => state !== "dropped")
      .map(({ id, name }) => ({
        kind: "initiative" as const,
        label: name,
        path: recordPath({ kind: "initiative", initiativeId: id }),
      })),
    // A Decision is mentioned by its Task's link, so one on no Task, about an Initiative as a
    // whole in its Thread, is left out; a call made from a chat never waits on the user here.
    ...decisions.flatMap(({ id, taskId, threadId }) =>
      taskId === null
        ? []
        : [
            {
              kind: "decision" as const,
              label: `Decision on ${titleOf(taskId)}`,
              path: recordPath({ kind: "decision", taskId, threadId, decisionId: id }),
            },
          ],
    ),
    ...ideas
      .filter(({ state }) => state !== "dropped")
      .map(({ id, title }) => ({
        kind: "idea" as const,
        label: title,
        path: recordPath({ kind: "idea", ideaId: id }),
      })),
  ];
}

/** The records whose words hold the query, or whose kind starts with it. */
export function matchingMentionables(
  records: readonly Mentionable[],
  query: string,
): Mentionable[] {
  const words = query.trim().toLowerCase();
  return records
    .filter(
      ({ kind, label }) =>
        label.toLowerCase().includes(words) ||
        MENTION_KINDS[kind].word.toLowerCase().startsWith(words),
    )
    .slice(0, MENTIONS_SHOWN);
}

/** How many files and folders the picker shows at once. */
export const FILES_SHOWN = 5;

/**
 * The files and folders search found, as the picker offers them: those inside the work's Project
 * spaces first, each group in search's order, best first.
 */
export function fileMentionables(
  hits: readonly FilesSpaceSearchHit[],
  projectSpaces: readonly Pick<ProjectSpace, "filesSpaceId" | "path">[],
): FileMentionable[] {
  const inProjectSpace = ({ entry }: FilesSpaceSearchHit): boolean =>
    projectSpaces.some(
      ({ filesSpaceId, path }) =>
        filesSpaceId === entry.filesSpaceId &&
        path !== null &&
        (path === "" || entry.path === path || entry.path.startsWith(`${path}/`)),
    );
  return [...hits.filter(inProjectSpace), ...hits.filter((hit) => !inProjectSpace(hit))]
    .slice(0, FILES_SHOWN)
    .map(({ filesSpaceName, entry }) => ({
      kind: entry.kind,
      label: entry.name,
      path: filesSpaceEntryPath({
        kind: entry.kind,
        filesSpaceId: entry.filesSpaceId,
        entryId: entry.id,
      }),
      icon: ENTRY_KIND_ICONS[entryKindShown(entry)],
      where: filesSpaceWhereWords(filesSpaceName, folderPathOf(entry.path)),
    }));
}

/**
 * The message as sent: each record, file or folder picked with `@` and still in the text becomes a
 * Markdown link to its page, which The Office reads as a mention. Picks sharing a label, as two
 * README.md in different folders, link the label's places in the text in the order they were
 * picked, the last one again for any place after; a label already a link's words stays as it is.
 */
export function withMentionLinks(draft: string, picked: readonly PickedMention[]): string {
  if (picked.length === 0) return draft;
  const pathsOf = new Map<string, string[]>();
  for (const { label, path } of picked) pathsOf.set(label, [...(pathsOf.get(label) ?? []), path]);
  const linkedSoFar = new Map<string, number>();
  // One pass, the longest label first, so a label inside another's is never linked in its place.
  const labels = [...pathsOf.keys()].toSorted((first, second) => second.length - first.length);
  const pattern = new RegExp(`@(${labels.map(escapedForPattern).join("|")})`, "g");
  return draft.replace(pattern, (mention: string, label: string, at: number) => {
    if (draft[at - 1] === "[" && draft.startsWith("](", at + mention.length)) return mention;
    const paths = pathsOf.get(label) ?? [];
    const linked = linkedSoFar.get(label) ?? 0;
    linkedSoFar.set(label, linked + 1);
    const path = paths[Math.min(linked, paths.length - 1)] ?? "";
    return `[@${escapedForMarkdown(label)}](${path})`;
  });
}

function escapedForPattern(label: string): string {
  return label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapedForMarkdown(label: string): string {
  return label.replace(/[\\[\]]/g, "\\$&");
}
