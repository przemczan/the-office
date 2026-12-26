import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { checkLanguageServer, type CheckResult } from "./language-server-check.ts";
import { EXPIRY_MESSAGE } from "./stand-in-server.fixtures.ts";

const STAND_IN = fileURLToPath(new URL("stand-in-server.fixtures.ts", import.meta.url));
const AMPLE_MS = 20_000;

describe("checkLanguageServer", { concurrency: true }, () => {
  let folder: string;
  before(() => {
    folder = mkdtempSync(join(tmpdir(), "language-server-check-"));
  });
  after(() => rmSync(folder, { recursive: true }));

  const check = (behaviour: string, answerMs = AMPLE_MS): Promise<CheckResult> =>
    checkLanguageServer(process.execPath, [STAND_IN, behaviour, join(folder, behaviour)], {
      answerMs,
      endMs: AMPLE_MS,
    });

  const assertNothingRuns = async (behaviour: string) => {
    const pids = JSON.parse(readFileSync(join(folder, behaviour), "utf8")) as number[];
    assert.equal(pids.length, 2);
    const deadline = Date.now() + 5_000;
    while (pids.some(isRunning) && Date.now() < deadline) await delay(20);
    assert.deepEqual(pids.filter(isRunning), []);
  };

  it("passes a server that answers, and ends it and what it started", async () => {
    assert.deepEqual(await check("answers"), { answered: true });
    await assertNothingRuns("answers");
  });

  it("fails an expired build that quits, with what it wrote", async () => {
    assert.deepEqual(await check("expired"), {
      answered: false,
      reason: "quit before answering initialize (exit code 7)",
      output: EXPIRY_MESSAGE,
    });
    await assertNothingRuns("expired");
  });

  it("fails a server that never answers, and ends it", async () => {
    // Long enough for the stand-in to start and write its process ids.
    assert.deepEqual(await check("never-answers", 3_000), {
      answered: false,
      reason: "gave no answer to initialize within 3 s",
      output: "",
    });
    await assertNothingRuns("never-answers");
  });

  it("fails a server that answers with an error", async () => {
    const result = await check("answers-with-an-error");
    assert.ok(!result.answered);
    assert.match(result.reason, /answered initialize with an error: .*no index/);
    await assertNothingRuns("answers-with-an-error");
  });

  it("fails a command that isn't there", async () => {
    const result = await checkLanguageServer(join(folder, "missing"), [], {
      answerMs: AMPLE_MS,
      endMs: AMPLE_MS,
    });
    assert.ok(!result.answered);
    assert.match(result.reason, /could not be started: .*ENOENT/);
  });
});

/** Whether the process still runs; one that ended but isn't reaped yet doesn't. */
function isRunning(pid: number): boolean {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return !stat.slice(stat.lastIndexOf(")") + 2).startsWith("Z");
  } catch {
    return false;
  }
}
