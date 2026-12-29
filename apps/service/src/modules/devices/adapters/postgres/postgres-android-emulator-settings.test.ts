import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DEFAULT_ANDROID_EMULATOR_SETTINGS } from "../../domain/android-emulator-settings.js";
import { PostgresAndroidEmulatorSettings } from "./postgres-android-emulator-settings.js";

let app: INestApplication;
let settings: PostgresAndroidEmulatorSettings;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresAndroidEmulatorSettings],
  }));
  settings = app.get(PostgresAndroidEmulatorSettings);
});

afterAll(async () => {
  await settings.change(DEFAULT_ANDROID_EMULATOR_SETTINGS);
  await app.close();
});

describe("PostgresAndroidEmulatorSettings", () => {
  it("keeps the last settings saved, in one row", async () => {
    await settings.change({ emulatorsAtOnce: 2, idleMinutes: 30 });
    await settings.change({ emulatorsAtOnce: 4, idleMinutes: 120 });

    expect(await settings.read()).toEqual({ emulatorsAtOnce: 4, idleMinutes: 120 });
  });
});
