import {
  NOTIFICATION_TIME,
  type Channel,
  type Duty,
  type Notification,
  type NotificationRouting,
  type Project,
  type Role,
  type Task,
} from "@the-office/contracts";
import { pageOfRecord } from "../shelf-tools/page-of-record.ts";
import { namedTimeWords } from "../time.ts";
import type { NotificationLink, NotificationPerson } from "./notification-channel.ts";
import { needsYouWords } from "./now-words.ts";

/** The product's name: who speaks when no person does, and the tab's title while nothing waits. */
export const OFFICE_TITLE = "The Office";

/**
 * Where opening a Notification goes: the Task or the Initiative it is about (for a Decision on no
 * Task, the Initiative's Thread it waits in, at its card), a test instance's row in the Test
 * instances fold of its Initiative or, linked to none, its Project's Test targets, an Action run's
 * log in its Action's History, Work › CI runs for a failed CI run about no Task, an Experiment's page, Settings › Updates for an Office update, a Files space at its root
 * for one Unreachable or full, a Shelf tool's record, a person's Thread a tool started over Now, or Now for the Office's own state, with the chat of the person who speaks over it, and for the
 * Stages waiting for a Stand-in Engine, whose card is in Now's Needs you.
 */
export type NotificationTarget =
  | { readonly to: "/tasks/$taskId"; readonly params: { readonly taskId: string } }
  | {
      readonly to: "/work/initiatives/$initiativeId";
      readonly params: { readonly initiativeId: string };
      readonly search?:
        | { readonly initiativeThread: string; readonly decision?: string }
        | { readonly testInstance: string };
    }
  | {
      readonly to: "/projects/$projectId/test-targets";
      readonly params: { readonly projectId: string };
      readonly search: { readonly testInstance: string };
    }
  | {
      readonly to: "/projects/$projectId/actions/$actionKey";
      readonly params: { readonly projectId: string; readonly actionKey: string };
      readonly search: { readonly run: string };
    }
  | {
      readonly to: "/projects/$projectId/routines/$routineId";
      readonly params: { readonly projectId: string; readonly routineId: string };
    }
  | { readonly to: "/work/ci" }
  | {
      readonly to: "/work/experiments/$experimentId";
      readonly params: { readonly experimentId: string };
    }
  | { readonly to: "/now"; readonly search?: { readonly chat: string; readonly thread?: string } }
  | { readonly to: "/settings/updates" }
  | {
      readonly to: "/files-spaces/$filesSpaceId";
      readonly params: { readonly filesSpaceId: string };
    }
  | { readonly to: "/work/ideas"; readonly search: { readonly idea: string } }
  | {
      readonly to: "/tools/$toolId" | "/tools/$toolId/record";
      readonly params: { readonly toolId: string };
    };

/**
 * An Office kind opens Now even when it opens its speaker's chat, since opening Now is what
 * handles the 5-hour window's (spec §2.7 Defaults). What gathers others opens Now too, where Needs
 * you and Since you left show them.
 */
export function targetOf({
  pointsTo,
  roleKey,
}: Pick<Notification, "pointsTo" | "roleKey">): NotificationTarget {
  if (pointsTo.kind === "office") {
    return roleKey ? { to: "/now", search: { chat: roleKey } } : { to: "/now" };
  }
  if (pointsTo.kind === "since-you-left" || pointsTo.kind === "stand-in-choice") {
    return { to: "/now" };
  }
  if (pointsTo.kind === "office-update") return { to: "/settings/updates" };
  if (pointsTo.kind === "files-space") {
    return { to: "/files-spaces/$filesSpaceId", params: { filesSpaceId: pointsTo.filesSpaceId } };
  }
  if (pointsTo.kind === "shelf-tool") {
    return { to: "/tools/$toolId/record", params: { toolId: pointsTo.toolId } };
  }
  if (pointsTo.kind === "tool-thread") {
    return { to: "/now", search: { chat: pointsTo.roleKey, thread: pointsTo.threadId } };
  }
  if (pointsTo.kind === "tool-message") return toolMessageTarget(pointsTo);
  if (pointsTo.kind === "initiative") {
    const { initiativeId, threadId, decisionId } = pointsTo;
    return {
      to: "/work/initiatives/$initiativeId",
      params: { initiativeId },
      ...(threadId !== undefined && {
        search: {
          initiativeThread: threadId,
          ...(decisionId !== undefined && { decision: decisionId }),
        },
      }),
    };
  }
  if (pointsTo.kind === "test-instance") {
    const { instanceId, projectId, initiativeId } = pointsTo;
    const search = { testInstance: instanceId };
    return initiativeId === undefined
      ? { to: "/projects/$projectId/test-targets", params: { projectId }, search }
      : { to: "/work/initiatives/$initiativeId", params: { initiativeId }, search };
  }
  if (pointsTo.kind === "action-run") {
    const { runId, projectId, actionKey } = pointsTo;
    return {
      to: "/projects/$projectId/actions/$actionKey",
      params: { projectId, actionKey },
      search: { run: runId },
    };
  }
  if (pointsTo.kind === "experiment") {
    const { experimentId } = pointsTo;
    return { to: "/work/experiments/$experimentId", params: { experimentId } };
  }
  if (pointsTo.kind === "routine") {
    const { projectId, routineId } = pointsTo;
    return { to: "/projects/$projectId/routines/$routineId", params: { projectId, routineId } };
  }
  if (pointsTo.taskId === undefined) return { to: "/work/ci" };
  return { to: "/tasks/$taskId", params: { taskId: pointsTo.taskId } };
}

/** The record a tool's own Notification names, or else the tool. */
export function toolMessageTarget({
  tool,
  opens,
}: Pick<
  Extract<Notification["pointsTo"], { readonly kind: "tool-message" }>,
  "tool" | "opens"
>): NotificationTarget {
  switch (opens.kind) {
    case "task":
    case "initiative":
    case "idea":
      return pageOfRecord(opens);
    default:
      return { to: "/tools/$toolId", params: { toolId: tool.id } };
  }
}

/** The page outside The Office a Notification links besides what it opens: a failed CI run's. */
export function linkOf({ pointsTo }: Pick<Notification, "pointsTo">): NotificationLink | undefined {
  return pointsTo.kind === "ci-run" ? { label: "Open the CI run", url: pointsTo.url } : undefined;
}

/** The channels in the browser; the phone is pushed to by the service. */
const BROWSER_CHANNELS: readonly Channel[] = ["in-app", "desktop"];

/**
 * "Service down", which the web raises itself since the service can't while the web has lost it:
 * from whoever holds Default person to talk to, or the Caretaker while nobody does, as the
 * service's Office kinds are; to the browser's channels the user's routing last read gives it. It
 * runs while the service is out of reach, so it reads only what was read before, never fetching.
 */
export function serviceDown(
  duties: readonly Duty[] | undefined,
  roles: readonly Role[] | undefined,
  routing: NotificationRouting | undefined,
): Notification {
  const speaker = officeSpeaker(duties, roles);
  const routed = routing?.["office.down.service"];
  // Until the routing is read, ticket 20's default: in-app and the desktop.
  const channels = routed
    ? BROWSER_CHANNELS.filter((channel) => routed[channel].on)
    : BROWSER_CHANNELS;
  return {
    id: "service-down",
    kind: "office.down.service",
    roleKey: speaker ?? null,
    line: speaker
      ? "I lost touch with the service and am reconnecting."
      : "The Office lost its service and is reconnecting.",
    pointsTo: { kind: "office" },
    channels: [...channels],
    // The service's down only while the web lost it, so its quiet hours can't hold this one.
    held: [],
    raisedAt: new Date(0).toISOString(),
  };
}

/**
 * Who the Office kinds come from (spec §2.7): the holder of Default person to talk to, else the
 * Caretaker; undefined, so The Office speaks, until the duties and the Roles were read.
 */
function officeSpeaker(
  duties: readonly Duty[] | undefined,
  roles: readonly Role[] | undefined,
): string | undefined {
  const holding = duties?.find(({ key }) => key === "default-person-to-talk-to");
  if (!holding || !roles) return undefined;
  return holding.holder?.roleKey ?? roles.find(({ builtIn }) => builtIn)?.key;
}

/** "(3) The Office" while Needs you holds items, so a tab in the background shows them. */
export function tabTitle(needsYou: number): string {
  return needsYou === 0 ? OFFICE_TITLE : `(${needsYou}) ${OFFICE_TITLE}`;
}

/** "3 need you": the title a blinking tab alternates with its steady one. */
export function blinkingTabTitle(needsYou: number): string {
  return `${needsYou} ${needsYouWords(needsYou)}`;
}

/** The person who speaks; undefined when The Office does (spec §2.7 Defaults). */
export function personOf(
  notification: Pick<Notification, "roleKey">,
  roles: readonly Role[] | undefined,
): NotificationPerson | undefined {
  const role = roles?.find(({ key }) => key === notification.roleKey);
  return role && { roleKey: role.key, name: role.card.name };
}

/**
 * "Add a filter · Billing": the Task and its Project, when the Notification is about a Task;
 * "Billing", the Project alone, when it is about a Project's record with no title, as a test
 * instance.
 */
export function aboutLine(
  about: Pick<Task, "title" | "projectId"> | Pick<Task, "projectId"> | undefined,
  projects: readonly Project[] | undefined,
): string | undefined {
  if (!about) return undefined;
  const project = projects?.find(({ id }) => id === about.projectId);
  if (!("title" in about)) return project?.name;
  return project ? `${about.title} · ${project.name}` : about.title;
}

/**
 * A Notification's line or short line as the user reads it: the time it names (`at`, as a usage
 * window's reset) worded in the browser's time zone where the line holds `NOTIFICATION_TIME`. One
 * without `at`, raised before it or naming no time, shows as stored. The list, the status strip and
 * the desktop all word it here; the phone, outside the browser, gets the service's words.
 */
export function notificationLineOf(
  text: string,
  { at }: Pick<Notification, "at">,
  now: Date = new Date(),
  timeZone?: string,
): string {
  if (at === undefined) return text;
  return text.replaceAll(NOTIFICATION_TIME, namedTimeWords(at, now, timeZone));
}
