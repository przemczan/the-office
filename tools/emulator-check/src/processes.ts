import { readdirSync, readFileSync, readlinkSync } from "node:fs";

/** A process, by its pid and when it started, so a pid used again isn't taken for it. */
export interface KnownProcess {
  readonly pid: number;
  readonly startedAt: string;
}

interface Stat extends KnownProcess {
  readonly parent: number;
  readonly state: string;
}

function statOf(pid: number): Stat | undefined {
  try {
    const line = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = line.slice(line.lastIndexOf(")") + 2).split(" ");
    return {
      pid,
      state: fields[0] ?? "",
      parent: Number(fields[1]),
      startedAt: fields[19] ?? "",
    };
  } catch {
    return undefined;
  }
}

/** Every process started by the one given, by those it started, and so on. */
export function descendantsOf(pid: number): KnownProcess[] {
  const all = readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .flatMap((name) => statOf(Number(name)) ?? []);
  const found: Stat[] = [];
  let parents = new Set([pid]);
  while (parents.size > 0) {
    const children = all.filter(({ parent }) => parents.has(parent));
    found.push(...children);
    parents = new Set(children.map((child) => child.pid));
  }
  return found;
}

/** Those still running; one that ended and only waits to be collected isn't. */
export function stillRunning(processes: readonly KnownProcess[]): KnownProcess[] {
  return processes.filter(({ pid, startedAt }) => {
    const now = statOf(pid);
    return now !== undefined && now.startedAt === startedAt && now.state !== "Z";
  });
}

/** The program a process runs, such as `qemu-system-x86_64-headless`. */
export function programOf({ pid }: KnownProcess): string {
  try {
    return readlinkSync(`/proc/${pid}/exe`).split("/").at(-1) ?? "";
  } catch {
    return "";
  }
}

/** Names the process space (PID namespace) a process is in. */
export function processSpaceOf({ pid }: KnownProcess): string {
  return readlinkSync(`/proc/${pid}/ns/pid`);
}

/** One line of `/proc/<pid>/status`, such as `CapEff`. */
export function statusOf({ pid }: KnownProcess, name: string): string {
  const status = readFileSync(`/proc/${pid}/status`, "utf8");
  return new RegExp(`^${name}:\\s*(.*)$`, "m").exec(status)?.[1] ?? "";
}
