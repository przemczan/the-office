import { z } from "zod";

/**
 * A record of The Office a chat message can mention (spec §2.4), by the link to its page: the web
 * builds the links, and the service reads the ones in a message to give the Agent their records.
 */
export type RecordLink =
  | { readonly kind: "task"; readonly taskId: string }
  | { readonly kind: "initiative"; readonly initiativeId: string }
  | { readonly kind: "idea"; readonly ideaId: string }
  | {
      readonly kind: "decision";
      readonly taskId: string;
      /** The Thread the Decision was asked in, which the Task page shows first. */
      readonly threadId: string | undefined;
      readonly decisionId: string;
    }
  | { readonly kind: "server"; readonly serverId: string }
  | {
      readonly kind: "installed-app";
      readonly projectId: string;
      readonly installedAppId: string;
    }
  | { readonly kind: "shelf-tool"; readonly toolId: string };

/** The path of the record's page in the web app. */
export function recordPath(link: RecordLink): string {
  switch (link.kind) {
    case "task":
      return `/tasks/${link.taskId}`;
    case "initiative":
      return `/work/initiatives/${link.initiativeId}`;
    case "idea":
      return `/work/ideas?idea=${link.ideaId}`;
    case "decision": {
      const thread = link.threadId === undefined ? "" : `taskThread=${link.threadId}&`;
      return `/tasks/${link.taskId}?${thread}decision=${link.decisionId}`;
    }
    case "server":
      return `/servers/${link.serverId}`;
    case "installed-app":
      return `/projects/${link.projectId}/installed-apps/${link.installedAppId}`;
    case "shelf-tool":
      return `/tools/${link.toolId}`;
  }
}

/** The record a link points to, or undefined for any other link. Takes a path or a full URL. */
export function recordLinkOf(href: string): RecordLink | undefined {
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return undefined;
  }
  const taskId = TASK_PATH.exec(url.pathname)?.[1];
  if (taskId !== undefined && isUuid(taskId)) {
    const decisionId = url.searchParams.get("decision");
    if (decisionId === null) return { kind: "task", taskId };
    if (!isUuid(decisionId)) return undefined;
    const threadId = url.searchParams.get("taskThread");
    return {
      kind: "decision",
      taskId,
      threadId: threadId !== null && isUuid(threadId) ? threadId : undefined,
      decisionId,
    };
  }
  const initiativeId = INITIATIVE_PATH.exec(url.pathname)?.[1];
  if (initiativeId !== undefined && isUuid(initiativeId))
    return { kind: "initiative", initiativeId };
  const ideaId = url.searchParams.get("idea");
  if (IDEAS_PATH.test(url.pathname) && ideaId !== null && isUuid(ideaId)) {
    return { kind: "idea", ideaId };
  }
  const serverId = SERVER_PATH.exec(url.pathname)?.[1];
  if (serverId !== undefined && isUuid(serverId)) return { kind: "server", serverId };
  const [, projectId, installedAppId] = INSTALLED_APP_PATH.exec(url.pathname) ?? [];
  if (projectId !== undefined && installedAppId !== undefined && isUuid(installedAppId)) {
    return { kind: "installed-app", projectId, installedAppId };
  }
  const toolId = SHELF_TOOL_PATH.exec(url.pathname)?.[1];
  if (toolId !== undefined && isUuid(toolId)) return { kind: "shelf-tool", toolId };
  return undefined;
}

/**
 * The records a message links to, each once, in the order first linked: Markdown links, as the
 * `@` picker writes them, and pasted URLs alike.
 */
export function recordLinksIn(text: string): RecordLink[] {
  const found = new Map<string, RecordLink>();
  for (const [candidate] of text.matchAll(LINK_CANDIDATE)) {
    // A pasted URL may end a sentence: its punctuation isn't part of it.
    const link = recordLinkOf(candidate.replace(/[.,;:!?]+$/, ""));
    if (link && !found.has(recordKey(link))) found.set(recordKey(link), link);
  }
  return [...found.values()];
}

function recordKey(link: RecordLink): string {
  switch (link.kind) {
    case "task":
      return `task:${link.taskId}`;
    case "initiative":
      return `initiative:${link.initiativeId}`;
    case "idea":
      return `idea:${link.ideaId}`;
    case "decision":
      return `decision:${link.decisionId}`;
    case "server":
      return `server:${link.serverId}`;
    case "installed-app":
      return `installed-app:${link.installedAppId}`;
    case "shelf-tool":
      return `shelf-tool:${link.toolId}`;
  }
}

/**
 * A file or folder of a Files space a text links (spec §2.17, "Linking files and folders"): by its
 * page's address, the Files space's id and the entry's, never its path.
 */
export interface FilesSpaceEntryLink {
  readonly kind: "file" | "folder";
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/** The path of the file's or folder's page in the web app. */
export function filesSpaceEntryPath(link: FilesSpaceEntryLink): string {
  const part = link.kind === "folder" ? "folders" : "files";
  return `/files-spaces/${link.filesSpaceId}/${part}/${link.entryId}`;
}

/** The file or folder a link points to, or undefined for any other link. Takes a path or a full URL. */
export function filesSpaceEntryLinkOf(href: string): FilesSpaceEntryLink | undefined {
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return undefined;
  }
  const match = FILES_SPACE_ENTRY_PATH.exec(url.pathname);
  if (match === null) return undefined;
  const [, filesSpaceId = "", part, entryId = ""] = match;
  if (!isUuid(filesSpaceId) || !isUuid(entryId)) return undefined;
  return { kind: part === "folders" ? "folder" : "file", filesSpaceId, entryId };
}

/**
 * The files and folders a text links to, each once by its entry's id, in the order first linked:
 * Markdown links, as the `@` picker and Agents write them, and pasted URLs alike. A path written
 * as text links nothing.
 */
export function filesSpaceEntryLinksIn(text: string): FilesSpaceEntryLink[] {
  const found = new Map<string, FilesSpaceEntryLink>();
  for (const [candidate] of text.matchAll(FILES_SPACE_LINK_CANDIDATE)) {
    const link = filesSpaceEntryLinkOf(candidate.replace(/[.,;:!?]+$/, ""));
    if (link && !found.has(link.entryId)) found.set(link.entryId, link);
  }
  return [...found.values()];
}

/** Resolves paths; a full URL keeps its own origin, which the records don't depend on. */
const BASE = "http://the-office.invalid";
const TASK_PATH = /^\/tasks\/([^/]+)\/?$/;
const INITIATIVE_PATH = /^\/work\/initiatives\/([^/]+)\/?$/;
const IDEAS_PATH = /^\/work\/ideas\/?$/;
/** A Server's page, also at its address from when Servers was a section of Settings. */
const SERVER_PATH = /^(?:\/settings)?\/servers\/([^/]+)\/?$/;
/** An Installed app's page, on any of its tabs. */
const INSTALLED_APP_PATH = /^\/projects\/([^/]+)\/installed-apps\/([^/]+)(?:\/[^/]+)?\/?$/;
/** A Shelf tool's page, on any of its tabs. */
const SHELF_TOOL_PATH = /^\/tools\/([^/]+)(?:\/.*)?$/;
const FILES_SPACE_ENTRY_PATH = /^\/files-spaces\/([^/]+)\/(files|folders)\/([^/]+)\/?$/;
/** A path or URL up to the next space, bracket or quote, where Markdown and prose end a link. */
const LINK_CANDIDATE =
  /(?:https?:\/\/[^\s/()<>[\]"']+)?\/(?:tasks|tools|work\/(?:ideas|initiatives)|(?:settings\/)?servers|projects\/[^\s/()<>[\]"']+\/installed-apps)[^\s()<>[\]"']*/g;

const FILES_SPACE_LINK_CANDIDATE =
  /(?:https?:\/\/[^\s/()<>[\]"']+)?\/files-spaces\/[^\s()<>[\]"']*/g;

const uuidSchema = z.uuid();

function isUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}
