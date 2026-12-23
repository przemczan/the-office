import { describe, expect, it } from "vitest";
import { linux } from "../../../../platform/os/linux.js";
import { engineTaskFolder } from "./engine-output-folders.js";

// The folders are the ones the engine wrote a background command's output to in task 06's probes.
describe("engineTaskFolder", () => {
  it("names the folder the engine writes a session's background output to on Linux", () => {
    const system = linux({ variables: {}, homeDirectory: "/root", userId: 0, groupId: 0 });

    expect(
      engineTaskFolder(system, "/tmp/office-probe-JGuYsP", "479d801d-1cdc-4064-ac9d-d2afb0148d14"),
    ).toBe("/tmp/claude-0/-tmp-office-probe-JGuYsP/479d801d-1cdc-4064-ac9d-d2afb0148d14/tasks");
  });
});
