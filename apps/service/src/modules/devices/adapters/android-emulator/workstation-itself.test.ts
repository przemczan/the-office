import { describe, expect, it } from "vitest";
import { gatewayIn, memoryIn, processorsFor, processStartedAt } from "./workstation-itself.js";

const HEADER = "Iface\tDestination\tGateway \tFlags";

describe("the workstation's gateway", () => {
  it("is the default route's, read from little-endian hex", () => {
    const routes = [HEADER, "eth0\t0000000A\t00000000\t0001", "eth0\t00000000\t0101A8C0\t0003", ""];

    expect(gatewayIn(routes.join("\n"))).toBe("192.168.1.1");
  });

  it.each([
    ["no route table", ""],
    ["no default route", `${HEADER}\neth0\t0000000A\t00000000\t0001\n`],
    ["a default route with no gateway", `${HEADER}\ntun0\t00000000\t00000000\t0001\n`],
  ])("is none with %s", (_case, routes) => {
    expect(gatewayIn(routes)).toBeUndefined();
  });
});

describe("an emulator's processors", () => {
  it.each([
    ["0-15", [0, 1, 2, 3]],
    ["0-7", [0, 1, 2, 3]],
    ["0-5", [0, 1, 2]],
    ["2-3,8-9", [2, 3]],
    ["5", [5]],
  ])("are half of %s, at most 4 and at least one", (allowed, processors) => {
    const status = `Name:\tnode\nCpus_allowed:\tff\nCpus_allowed_list:\t${allowed}\n`;

    expect(processorsFor(status)).toEqual(processors);
  });
});

describe("when a process started", () => {
  it("is the same at each read while it runs", async () => {
    const startedAt = await processStartedAt(process.pid);

    expect(startedAt).toMatch(/^\d+$/);
    expect(await processStartedAt(process.pid)).toBe(startedAt);
  });

  it("is undefined for a process that isn't there", async () => {
    expect(await processStartedAt(2 ** 31 - 1)).toBeUndefined();
  });
});

describe("the workstation's memory", () => {
  it("is all of it, and what a program can take without swapping", () => {
    const meminfo =
      "MemTotal:       32768 kB\nMemFree:          100 kB\nMemAvailable:    2048 kB\n";

    expect(memoryIn(meminfo)).toEqual({
      memoryBytes: 32_768 * 1024,
      freeMemoryBytes: 2048 * 1024,
    });
  });
});
