import { authorWords } from "./author.js";
import type {
  RoadmapItemState,
  RoadmapProgress,
  RoadmapRead,
  RoadmapViewItem,
} from "./roadmap-view.js";
import type { WaitRecord } from "./waits-for.js";

// A Roadmap in an Agent's words (spec 2.1.7): `list_roadmaps`, `read_roadmap` and the Roadmap
// actions' answers.

const STATE_WORDS: Readonly<Record<RoadmapItemState, string>> = {
  done: "Done",
  dropped: "Dropped",
  waiting: "Waiting",
  "ready-to-shape": "Ready to shape",
  shaping: "Shaping",
  active: "Active",
};

/** "<done> of <counted> done", or "All done" once every item is Done or Dropped. */
export function roadmapProgressWords(progress: RoadmapProgress, itemCount: number): string {
  if (itemCount === 0) return "no items yet";
  if (progress.done === progress.counted) return "All done";
  return `${progress.done} of ${progress.counted} done`;
}

/** The Roadmap's own lines: its name and id, goal, Projects, progress and whether it is archived. */
export function roadmapHeaderLines({ roadmap, view }: RoadmapRead): string[] {
  return [
    `${roadmap.name} (Roadmap ${roadmap.id})`,
    `- Goal: ${roadmap.goal}`,
    `- Projects: ${roadmap.projectIds.join(", ")}`,
    `- Progress: ${roadmapProgressWords(view.progress, view.items.length)}`,
    ...(view.readyToShape > 0 ? [`- Ready to shape: ${view.readyToShape}`] : []),
    ...(view.waiting > 0 ? [`- Waiting: ${view.waiting}`] : []),
    `- Made by ${authorWords(roadmap.createdBy)} on ${roadmap.createdAt.toISOString()}`,
    ...(roadmap.archivedAt
      ? [
          `- Archived on ${roadmap.archivedAt.toISOString()}: read-only until it is restored (restore_roadmap)`,
        ]
      : []),
  ];
}

/** `list_roadmaps`: every Roadmap, the one made last first, archived ones too. */
export function roadmapListText(reads: readonly RoadmapRead[]): string {
  if (reads.length === 0) return "There is no Roadmap yet.";
  return reads.map((read) => roadmapHeaderLines(read).join("\n")).join("\n\n");
}

/**
 * `read_roadmap` and the Roadmap actions' answers: the Roadmap and its items in the order they can
 * be done, each with its state and what it waits for.
 */
export function roadmapText(read: RoadmapRead): string {
  const { view } = read;
  return [
    ...roadmapHeaderLines(read),
    "",
    "Items, in the order they can be done:",
    ...(view.items.length === 0
      ? ["None yet: add_to_roadmap adds an Idea or an Initiative."]
      : view.items.flatMap((item, index) => itemLines(item, index + 1, read.tasks))),
  ].join("\n");
}

function itemLines(
  { record, state, waitingWhile, waitsFor }: RoadmapViewItem,
  place: number,
  tasks: RoadmapRead["tasks"],
): string[] {
  const progress = tasks.get(record.id);
  const ownState = waitingWhile ? ` · ${STATE_WORDS[waitingWhile]}` : "";
  const taskWords = progress ? `; ${progress.done} of ${progress.counted} Tasks done` : "";
  return [
    `${place}. ${recordWords(record)}: ${STATE_WORDS[state]}${ownState}${taskWords}; ${projectWords(record)}`,
    ...waitsFor.map(({ record: waitedFor, standing, inThisRoadmap }) => {
      const standingWords =
        standing === "holding" ? "still holding it back" : standing === "done" ? "Done" : "Dropped";
      const where = inThisRoadmap ? "" : ", outside this Roadmap";
      return `   - Waits for ${recordWords(waitedFor)}: ${standingWords}${where}`;
    }),
  ];
}

function recordWords({ kind, name, id }: WaitRecord): string {
  return kind === "idea"
    ? `the Idea ${name} (Idea ${id})`
    : `the Initiative ${name} (Initiative ${id})`;
}

function projectWords({ kind, projectIds }: WaitRecord): string {
  if (projectIds.length > 0) return projectIds.join(", ");
  return kind === "idea" ? "Office-wide" : "no Project yet";
}
