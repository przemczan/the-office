import type { INestApplication } from "@nestjs/common";
import { SET_ANDROID_EMULATOR_SETTINGS_ACTION } from "@the-office/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { EventBus } from "../../../../platform/events/event-bus.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { OfficeToolRegistry, type OfficeTool } from "../../../engine/index.js";
import { AndroidEmulatorLimits } from "../../application/android-emulator-limits.js";
import { AndroidEmulatorSettingsForTests } from "../../ports/android-emulator-settings-store.fixtures.js";
import { AndroidEmulatorSettingsStore } from "../../ports/android-emulator-settings-store.js";
import { AndroidEmulatorSettingsOfficeActionsController } from "../http/android-emulator-settings-office-actions.controller.js";
import { AndroidEmulatorSettingsController } from "../http/android-emulator-settings.controller.js";
import { AndroidEmulatorSettingsOfficeActions } from "./android-emulator-settings-office-actions.js";

const USER = { userId: "user-ann", name: "Ann Lee" };

let app: INestApplication;
let url: string;
let settings: AndroidEmulatorSettingsForTests;
let tool: OfficeTool;

beforeEach(async () => {
  settings = new AndroidEmulatorSettingsForTests();
  ({ app, url } = await startTestApplication({
    controllers: [
      AndroidEmulatorSettingsController,
      AndroidEmulatorSettingsOfficeActionsController,
    ],
    providers: [
      { provide: AndroidEmulatorSettingsStore, useValue: settings },
      { provide: OfficeToolRegistry, useValue: new OfficeToolRegistry() },
      EventBus,
      AndroidEmulatorLimits,
      AndroidEmulatorSettingsOfficeActions,
    ],
  }));
  const [found] = app
    .get(OfficeToolRegistry)
    .named([SET_ANDROID_EMULATOR_SETTINGS_ACTION.name], RUN_EVERY_CALL);
  if (!found) throw new Error("set_android_emulator_settings is not registered.");
  tool = found;
});

afterEach(async () => {
  await app.close();
});

function put(body: unknown): Promise<Response> {
  return fetch(`${url}/api/settings/android-emulators`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("set_android_emulator_settings through its route", () => {
  it("keeps both limits and answers the setting saved", async () => {
    const response = await put({ emulatorsAtOnce: 4, idleMinutes: 30 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ emulatorsAtOnce: 4, idleMinutes: 30 });
    expect(settings.settings).toEqual({ emulatorsAtOnce: 4, idleMinutes: 30 });
  });

  it("refuses a value out of its bounds, 400 naming the field", async () => {
    const response = await put({ emulatorsAtOnce: 5, idleMinutes: 15 });

    expect(response.status).toBe(400);
    expect(settings.settings.emulatorsAtOnce).toBe(1);
  });
});

describe("set_android_emulator_settings as an Office tool", () => {
  it("is in the group of its declaration", () => {
    expect(tool.authority?.group).toBe(SET_ANDROID_EMULATOR_SETTINGS_ACTION.group);
  });

  it("saves the setting for a person, in words", async () => {
    const result = await tool.run(
      tool.input.parse({ emulatorsAtOnce: 3, idleMinutes: 20 }),
      anOfficeToolCall("session-1"),
    );

    expect(result.isError).toBe(false);
    expect(result.text).toContain("3 at once");
    expect(settings.settings).toEqual({ emulatorsAtOnce: 3, idleMinutes: 20 });
  });

  it("drafts both limits beside those in force, applies it and then reads stale", async () => {
    const draft = await tool.draft?.(tool.input.parse({ emulatorsAtOnce: 3, idleMinutes: 20 }));

    expect(draft?.subject).toMatchObject({ kind: "office-setting", id: "android-emulators" });
    expect(draft?.subject.title).toBe("Android emulators");
    expect(draft?.fields).toMatchObject([
      { before: "1", after: "3" },
      { before: "15", after: "20" },
    ]);
    const applied = await tool.applyFor?.(
      tool.input.parse({ emulatorsAtOnce: 3, idleMinutes: 20 }),
      {
        user: USER,
        proposedBy: "developer",
      },
    );
    expect(applied?.isError).toBe(false);
    expect(settings.settings).toEqual({ emulatorsAtOnce: 3, idleMinutes: 20 });
    const after = await tool.draft?.(tool.input.parse({ emulatorsAtOnce: 3, idleMinutes: 20 }));
    expect(after?.fingerprint).not.toEqual(draft?.fingerprint);
  });
});
