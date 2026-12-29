import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";

/** At most this many processors for an emulator, or half the workstation's (spec §2.13.1, "Its size"). */
const MOST_PROCESSORS = 4;

/** The workstation's own IPv4 addresses, each with its network (`10.1.1.66/23`), loopback left out. */
export function workstationNetworks(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .flatMap(({ family, internal, cidr }) =>
      family === "IPv4" && !internal && cidr !== null ? [cidr] : [],
    );
}

/** The gateway of the workstation's network; undefined when it has none. */
export async function defaultGateway(): Promise<string | undefined> {
  return gatewayIn(await readFile("/proc/net/route", "utf8").catch(() => ""));
}

/** The default route's gateway in `/proc/net/route`, whose addresses are little-endian hex. */
export function gatewayIn(routes: string): string | undefined {
  for (const line of routes.split("\n").slice(1)) {
    const [, destination, gateway] = line.trim().split(/\s+/);
    if (destination !== "00000000" || gateway === undefined || gateway === destination) continue;
    return (gateway.match(/../g) ?? [])
      .toReversed()
      .map((byte) => parseInt(byte, 16))
      .join(".");
  }
  return undefined;
}

/** The processors an emulator may use, by their numbers. */
export async function emulatorProcessors(): Promise<number[]> {
  return processorsFor(await readFile("/proc/self/status", "utf8"));
}

/** Of those `/proc/self/status` lets the service use: half, at most `MOST_PROCESSORS`, at least one. */
export function processorsFor(status: string): number[] {
  const [, list = "0"] = /^Cpus_allowed_list:\s*(\S+)/m.exec(status) ?? [];
  const allowed = list.split(",").flatMap((range) => {
    const [first = 0, last = first] = range.split("-").map(Number);
    return Array.from({ length: last - first + 1 }, (_, index) => first + index);
  });
  return allowed.slice(0, Math.max(1, Math.min(MOST_PROCESSORS, Math.floor(allowed.length / 2))));
}

/**
 * When the process started, in the kernel's ticks since boot, which with its pid names it for good;
 * undefined once it ended.
 */
export async function processStartedAt(pid: number): Promise<string | undefined> {
  const line = await readFile(`/proc/${pid}/stat`, "utf8").catch(() => undefined);
  // The program's name, in parentheses, may hold anything; the state is the first field after it.
  const fields = line?.slice(line.lastIndexOf(")") + 2).split(" ");
  return fields === undefined || fields[0] === "Z" ? undefined : fields[19];
}
