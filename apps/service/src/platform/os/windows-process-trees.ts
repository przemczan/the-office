import { spawn } from "node:child_process";
import { win32 } from "node:path";
import { createInterface } from "node:readline";
import type { UserEnvironment } from "./operating-system.js";
import type { ProcessTrees, RunningProcess, StartedProcess } from "./process-trees.js";

/** A running process as Windows lists it. */
export interface ListedProcess {
  readonly processId: number;
  /** The id its parent had: Windows keeps it after the parent ends, when another may take it. */
  readonly parentId: number;
  /** When it was created, in milliseconds since the epoch. */
  readonly createdAt: number;
  readonly name: string;
}

/** The process whose tree is ended, and what tells its own children from others with its id. */
export interface TreeRoot {
  readonly processId: number;
  /** No process it started is older: when `spawn` returned. Undefined: when it was created. */
  readonly startedAt: number | undefined;
  /** No process it started is newer. Undefined while Node holds it, so its id is still its own. */
  readonly endedAt: number | undefined;
  /** Whether the root itself is ended too, when it still runs. */
  readonly withRoot: boolean;
}

/**
 * How much earlier than `spawn` returned a process's first child may be created: Node lets the
 * process run as the last step before returning, and `Date.now()` drops the part of a millisecond.
 */
const SPAWN_RETURN_MARGIN_MS = 10;

/**
 * A console host, which a console program gets from Windows and which ends by itself with the last
 * program on its console; ending one ends every program on that console, whoever started them.
 */
const CONSOLE_HOST = "conhost.exe";

/**
 * The processes to end for the root, parents before their children: a process is the root's own
 * when its parent id is the root's and it was created while the root ran, or when its parent id
 * is one of those's and it was created after that parent. A process created earlier holds an id
 * an ended process had, and one created after the root ended was started by a later holder of the
 * root's id.
 */
export function processesToEnd(
  listed: readonly ListedProcess[],
  { processId, startedAt, endedAt, withRoot }: TreeRoot,
): ListedProcess[] {
  const byParent = new Map<number, ListedProcess[]>();
  for (const one of listed) {
    const siblings = byParent.get(one.parentId);
    if (siblings === undefined) byParent.set(one.parentId, [one]);
    else siblings.push(one);
  }
  const childrenOf = (parentId: number, from: number, until: number): ListedProcess[] =>
    (byParent.get(parentId) ?? []).filter(
      (one) =>
        one.createdAt >= from &&
        one.createdAt <= until &&
        one.name.toLowerCase() !== CONSOLE_HOST &&
        one.processId !== parentId,
    );
  // While Node holds the root, the process listed with its id is the root.
  const root =
    endedAt === undefined ? listed.find((one) => one.processId === processId) : undefined;
  const from =
    root?.createdAt ?? (startedAt === undefined ? undefined : startedAt - SPAWN_RETURN_MARGIN_MS);
  if (from === undefined) return [];
  const found = new Map<number, ListedProcess>();
  const queue = childrenOf(processId, from, endedAt ?? Infinity);
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (found.has(next.processId)) continue;
    found.set(next.processId, next);
    queue.push(...childrenOf(next.processId, next.createdAt, Infinity));
  }
  return withRoot && root !== undefined ? [root, ...found.values()] : [...found.values()];
}

/**
 * Ends trees by what Windows lists: one PowerShell lists every process, takes back which to end,
 * holds each open so its id can't pass to another process, checks it is the one listed by when it
 * was created, and ends them with `taskkill /f`, never `/t`, which follows parent ids alone.
 */
export function windowsProcessTrees(variables: UserEnvironment["variables"]): ProcessTrees {
  // Full paths, for the same reason as cmd.exe's.
  const systemRoot = variables["SystemRoot"] || "C:\\Windows";
  const system32 = win32.join(systemRoot, "System32");
  const powerShell = win32.join(system32, "WindowsPowerShell", "v1.0", "powershell.exe");
  const taskkill = win32.join(system32, "taskkill.exe");
  const endTree = (root: TreeRoot): Promise<void> =>
    endListed(powerShell, taskkill, (listed) => processesToEnd(listed, root));
  const ofStarted = ({ processId, startedAt, endedAt }: StartedProcess, withRoot: boolean) =>
    processId === undefined
      ? Promise.resolve()
      : endTree({ processId, startedAt, endedAt, withRoot });
  return {
    // A detached process would get a console window of its own; the tree is found without.
    detached: false,
    endedExit: { code: 1, signal: null },
    end: (process) => ofStarted(process, true),
    endLeftovers: (process) => ofStarted(process, false),
    endDescendants: ({ pid, exitCode, signalCode }: RunningProcess) =>
      pid === undefined || exitCode !== null || signalCode !== null
        ? Promise.resolve()
        : endTree({ processId: pid, startedAt: undefined, endedAt: undefined, withRoot: false }),
  };
}

/** The end of the list PowerShell writes, before it reads which processes to end. */
const LIST_END = ".";

/**
 * Lists each process as `id parentId createdAt name`, reads back `id:createdAt` pairs, and ends
 * those it could hold open that were created at that time, waiting for each to end.
 */
const END_LISTED_SCRIPT = (taskkill: string): string =>
  `
$epoch = [datetime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc)
function Since-Epoch($time) { ($time.ToUniversalTime() - $epoch).TotalMilliseconds }
foreach ($one in Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate, Name -ErrorAction Stop) {
  if ($one.CreationDate) { "$($one.ProcessId) $($one.ParentProcessId) $(Since-Epoch $one.CreationDate) $($one.Name)" }
}
'${LIST_END}'
$held = @()
foreach ($pair in @([Console]::In.ReadLine() -split ' ' | Where-Object { $_ })) {
  $id, $createdAt = $pair -split ':'
  try {
    $process = [Diagnostics.Process]::GetProcessById([int]$id)
    $null = $process.Handle
    if ([math]::Abs((Since-Epoch $process.StartTime) - [double]$createdAt) -lt 1) { $held += $process }
  } catch {}
}
if ($held.Count -gt 0) {
  $null = & '${taskkill}' /f @($held | ForEach-Object { '/pid'; $_.Id }) 2>&1
  foreach ($process in $held) { $null = $process.WaitForExit(5000) }
}
exit 0
`.trim();

function endListed(
  powerShell: string,
  taskkill: string,
  choose: (listed: readonly ListedProcess[]) => readonly ListedProcess[],
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      powerShell,
      ["-NoProfile", "-NonInteractive", "-Command", END_LISTED_SCRIPT(taskkill)],
      { stdio: "pipe", windowsHide: true },
    );
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => (stderr += chunk));
    child.stdin.on("error", () => undefined);
    const listed: ListedProcess[] = [];
    let chosen = false;
    createInterface({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
      if (chosen) return;
      if (line.trim() !== LIST_END) {
        const one = listedProcessOf(line);
        if (one !== undefined) listed.push(one);
        return;
      }
      chosen = true;
      const pairs = choose(listed).map((one) => `${one.processId}:${one.createdAt}`);
      child.stdin.end(`${pairs.join(" ")}\n`);
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (chosen && code === 0) {
        resolve();
      } else {
        reject(new Error(`Listing the processes to end failed (exit code ${code}): ${stderr}`));
      }
    });
  });
}

function listedProcessOf(line: string): ListedProcess | undefined {
  const match = /^(\d+) (\d+) (\S+) (.*)$/.exec(line.trim());
  if (match === null) return undefined;
  const [, processId, parentId, createdAt, name] = match;
  return {
    processId: Number(processId),
    parentId: Number(parentId),
    createdAt: Number(createdAt),
    name: name ?? "",
  };
}
