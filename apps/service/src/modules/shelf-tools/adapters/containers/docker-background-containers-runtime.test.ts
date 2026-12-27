import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  officeLabels,
  REAL_RUNTIME_TEST,
  realRuntimeMissing,
} from "../../../run-environments/index.fixtures.js";
import type { ToolCall } from "../../domain/tool-call.js";
import {
  BACKGROUND_RUN_LABEL,
  DockerBackgroundContainers,
} from "./docker-background-containers.js";

const execute = promisify(execFile);
const missing = await realRuntimeMissing();
const LABELS = officeLabels(randomUUID());

/** The background part's helper that says how each attempt to get out went. */
const TRIED = `const tried = async (name, attempt) => {
  try {
    office.log(name, "got", await attempt());
  } catch (error) {
    office.log(name, error.code ?? error.name);
  }
};`;

describe.skipIf(missing !== undefined)(
  `DockerBackgroundContainers on the real container runtime${missing ? ` (skipped: ${missing})` : ""}`,
  REAL_RUNTIME_TEST,
  () => {
    const containers = new DockerBackgroundContainers(LABELS);

    beforeAll(() => containers.prepare(), REAL_RUNTIME_TEST.timeout);
    afterEach(() => vi.unstubAllEnvs());

    async function run(
      code: string,
      signal = new AbortController().signal,
      answer: (call: ToolCall) => Promise<unknown> = () => Promise.resolve({ names: [] }),
    ) {
      const log: string[] = [];
      const end = await containers.run(
        {
          runId: randomUUID(),
          file: "background.js",
          files: [
            {
              path: "background.js",
              content: new TextEncoder().encode(code),
              fetchedFrom: null,
            },
          ],
          events: [],
        },
        { answer, log: (line) => log.push(line) },
        signal,
      );
      return { end, log };
    }

    async function containersLeft(): Promise<string> {
      const { stdout } = await execute("docker", [
        "ps",
        "--all",
        "--quiet",
        ...Object.entries(LABELS).map(([label, value]) => `--filter=label=${label}=${value}`),
        `--filter=label=${BACKGROUND_RUN_LABEL}`,
      ]);
      return stdout.trim();
    }

    it("reaches The Office's channel, and neither a network nor the workstation", async () => {
      process.env.OFFICE_SECRET_FOR_TEST = "not for tools";
      const { end, log } =
        await run(`import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
        import { networkInterfaces } from "node:os";
        ${TRIED}
        office.log("names", (await office.data.list()).length);
        office.log("interfaces", Object.keys(networkInterfaces()).filter((name) => name !== "lo").length);
        await tried("fetch", () => fetch("http://1.1.1.1").then(() => "through"));
        await tried("write", () => writeFileSync("/etc/hello", "x"));
        await tried("shadow", () => readFileSync("/etc/shadow", "utf8"));
        office.log("docker", existsSync("/var/run/docker.sock"));
        office.log("processes", readdirSync("/proc").filter((name) => /^[0-9]+$/.test(name)).length);
        office.log("user", process.getuid(), process.getgid());
        const status = readFileSync("/proc/self/status", "utf8");
        office.log(/CapEff:\\s*(\\w+)/.exec(status)[1], /NoNewPrivs:\\s*(\\d)/.exec(status)[1]);
        office.log("secrets", Object.keys(process.env).filter((name) => /OFFICE|DATABASE|TOKEN/.test(name)).length);
        office.log("proxies", Object.entries(process.env).filter(([name, value]) => /proxy/i.test(name) && value).length);`);
      delete process.env.OFFICE_SECRET_FOR_TEST;

      expect({ end, log }).toEqual({
        end: { kind: "done" },
        log: [
          "names 0",
          "interfaces 0",
          "fetch TypeError",
          "write EROFS",
          "shadow EACCES",
          "docker false",
          // Its own, and the one that ends it in time.
          "processes 2",
          "user 65534 65534",
          "0000000000000000 1",
          "secrets 0",
          "proxies 0",
        ],
      });
      expect(await containersLeft()).toBe("");
    });

    it("has its dates on the office's clock", async () => {
      vi.stubEnv("TZ", "Asia/Tokyo");
      const { log } = await run(`office.log(new Date("2026-12-01T22:00:00Z").getHours());`);
      expect(log).toEqual(["7"]);
    });

    it("can't run a program it writes, nor fill the workstation's disk", async () => {
      const { log } = await run(`import { execFileSync } from "node:child_process";
        import { appendFileSync, writeFileSync } from "node:fs";
        ${TRIED}
        writeFileSync("/tool/program", "#!/bin/sh\\necho out", { mode: 0o755 });
        await tried("program", () => String(execFileSync("/tool/program")));
        const megabyte = Buffer.alloc(1024 * 1024);
        await tried("disk", () => { for (let at = 0; at < 2000; at += 1) appendFileSync("/tool/large", megabyte); return "it all"; });`);

      expect(log).toEqual(["program EACCES", "disk ENOSPC"]);
    });

    it("is ended when it takes more memory than it has outside of Node's own", async () => {
      const { end } = await run(
        `const all = []; for (;;) all.push(Buffer.alloc(16 * 1024 * 1024, 1));`,
      );

      expect(end).toMatchObject({
        kind: "failed",
        error: { message: "It used more than its 256 MB of memory." },
      });
      expect(await containersLeft()).toBe("");
    });

    it("is told apart from a crash when it takes more memory than Node may have", async () => {
      const { end } = await run(
        `const all = []; for (;;) all.push(new Array(1e5).fill(all.length));`,
      );

      expect(end).toMatchObject({
        kind: "failed",
        error: { message: "It used more than its 256 MB of memory." },
      });
    });

    it("leaves no container of a run that is stopped as it never lets go", async () => {
      const stopping = new AbortController();
      const { end } = await run(
        "office.data.list(); setTimeout(() => { for (;;); }, 0);",
        stopping.signal,
        () => {
          setTimeout(() => stopping.abort(), 200);
          return Promise.resolve({ names: [] });
        },
      );

      expect(end).toEqual({ kind: "stopped" });
      expect(await containersLeft()).toBe("");
    });

    it("removes what an earlier start of The Office left", async () => {
      const stopping = new AbortController();
      const running = run(
        "office.data.list();",
        stopping.signal,
        () => new Promise(() => undefined),
      );
      try {
        await expect.poll(containersLeft, { timeout: 30_000 }).not.toBe("");

        await containers.removeLeftovers();

        await expect.poll(containersLeft, { timeout: 30_000 }).toBe("");
      } finally {
        stopping.abort();
        await running;
      }
    });
  },
);
