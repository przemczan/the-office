import { describe, expect, it } from "vitest";
import { z } from "zod";
import { runWithToolBehind, toolBehind } from "../../../platform/events/tool-behind.js";
import type { OfficeTool } from "../ports/office-tool.js";
import { OfficeToolRegistry } from "./office-tool-registry.js";
import type { OfficeToolCall } from "../ports/office-tool.js";
import { RUN_EVERY_CALL } from "../ports/office-tool-ruling.fixtures.js";

function officeTool(name: string): OfficeTool {
  return {
    name,
    area: "core",
    description: `The ${name} tool.`,
    input: z.object({}),
    run: () => Promise.resolve({ text: "Done.", isError: false }),
  };
}

/** A ruling that runs every call, with what `allowed` says allowed it. */
function ruledBy(allowed: Record<string, unknown>) {
  return { rule: () => Promise.resolve({ kind: "run" as const, ...allowed }) };
}

describe("OfficeToolRegistry", () => {
  it("gives the tools of the names asked for, in their order", () => {
    const registry = new OfficeToolRegistry();
    const [note, decision, attach] = ["handover_note", "open_decision", "attach"].map(officeTool);
    for (const tool of [note, decision, attach]) registry.register(tool as OfficeTool);

    expect(
      registry.named(["attach", "handover_note"], RUN_EVERY_CALL).map(({ name }) => name),
    ).toEqual(["attach", "handover_note"]);
    expect(registry.named([], RUN_EVERY_CALL)).toEqual([]);
  });

  it("refuses a name no module registered, naming it", () => {
    const registry = new OfficeToolRegistry();
    registry.register(officeTool("attach"));

    expect(() => registry.named(["attach", "consult", "open_decision"], RUN_EVERY_CALL)).toThrow(
      "No Office tool is registered as consult, open_decision.",
    );
  });

  it("refuses a second tool of a name, and a name that isn't snake_case", () => {
    const registry = new OfficeToolRegistry();
    registry.register(officeTool("attach"));

    expect(() => registry.register(officeTool("attach"))).toThrow(
      "An Office tool named attach is registered already.",
    );
    expect(() => registry.register(officeTool("Open Decision"))).toThrow(
      '"Open Decision" is not an Office tool\'s name: write it in snake_case.',
    );
  });

  it("refuses a tool with no area, naming it", () => {
    const registry = new OfficeToolRegistry();
    const { area: _area, ...withoutArea } = officeTool("attach");

    expect(() => registry.register(withoutArea as unknown as OfficeTool)).toThrow(
      "The Office tool attach has no area: give it its area, or Core.",
    );
  });

  it("runs a call held for approval with the user or the Consultant who allowed it", async () => {
    const registry = new OfficeToolRegistry();
    const calls: OfficeToolCall[] = [];
    registry.register({
      ...officeTool("detach_office_clone"),
      run: (_input, call) => {
        calls.push(call);
        return Promise.resolve({ text: "Done.", isError: false });
      },
    });
    const call = { sessionId: "s-1", outputFolder: "/out" } as unknown as OfficeToolCall;

    for (const allowed of [{}, { allowedByConsultant: "cto" }]) {
      const [tool] = registry.named(["detach_office_clone"], ruledBy(allowed));
      await tool?.run({}, call);
    }

    expect(calls[0]).toStrictEqual(call);
    expect(calls[1]).toEqual({ ...call, allowedByConsultant: "cto" });
  });

  it("runs a call with the Shelf tool behind its Thread, or none, never the one around it", async () => {
    const registry = new OfficeToolRegistry();
    const seen: unknown[] = [];
    registry.register({
      ...officeTool("create_task"),
      run: async (_input, call) => {
        await Promise.resolve();
        seen.push(toolBehind(), "startedByTool" in call);
        return { text: "Done.", isError: false };
      },
    });
    const tool = { toolId: "tool-1", questionId: "question-1", name: "Morning report", version: 3 };
    const call = {} as OfficeToolCall;

    await registry.named(["create_task"], ruledBy({ startedByTool: tool }))[0]?.run({}, call);
    await runWithToolBehind(tool, () =>
      registry.named(["create_task"], RUN_EVERY_CALL)[0]?.run({}, call),
    );

    expect(seen).toEqual([tool, false, undefined, false]);
    expect(toolBehind()).toBeUndefined();
  });
});
