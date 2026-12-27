import { z } from "zod";
import { officeAction } from "./office-actions.js";

/** Spec 2.1.7 › Defaults, "A Roadmap's name and goal". */
export const ROADMAP_NAME_MAX_LENGTH = 80;
export const ROADMAP_GOAL_MAX_LENGTH = 160;

/** The two kinds of record a Roadmap holds (spec 2.1.7, "Items"). */
export const roadmapItemKindSchema = z.enum(["idea", "initiative"]);
export type RoadmapItemKind = z.infer<typeof roadmapItemKindSchema>;

/** An item's state on its Roadmap, the first that holds (spec 2.1.7, "An item's state"). */
export const roadmapItemStateSchema = z.enum([
  "done",
  "dropped",
  "waiting",
  "ready-to-shape",
  "shaping",
  "active",
]);
export type RoadmapItemState = z.infer<typeof roadmapItemStateSchema>;

/** "<done> of <counted> done": the Done items of those not Dropped (spec 2.1.7, "Progress"). */
export const roadmapProgressSchema = z.object({
  done: z.int().nonnegative(),
  counted: z.int().nonnegative(),
});
export type RoadmapProgress = z.infer<typeof roadmapProgressSchema>;

/** An Idea or an Initiative a Roadmap holds, by its kind and id. */
export const roadmapItemRefSchema = z.object({ kind: roadmapItemKindSchema, id: z.uuid() });
export type RoadmapItemRef = z.infer<typeof roadmapItemRefSchema>;

/**
 * A Roadmap as its list reads it: `createdBy` worded as a record words it after "by"; `items` every
 * item it holds, in no order, so a record's Roadmap is found by its id; `readyToShape` and
 * `waiting` count its items in those states.
 */
export const roadmapSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  goal: z.string(),
  projectIds: z.array(z.string()),
  createdAt: z.iso.datetime(),
  createdBy: z.string(),
  archivedAt: z.iso.datetime().nullable(),
  progress: roadmapProgressSchema,
  readyToShape: z.int().nonnegative(),
  waiting: z.int().nonnegative(),
  items: z.array(roadmapItemRefSchema),
});
export type RoadmapSummary = z.infer<typeof roadmapSummarySchema>;

/** GET /roadmaps: every Roadmap, archived ones too, the one made last first. */
export const roadmapListSchema = z.object({ roadmaps: z.array(roadmapSummarySchema) });
export type RoadmapList = z.infer<typeof roadmapListSchema>;

/**
 * A record an item waits for, as its row names it: whether it still holds the item back, is Done
 * (an Initiative Done) or Dropped, and whether it is an item of this Roadmap.
 */
export const roadmapItemWaitSchema = z.object({
  kind: roadmapItemKindSchema,
  id: z.uuid(),
  name: z.string(),
  standing: z.enum(["holding", "done", "dropped"]),
  inThisRoadmap: z.boolean(),
});
export type RoadmapItemWait = z.infer<typeof roadmapItemWaitSchema>;

/**
 * One item on its Roadmap's page: an Idea's title or an Initiative's name, its Projects (empty for
 * Office-wide), its state, an Initiative's own state while it is Waiting (`shaping` or `active`),
 * an active Initiative's Tasks done of those not Dropped, and what it waits for, in the order the
 * waits were added.
 */
export const roadmapItemSchema = z.object({
  kind: roadmapItemKindSchema,
  id: z.uuid(),
  name: z.string(),
  projectIds: z.array(z.string()),
  state: roadmapItemStateSchema,
  waitingWhile: z.enum(["shaping", "active"]).nullable(),
  tasks: roadmapProgressSchema.nullable(),
  waitsFor: z.array(roadmapItemWaitSchema),
  addedAt: z.iso.datetime(),
});
export type RoadmapItem = z.infer<typeof roadmapItemSchema>;

/** GET /roadmaps/:id and every Roadmap action's answer: the Roadmap with its items in order. */
export const roadmapSchema = roadmapSummarySchema.omit({ items: true }).extend({
  /** In dependency order (spec 2.1.7, "Order"), Dropped ones in their place. */
  items: z.array(roadmapItemSchema),
});
export type Roadmap = z.infer<typeof roadmapSchema>;

const roadmapIdInput = z.uuid().describe("The id of the Roadmap.");
const roadmapName = z
  .string()
  .describe(`The Roadmap's name, at most ${ROADMAP_NAME_MAX_LENGTH} characters.`);
const roadmapGoal = z
  .string()
  .describe(
    `What the Roadmap is for, one line of at most ${ROADMAP_GOAL_MAX_LENGTH} characters, such as "NotHomeAlone v1: a family can use it daily".`,
  );
const roadmapProjectIds = z
  .array(z.string())
  .describe("The ids of the Projects it covers, at least one, as list_projects gives them.");

/** What New Roadmap takes (POST /roadmaps). */
export const newRoadmapSchema = z.object({
  name: roadmapName,
  goal: roadmapGoal,
  projectIds: roadmapProjectIds,
});
export type NewRoadmap = z.infer<typeof newRoadmapSchema>;

/** The subject of `create_roadmap`: a Roadmap not made yet, the person's own new work (spec 6). */
export const NEW_ROADMAP_SUBJECT_ID = "new";

/** Office action: a new Roadmap (spec 2.1.7, "Roadmap"). */
export const CREATE_ROADMAP_ACTION = officeAction({
  name: "create_roadmap",
  title: "Create a Roadmap",
  description:
    "Creates a Roadmap: a name, a one-line goal and the Projects it covers, to hold Ideas and Initiatives and show them in the order they can be done. Only when the user asks for one or agrees to it. It has no branch, Pipeline or Auto mode, and is never Done by itself.",
  input: newRoadmapSchema,
  answer: roadmapSchema,
  route: { method: "POST", path: "/roadmaps" },
  status: 201,
  area: "initiatives",
  group: "roadmaps",
  offLimitsToTools: false,
  subject: () => ({ kind: "roadmap", id: NEW_ROADMAP_SUBJECT_ID }),
});

/** What Edit takes on a Roadmap's page (PUT /roadmaps/:roadmapId): only the fields given change. */
export const roadmapChangeSchema = z.object({
  name: roadmapName.optional(),
  goal: roadmapGoal.optional(),
  projectIds: roadmapProjectIds.optional(),
});
export type RoadmapChange = z.infer<typeof roadmapChangeSchema>;

/** Office action: the Roadmap's name, goal or Projects. */
export const CHANGE_ROADMAP_ACTION = officeAction({
  name: "change_roadmap",
  title: "Change a Roadmap",
  description:
    "Changes a Roadmap's name, goal or Projects, any of them, the others staying as they are. Refused while it is archived.",
  input: roadmapChangeSchema.extend({ roadmapId: roadmapIdInput }),
  answer: roadmapSchema,
  route: { method: "PUT", path: "/roadmaps/:roadmapId" },
  area: "initiatives",
  group: "roadmaps",
  offLimitsToTools: false,
  subject: ({ roadmapId }) => ({ kind: "roadmap", id: roadmapId }),
});

/** Office action: archive a Roadmap (spec 2.1.7, "Archiving a Roadmap"). */
export const ARCHIVE_ROADMAP_ACTION = officeAction({
  name: "archive_roadmap",
  title: "Archive a Roadmap",
  description:
    "Archives a Roadmap: it leaves the Roadmaps list and turns read-only, keeping its items, until it is restored. A Roadmap is never Done by itself.",
  input: z.object({ roadmapId: roadmapIdInput }),
  answer: roadmapSchema,
  route: { method: "POST", path: "/roadmaps/:roadmapId/archive" },
  area: "initiatives",
  group: "roadmaps",
  offLimitsToTools: false,
  subject: ({ roadmapId }) => ({ kind: "roadmap", id: roadmapId }),
});

/** Office action: an archived Roadmap returns to the list. */
export const RESTORE_ROADMAP_ACTION = officeAction({
  name: "restore_roadmap",
  title: "Restore a Roadmap",
  description:
    "Restores an archived Roadmap: it returns to the Roadmaps list and can change again.",
  input: z.object({ roadmapId: roadmapIdInput }),
  answer: roadmapSchema,
  route: { method: "POST", path: "/roadmaps/:roadmapId/restore" },
  area: "initiatives",
  group: "roadmaps",
  offLimitsToTools: false,
  subject: ({ roadmapId }) => ({ kind: "roadmap", id: roadmapId }),
});

/** What Add an item takes (POST /roadmaps/:roadmapId/items). */
export const roadmapItemAddSchema = z.object({
  itemId: z.uuid().describe("The id of the Idea or Initiative to add."),
});
export type RoadmapItemAdd = z.infer<typeof roadmapItemAddSchema>;

/** Office action: an Idea or an Initiative joins a Roadmap (spec 2.1.7, "Items"). */
export const ADD_TO_ROADMAP_ACTION = officeAction({
  name: "add_to_roadmap",
  title: "Add to a Roadmap",
  description:
    "Adds an Idea or an Initiative, in any Project, to a Roadmap, where it is listed in the order its waits give it; a Roadmap adds no wait. Taken: a new Idea and an Initiative not Dropped. Refused for one in another Roadmap (take it out there first), for a Dropped one, an Idea shaped into a Task, an Idea shaped into an Initiative (add the Initiative), and while the Roadmap is archived.",
  input: roadmapItemAddSchema.extend({ roadmapId: roadmapIdInput }),
  answer: roadmapSchema,
  route: { method: "POST", path: "/roadmaps/:roadmapId/items" },
  status: 201,
  area: "initiatives",
  group: "roadmaps",
  offLimitsToTools: false,
  subject: ({ roadmapId }) => ({ kind: "roadmap", id: roadmapId }),
});

/** Office action: an item leaves its Roadmap. */
export const TAKE_OUT_OF_ROADMAP_ACTION = officeAction({
  name: "take_out_of_roadmap",
  title: "Take out of a Roadmap",
  description:
    "Takes an Idea or an Initiative out of the Roadmap it is in; its waits stay as they are. Refused while that Roadmap is archived.",
  input: z.object({ itemId: z.uuid().describe("The id of the Idea or Initiative to take out.") }),
  answer: roadmapSchema,
  route: { method: "DELETE", path: "/roadmap-items/:itemId" },
  area: "initiatives",
  group: "roadmaps",
  offLimitsToTools: false,
  subject: ({ itemId }) => ({ kind: "roadmap-item", id: itemId }),
});

export const ROADMAP_OFFICE_ACTIONS = [
  CREATE_ROADMAP_ACTION,
  CHANGE_ROADMAP_ACTION,
  ARCHIVE_ROADMAP_ACTION,
  RESTORE_ROADMAP_ACTION,
  ADD_TO_ROADMAP_ACTION,
  TAKE_OUT_OF_ROADMAP_ACTION,
] as const;
