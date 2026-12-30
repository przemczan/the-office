import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestApplication } from "../../../../../test/test-application.js";
import { rolledBack } from "../../../../../test/test-database.js";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import { DEFAULT_CONTEXT_POLICY_SETTINGS } from "../../domain/context-policy.js";
import { DEFAULT_STAGE_CONTEXT_LIMITS } from "../../domain/stage-context-limits.js";
import { conversationsSettings } from "./conversations-settings.schema.js";
import { PostgresConversationsSettings } from "./postgres-conversations-settings.js";

let app: INestApplication;
let settings: PostgresConversationsSettings;

beforeAll(async () => {
  ({ app } = await startTestApplication({
    database: true,
    providers: [PostgresConversationsSettings],
  }));
  settings = app.get(PostgresConversationsSettings);
});

afterAll(async () => {
  await app.close();
});

describe("PostgresConversationsSettings", () => {
  // Saves only the default: every test file shares the row, which each Context policy decision on
  // a Stage reads.
  it("saves the size threshold in its one row, and saves it again over it", async () => {
    const { sizeThreshold } = DEFAULT_CONTEXT_POLICY_SETTINGS;

    await settings.changeSizeThreshold(sizeThreshold);
    await settings.changeSizeThreshold(sizeThreshold);

    expect(await settings.sizeThreshold()).toBe(sizeThreshold);
  });

  it("saves the Stage context limits beside it, and saves them again over them", async () => {
    await settings.changeStageContextLimits(DEFAULT_STAGE_CONTEXT_LIMITS);
    await settings.changeStageContextLimits(DEFAULT_STAGE_CONTEXT_LIMITS);

    expect(await settings.stageContextLimits()).toEqual(DEFAULT_STAGE_CONTEXT_LIMITS);
    expect(await settings.sizeThreshold()).toBe(DEFAULT_CONTEXT_POLICY_SETTINGS.sizeThreshold);
  });

  // Rolled back: every test file shares the row, which each chat's next message reads.
  it("keeps drawn parts off until they are switched on, beside the others", async () => {
    const found = await rolledBack(app.get<Database>(DATABASE), async (transaction) => {
      await transaction.delete(conversationsSettings);
      const inTransaction = new PostgresConversationsSettings(transaction);
      const unsaved = await inTransaction.drawnParts();
      await inTransaction.changeSizeThreshold(DEFAULT_CONTEXT_POLICY_SETTINGS.sizeThreshold);
      const byDefault = await inTransaction.drawnParts();
      await inTransaction.changeDrawnParts(true);
      const switchedOn = await inTransaction.drawnParts();
      const limits = await inTransaction.stageContextLimits();
      await inTransaction.changeDrawnParts(false);
      return { unsaved, byDefault, switchedOn, limits, off: await inTransaction.drawnParts() };
    });

    expect(found).toEqual({
      unsaved: false,
      byDefault: false,
      switchedOn: true,
      limits: DEFAULT_STAGE_CONTEXT_LIMITS,
      off: false,
    });
  });
});
