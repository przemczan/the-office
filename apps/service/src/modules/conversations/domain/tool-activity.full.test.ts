import { describe, expect, it } from "vitest";
import { toolActivitySummary } from "./tool-activity.js";

const FOLDER = "/office/bases";
const SHOWN = (text: string): string => text;

describe("a tool call's line in the log", () => {
  it("names a path inside the session's folder from there", () => {
    expect(
      toolActivitySummary({ file_path: "/office/bases/admin-panel/README.md" }, FOLDER, SHOWN),
    ).toBe("admin-panel/README.md");
    expect(
      toolActivitySummary(
        { file_path: "C:\\office\\bases\\admin\\a.ts" },
        "C:\\office\\bases",
        SHOWN,
      ),
    ).toBe("admin\\a.ts");
  });

  it("names the file, pattern, command, address or query the call was about", () => {
    expect(toolActivitySummary({ file_path: "/elsewhere/README.md" }, FOLDER, SHOWN)).toBe(
      "/elsewhere/README.md",
    );
    expect(
      toolActivitySummary(
        { operation: "goToDefinition", filePath: "/elsewhere/a.ts", line: 5, character: 3 },
        FOLDER,
        SHOWN,
      ),
    ).toBe("/elsewhere/a.ts");
    expect(toolActivitySummary({ pattern: "deploy", path: "/bases/admin" }, FOLDER, SHOWN)).toBe(
      "deploy",
    );
    expect(toolActivitySummary({ command: "git log --oneline -5" }, FOLDER, SHOWN)).toBe(
      "git log --oneline -5",
    );
    expect(
      toolActivitySummary({ url: "https://example.com", prompt: "Summarize" }, FOLDER, SHOWN),
    ).toBe("https://example.com");
  });

  it("is empty for a call with nothing to name", () => {
    expect(toolActivitySummary({ todos: [] }, FOLDER, SHOWN)).toBe("");
    expect(toolActivitySummary(undefined, FOLDER, SHOWN)).toBe("");
  });

  it("names the command key or command line of run_project_command", () => {
    expect(toolActivitySummary({ command: "test" }, FOLDER, SHOWN)).toBe("test");
    expect(toolActivitySummary({ commandLine: "npx vitest run a.test.ts" }, FOLDER, SHOWN)).toBe(
      "npx vitest run a.test.ts",
    );
  });

  it("writes an Office tool's input as its fields, leaving out empty ones", () => {
    expect(
      toolActivitySummary(
        {
          taskId: "t-1",
          route: " done ",
          count: 3,
          final: false,
          note: "",
          blank: "  ",
          none: null,
          missing: undefined,
          list: [],
          map: {},
        },
        FOLDER,
        SHOWN,
      ),
    ).toBe("taskId: t-1\nroute: done\ncount: 3\nfinal: false");
  });

  it("writes nested objects and arrays as JSON and reads paths from the folder", () => {
    expect(
      toolActivitySummary(
        { items: ["a", 1], options: { deep: true }, where: "/office/bases/x/y.ts" },
        FOLDER,
        SHOWN,
      ),
    ).toBe('items: ["a",1]\noptions: {"deep":true}\nwhere: x/y.ts');
  });

  it("cuts a field's value at 200 characters when writing the fields", () => {
    const plan = "p".repeat(500);
    expect(toolActivitySummary({ plan }, FOLDER, SHOWN)).toBe(`plan: ${"p".repeat(200)}…`);
  });

  it("is empty when no field has anything to show", () => {
    expect(toolActivitySummary({}, FOLDER, SHOWN)).toBe("");
    expect(toolActivitySummary({ note: "", list: [] }, FOLDER, SHOWN)).toBe("");
  });

  it("keeps a command over 200 characters whole", () => {
    const command = `npx vitest run ${"apps/service/src/a.test.ts ".repeat(20)}--reporter=dot`;
    expect(toolActivitySummary({ command }, FOLDER, SHOWN)).toBe(command);
  });

  it("keeps a command's line breaks, leaving out only the space around it", () => {
    const command = "git log \\\n  --oneline -5\n\ngit status";
    expect(toolActivitySummary({ command: `\n  ${command}\n` }, FOLDER, SHOWN)).toBe(command);
  });

  it("hides a Secret value before a field is cut or written as JSON", () => {
    const secret = 's3cr3t"token';
    const hidden = (text: string): string => text.replaceAll(secret, "[secret TOKEN]");
    expect(toolActivitySummary({ command: `curl -H ${secret}` }, FOLDER, hidden)).toBe(
      "curl -H [secret TOKEN]",
    );
    expect(
      toolActivitySummary(
        { note: `${"n".repeat(195)}${secret}`, headers: { auth: secret } },
        FOLDER,
        hidden,
      ),
    ).toBe(`note: ${"n".repeat(195)}[secr…\nheaders: {"auth":"[secret TOKEN]"}`);
  });
});
