import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { StageRunLogs } from "./stage-run-logs.js";

async function aStageRunLogs(): Promise<{ logs: StageRunLogs; officeData: OfficeDataDirectory }> {
  const officeData = new OfficeDataDirectory(await mkdtemp(join(tmpdir(), "office-run-logs-")));
  return { logs: new StageRunLogs(officeData), officeData };
}

describe("StageRunLogs", () => {
  it("makes an empty log, replacing one left before", async () => {
    const { logs } = await aStageRunLogs();
    await writeFile(await logs.start("task", "run"), "left\n");

    const file = await logs.start("task", "run");

    expect(await readFile(file, "utf8")).toBe("");
  });

  it("reads from a byte offset on, nothing for a run with no log", async () => {
    const { logs } = await aStageRunLogs();
    expect(await logs.read("task", "run", 3)).toEqual({ text: "", nextOffset: 3 });
    await writeFile(await logs.start("task", "run"), "one\ntwo\n");

    expect(await logs.read("task", "run", 4)).toEqual({ text: "two\n", nextOffset: 8 });
  });

  it("removes a run's log", async () => {
    const { logs } = await aStageRunLogs();
    const file = await logs.start("task", "run");

    await logs.remove("task", "run");

    expect(await stat(file).catch(() => undefined)).toBeUndefined();
  });

  it("sweeps the logs a stop left, of every Task", async () => {
    const { logs, officeData } = await aStageRunLogs();
    const files = [await logs.start("task-1", "run"), await logs.start("task-2", "run")];

    await logs.sweep();

    for (const file of files) expect(await stat(file).catch(() => undefined)).toBeUndefined();
    expect(await stat(officeData.folder("stage-run-logs")).catch(() => undefined)).toBeUndefined();
  });
});
