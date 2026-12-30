import type { DrawnPart } from "@the-office/contracts";

export interface Question {
  readonly id: string;
  readonly asked: string;
  /** Made-up records, given with the question as an Office tool would have answered. */
  readonly records: string;
  /** The parts that would answer it well; none when it is best answered in words. */
  readonly fitting: readonly DrawnPart["part"][];
}

const TASKS = {
  export: "3f0c9a52-6d1e-4b7a-9c35-1e8f2a4b6c01",
  signIn: "7a1d4e83-2b5f-4c96-8e07-5d3b9f1a2c02",
  colours: "b85e2f17-9c4a-4d38-a1f6-0c7e6d5b4a03",
  backups: "c2946b0d-7e3f-4a15-b8d2-9f1a3c5e7b04",
  search: "e6d7f8a9-1b2c-4d3e-8f40-2a6b8c0d1e05",
} as const;

export const QUESTIONS: readonly Question[] = [
  {
    id: "week",
    asked: "How did this week's Tasks go?",
    records: `Tasks by day, Mon to Fri. Done: 3, 5, 2, 6, 4. Sent back by Review: 1, 0, 2, 1, 0.
Last week: 15 done, 7 sent back. Median time from Ready to Done: 5.2 hours this week, 6.8 hours last week.`,
    fitting: ["chart", "stat-cards", "comparison"],
  },
  {
    id: "tokens-by-project",
    asked: "Which Projects used the most tokens this month?",
    records: `Tokens in December, in millions: Harbour 41.2, Lantern 28.7, Orchard 12.4, Pebble 6.1, Quill 1.9.`,
    fitting: ["chart", "comparison"],
  },
  {
    id: "engines",
    asked: "How do our two engines compare on Tasks?",
    records: `Claude Code: 48 Tasks done, 81% passed Review first time, median 4.9 hours, 2.1 million tokens per Task.
Codex: 22 Tasks done, 68% passed Review first time, median 3.7 hours, 1.6 million tokens per Task.`,
    fitting: ["comparison", "chart"],
  },
  {
    id: "waiting",
    asked: "What is waiting on me?",
    records: `Waiting on the user:
- Task ${TASKS.export} "Export a report as PDF", Needs you, a Decision open for 2 hours: which page size
- Task ${TASKS.signIn} "Sign in with a passkey", Ready to publish, since this morning
- Task ${TASKS.colours} "Colours for the week view", Needs you, a design to approve since yesterday`,
    fitting: ["task-list"],
  },
  {
    id: "usage-window",
    asked: "How has our 7-day usage window filled up?",
    records: `Share of the 7-day window used at the end of each day, in %: Thu 8, Fri 19, Sat 23, Sun 25, Mon 41, Tue 58, Wed 72. It resets on Thursday at 09:00.`,
    fitting: ["chart"],
  },
  {
    id: "task-time",
    asked: "Where did the time go in the backups Task?",
    records: `Task ${TASKS.backups} "Nightly backups to the NAS", Done. Minutes: Plan 14, Implement 96, Lint 6, Review & fix 38, Tests 22, waiting on you 64. 240 in all.`,
    fitting: ["chart"],
  },
  {
    id: "months",
    asked: "Compare this month with last month.",
    records: `December: 70 Tasks done, 9 dropped, 90.3 million tokens, 31 Decisions asked, median 4.6 hours.
November: 58 Tasks done, 12 dropped, 84.0 million tokens, 44 Decisions asked, median 6.1 hours.`,
    fitting: ["comparison", "stat-cards", "chart"],
  },
  {
    id: "failing-stage",
    asked: "Which Stage fails most often?",
    records: `Runs in the last 30 days, passed and failed. Lint: 88 passed, 9 failed. Tests: 71 passed, 26 failed. Review & fix: 80 passed, 3 failed. Publish: 69 passed, 2 failed.`,
    fitting: ["chart", "comparison"],
  },
  {
    id: "in-progress",
    asked: "What is in progress right now, and how far is it?",
    records: `In progress:
- Task ${TASKS.search} "Search in the log", Stage 3 of 6, Review & fix, started 2 hours ago
- Task ${TASKS.export} "Export a report as PDF", Stage 2 of 6, Implement, waiting on a Decision
- Task ${TASKS.colours} "Colours for the week view", Stage 1 of 5, Design, waiting on approval`,
    fitting: ["task-list"],
  },
  {
    id: "words-only",
    asked: "What does parking a Task do?",
    records: `From the docs: "Park sets a started Task aside. Its Agent stops, its worktree and branch stay, and its place under the Project limit goes free. Unpark brings it back where it was."`,
    fitting: [],
  },
];

export function messageOf({ asked, records }: Question): string {
  return `${asked}\n\n<records read-with="the Office's tools">\n${records}\n</records>`;
}
