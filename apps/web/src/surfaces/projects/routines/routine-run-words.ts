import type {
  Routine,
  RoutineFindingHow,
  RoutineRun,
  RoutineRunFinding,
  RoutineRunResult,
} from "@the-office/contracts";
import { shortCommit } from "../../../shell/code-host-words.ts";
import { tokensShort } from "../../../shell/conversation/context-words.ts";
import { durationWords, timeMarkWords } from "../../../shell/time.ts";
import type { ToneWords } from "../../../shell/tone-words.ts";
import { weekdayMomentWords } from "./routine-words.ts";

export const NOT_RUN_YET = "Not run yet";
export const NEWEST_RUNS_KEPT = "The newest 50 runs are kept.";

/** A run's result badge (spec §2.20, "Runs"). */
export const RUN_RESULT_WORDS: Readonly<
  Record<RoutineRunResult["kind"], Pick<ToneWords, "label" | "tone">>
> = {
  queued: { label: "Queued", tone: "neutral" },
  running: { label: "Running", tone: "info" },
  "waiting-on-you": { label: "Waiting on you", tone: "warning" },
  parked: { label: "Parked", tone: "neutral" },
  paused: { label: "Paused", tone: "warning" },
  ready: { label: "Ready", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
  published: { label: "Published", tone: "success" },
  "nothing-found": { label: "Nothing found", tone: "neutral" },
  findings: { label: "Findings", tone: "info" },
  done: { label: "Done", tone: "success" },
  dropped: { label: "Dropped", tone: "neutral" },
  skipped: { label: "Skipped", tone: "neutral" },
  "could-not-start": { label: "Couldn't start", tone: "danger" },
};

export function runName({ number }: Pick<RoutineRun, "number">): string {
  return `Run ${number}`;
}

/** "Mon 14 Dec, 06:00", with who pressed Run now, or how many due times a catch-up stands for. */
export function runDueWords(
  { dueAt, dueTimes, ranBy }: Pick<RoutineRun, "dueAt" | "dueTimes" | "ranBy">,
  now?: Date,
): string {
  return [
    weekdayMomentWords(dueAt, now),
    ...(ranBy ? [`by ${ranBy.name}`] : []),
    ...(dueTimes > 1 ? [`catch-up for ${dueTimes}`] : []),
  ].join(" · ");
}

/** "24 min · 182k tokens", "for 5 min" while it goes on; empty for a run whose Task never started. */
export function runCostWords(
  { startedAt, endedAt, tokens }: Pick<RoutineRun, "startedAt" | "endedAt" | "tokens">,
  now: Date = new Date(),
): string {
  if (startedAt === null) return "";
  const lasted = durationWords(
    (endedAt === null ? now.getTime() : Date.parse(endedAt)) - Date.parse(startedAt),
  );
  return `${endedAt === null ? `for ${lasted}` : lasted} · ${tokensShort(tokens)} tokens`;
}

/** What holds a run's Task, or why it couldn't start, each once; none for any other result. */
export function runReasons(result: RoutineRunResult): readonly string[] {
  if (!("reasons" in result)) return [];
  return [...new Set(result.reasons.map((reason) => timeMarkWords(reason)))];
}

type Published = Extract<RoutineRunResult, { kind: "published" }>["published"];

/** "Pull request #212", "Merged as 4f1c2ab". */
export function publishedAs({ kind, commit, pullRequestUrl }: Published): string {
  if (kind === "merged") return `Merged as ${shortCommit(commit)}`;
  const number = pullRequestUrl && /\/(\d+)\/?$/.exec(pullRequestUrl)?.[1];
  return number ? `Pull request #${number}` : "Pull request";
}

export const FINDING_HOW_WORDS: Readonly<
  Record<RoutineFindingHow, Pick<ToneWords, "label" | "tone">>
> = {
  new: { label: "New", tone: "info" },
  "found-again": { label: "Found again", tone: "neutral" },
  "came-back": { label: "Came back", tone: "warning" },
  "dropped-before": { label: "Dropped before", tone: "neutral" },
};

/** "2 opened · 1 found again · 1 dropped before": one that came back was opened too. */
export function findingCountsWords(findings: readonly RoutineRunFinding[]): string {
  const counts: readonly (readonly [string, readonly RoutineFindingHow[]])[] = [
    ["opened", ["new", "came-back"]],
    ["found again", ["found-again"]],
    ["dropped before", ["dropped-before"]],
  ];
  return counts
    .flatMap(([words, hows]) => {
      const count = findings.filter(({ how }) => hows.includes(how)).length;
      return count === 0 ? [] : [`${count} ${words}`];
    })
    .join(" · ");
}

export function nextLooksFromWords(commit: string): string {
  return `The next run looks at what changed since ${shortCommit(commit)}.`;
}

/** A run as its own row, or Skipped runs next to each other as one line. */
export type RunsRow =
  | { readonly kind: "run"; readonly run: RoutineRun }
  | { readonly kind: "skipped"; readonly runs: readonly RoutineRun[] };

export function runsRowsOf(runs: readonly RoutineRun[]): RunsRow[] {
  const rows: RunsRow[] = [];
  let skipped: RoutineRun[] = [];
  const endSkipped = (): void => {
    const [first, ...others] = skipped;
    if (first) {
      rows.push(
        others.length === 0 ? { kind: "run", run: first } : { kind: "skipped", runs: skipped },
      );
    }
    skipped = [];
  };
  for (const run of runs) {
    if (run.result.kind === "skipped") {
      skipped.push(run);
      continue;
    }
    endSkipped();
    rows.push({ kind: "run", run });
  }
  endSkipped();
  return rows;
}

/** Why Run now is held off; undefined when it can be pressed. */
export function whyNotRunNow({
  confirmed,
  openRun,
}: Pick<Routine, "confirmed" | "openRun">): string | undefined {
  if (openRun) {
    return openRun.task
      ? `Its last Task, "${openRun.task.title}", is still open.`
      : "Its last Task is still open.";
  }
  return confirmed ? undefined : "It isn't confirmed: confirm it first.";
}

/** The toast once Run now is answered: a run that couldn't start is told with why. */
export function ranNowToast(title: string, run: RoutineRun): string {
  const { result } = run;
  const name = `${title}, run ${run.number}`;
  if (result.kind === "could-not-start")
    return `${name}, couldn't start: ${runReasons(result).join(" ")}`;
  return result.kind === "queued" ? `${name}, is queued.` : `${name}, started.`;
}
