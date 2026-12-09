import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { DEFAULT_FILES_SPACE_SETTINGS } from "../../domain/files-space-settings.js";
import { PostgresFilesSpaceSettings } from "./postgres-files-space-settings.js";

let app: INestApplication;
let settings: PostgresFilesSpaceSettings;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresFilesSpaceSettings],
  }));
  settings = app.get(PostgresFilesSpaceSettings);
});

afterAll(async () => {
  await app.close();
});

describe("PostgresFilesSpaceSettings", () => {
  // Saves only the defaults: every test file shares the one row.
  it("saves the settings in their one row, and saves them again over it", async () => {
    await settings.save(DEFAULT_FILES_SPACE_SETTINGS);
    await settings.save(DEFAULT_FILES_SPACE_SETTINGS);

    expect(await settings.read()).toEqual(DEFAULT_FILES_SPACE_SETTINGS);
  });
});
