import { describe, expect, it, vi } from "vitest";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { APP_READING_MS } from "../domain/installed-app-read.js";
import type { ToolInstalledApps } from "../domain/row-installed-apps.js";
import type { ShelfTool } from "../domain/shelf-tool.js";
import type { ToolAccess } from "../domain/tool-access.js";
import { INSTALLED_APPS, RecordedInstalledApps, SwitchedAlarm } from "../shelf-tools.fixtures.js";
import { InstalledAppReads } from "./installed-app-reads.js";

const BOTH: ToolAccess = {
  "read-installed-app-status": "allowed",
  "read-installed-app-logs": "allowed",
};
const PICKED: ToolInstalledApps = {
  "read-installed-app-status": [INSTALLED_APPS.open, INSTALLED_APPS.closed],
  "read-installed-app-logs": [INSTALLED_APPS.open],
};
const LIST = { call: "installed-apps.list" } as const;
const statusOf = (app: string) => ({ call: "installed-apps.status", app }) as const;
const logsOf = (app: string) => ({ call: "installed-apps.logs", app }) as const;

function aTool(access: ToolAccess = BOTH, installedApps = PICKED): ShelfTool {
  return { id: "tool", name: "App watch", access, installedApps } as ShelfTool;
}

function reading(testInstance = false) {
  const apps = new RecordedInstalledApps();
  const alarm = new SwitchedAlarm();
  return {
    apps,
    alarm,
    reads: new InstalledAppReads(apps, alarm, new OfficeTestInstance(testInstance)),
  };
}

describe("what a tool reads of Installed apps", () => {
  it("lists the apps picked for either row, each with what may be read of it", async () => {
    const { content } = await reading().reads.answer(aTool(), LIST);
    expect(content).toEqual({
      apps: [
        expect.objectContaining({ name: "Radar", mark: "production", status: true, logs: true }),
        expect.objectContaining({ name: "Ledger", status: true, logs: false }),
      ],
    });

    const statusOff: ToolAccess = { "read-installed-app-logs": "allowed" };
    const { content: logsAlone } = await reading().reads.answer(aTool(statusOff), LIST);
    expect(logsAlone).toEqual({ apps: [expect.objectContaining({ status: false, logs: true })] });
  });

  it("reads each app as far as it is picked, and one not picked as one that isn't there", async () => {
    const { reads, apps } = reading();
    await expect(reads.answer(aTool(), statusOf(INSTALLED_APPS.closed))).resolves.toMatchObject({
      app: { id: INSTALLED_APPS.closed, name: "Ledger", projectName: "Shown" },
      content: { version: "1.2.0", health: "healthy" },
    });
    const gone = "50000000-0000-4000-8000-000000000009";
    for (const app of [INSTALLED_APPS.closed, gone]) {
      await expect(reads.answer(aTool(), logsOf(app))).rejects.toMatchObject({
        code: "not-available",
        message: "This Installed app isn't among those this tool may read.",
      });
    }
    expect(apps.asked).toEqual([{ appId: INSTALLED_APPS.closed, reading: "status" }]);
  });

  it("is refused once an app keeps it waiting too long", async () => {
    vi.useFakeTimers();
    try {
      const { reads, apps } = reading();
      vi.spyOn(apps, "read").mockReturnValue(new Promise(() => undefined));
      const refused = reads
        .answer(aTool(), statusOf(INSTALLED_APPS.open))
        .catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(APP_READING_MS);
      expect(await refused).toMatchObject({
        code: "no-answer",
        message: "The app didn't answer within 40 seconds.",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("is refused while the row is Off, and while nothing is picked for it", async () => {
    const { reads } = reading();
    for (const call of [LIST, statusOf(INSTALLED_APPS.open), logsOf(INSTALLED_APPS.open)]) {
      await expect(reads.answer(aTool({}, {}), call)).rejects.toMatchObject({
        code: "not-allowed",
      });
      await expect(reads.answer(aTool(BOTH, {}), call)).rejects.toMatchObject({
        code: "no-installed-apps",
      });
    }
  });

  it("reads nothing under the fire alarm or in a test instance", async () => {
    const { reads, alarm, apps } = reading();
    alarm.on = true;
    const call = statusOf(INSTALLED_APPS.open);
    await expect(reads.answer(aTool(), call)).rejects.toMatchObject({ code: "alarm" });
    expect(apps.asked).toEqual([]);

    await expect(reading(true).reads.answer(aTool(), call)).rejects.toMatchObject({
      code: "test-instance",
      message: "A test instance of The Office (OFFICE_TEST_INSTANCE) doesn't read Installed apps.",
    });
  });
});
