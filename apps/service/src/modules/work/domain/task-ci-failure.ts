/** A failed CI run a Task was opened for, or one that joined it, as Work reads it. */
export interface TaskCiFailureRun {
  readonly workflow: string;
  /** The branch's or tag's name. */
  readonly branch: string;
  readonly runNumber: number;
  readonly attempt: number;
  readonly url: string;
  /** Null when the code host didn't say which jobs failed. */
  readonly jobs:
    readonly { readonly name: string; readonly failedSteps: readonly string[] }[] | null;
  readonly notTheCodes: NotTheCodes | null;
}

/** Why a failure isn't the code's, as the Planner reports it, and what the user has to do. */
export interface NotTheCodes {
  readonly reason: string;
  readonly toDo: string;
}

/** The failed CI runs of a Task The Office made for one. */
export interface TaskCiFailure {
  /** The one it was opened for first, then those that joined it. */
  readonly runs: readonly [TaskCiFailureRun, ...TaskCiFailureRun[]];
  /** The newest run that passed after every one of `runs`; null when none did. */
  readonly passedSince: { readonly number: number; readonly at: Date } | null;
}

/** The part of a Task's record that names its failed CI runs, each name on one line. */
export function taskCiFailureLines({ runs, passedSince }: TaskCiFailure): string[] {
  const [{ notTheCodes }] = runs;
  return [
    "CI failure:",
    ...runs.map((run, index) => `- ${index === 0 ? "Opened for" : "Joined by"} ${runWords(run)}`),
    ...(notTheCodes === null
      ? []
      : [`- Not the code's: ${notTheCodes.reason} What the user has to do: ${notTheCodes.toDo}`]),
    passedSince === null
      ? "- CI hasn't passed since"
      : `- CI has passed since: run #${passedSince.number} on ${passedSince.at.toISOString()}`,
  ];
}

function runWords({ workflow, branch, runNumber, attempt, url, jobs }: TaskCiFailureRun): string {
  const again = attempt === 1 ? "" : `, attempt ${attempt}`;
  return `${oneLine(workflow)} #${runNumber}${again} on ${oneLine(branch)}, ${url}; ${jobsWords(jobs)}`;
}

function jobsWords(jobs: TaskCiFailureRun["jobs"]): string {
  if (jobs === null || jobs.length === 0) return "failed jobs not known";
  const words = jobs.map(({ name, failedSteps }) =>
    failedSteps.length === 0
      ? oneLine(name)
      : `${oneLine(name)} (${failedSteps.map(oneLine).join(", ")})`,
  );
  return `failed jobs: ${words.join("; ")}`;
}

/** The code host's names are untrusted: a line break in one would pass for a part of the record. */
function oneLine(name: string): string {
  return name.replaceAll(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
}
