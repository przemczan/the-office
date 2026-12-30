import { DRAWN_PARTS_INSTRUCTIONS } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { OfficeToolRegistry } from "../../../engine/index.js";
import { anOfficeToolCall, RUN_EVERY_CALL } from "../../../engine/index.fixtures.js";
import { READ_DRAWN_PARTS_INSTRUCTIONS_TOOL } from "../../domain/session-instructions.js";
import { DrawnPartsOfficeTools } from "./drawn-parts-office-tools.js";

describe("read_drawn_parts_instructions", () => {
  it("answers the measured instructions whole, after when they hold", async () => {
    const registry = new OfficeToolRegistry();
    new DrawnPartsOfficeTools(registry).onModuleInit();
    const [tool] = registry.named([READ_DRAWN_PARTS_INSTRUCTIONS_TOOL], RUN_EVERY_CALL);

    const { text, isError } = await tool!.run({}, anOfficeToolCall("session-1"));

    expect(isError).toBe(false);
    expect(text.endsWith(DRAWN_PARTS_INSTRUCTIONS)).toBe(true);
    expect(text).toMatch(/^What follows holds only for an answer in this chat/);
  });
});
