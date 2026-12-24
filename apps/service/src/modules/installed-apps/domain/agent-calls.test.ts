import { describe, expect, it } from "vitest";
import { needsTheUser, refusedCall, ruledOn, type RunAsked } from "./agent-calls.js";
import { reasonForAgents, textForAgents } from "./agents-text.js";
import { addInstalledApp, type InstalledApp } from "./installed-app.js";
import { OPERATIONS, type OperationCommand } from "./operations.js";
import type { AgentPermission } from "./permissions.js";
import type { RunResult } from "./run-result.js";
import { endChange, startChange } from "./running-change.js";
import { ED25519_KEY } from "./server.fixtures.js";
import type { Server } from "./server.js";

const AT = new Date("2026-12-24T10:00:00.000Z");
const ANN = { userId: "user-ann", name: "Ann Lee" };
const DWIGHT = {
  kind: "person",
  roleKey: "devops",
  name: "Dwight",
  threadId: "thread-1",
  taskId: null,
  askedBy: ANN,
} as const;
const SERVER = { id: "server-1", name: "nas", address: "nas.lan", port: 2222 } as Server;

function commandOf(line: string): OperationCommand {
  return { line, runAs: "root", timeLimitSeconds: 600 };
}

function anApp(permission: AgentPermission, changes: Partial<InstalledApp> = {}): InstalledApp {
  const made = { user: ANN, at: AT, newId: () => "entry-1" };
  const given = {
    id: "app-1",
    projectId: "the-office",
    name: "office",
    mark: "production",
    account: "office-app-ab12",
    publicKey: ED25519_KEY,
  } as const;
  return {
    ...addInstalledApp(given, SERVER, made).app,
    commands: Object.fromEntries(OPERATIONS.map((each) => [each, commandOf(`run ${each}`)])),
    permissions: Object.fromEntries(OPERATIONS.map((each) => [each, permission])),
    ...changes,
  };
}

const UPDATE = { operation: "update", skipBackup: false } as const;
const UPDATE_ALONE = { operation: "update", skipBackup: true } as const;

function start(app: InstalledApp, skipBackup: boolean, asked: RunAsked) {
  let count = 0;
  return startChange(app, {
    operation: "update",
    skipBackup,
    backUpFirst: false,
    ...asked,
    at: AT,
    newId: () => `run-${(count += 1)}`,
  });
}

const SUCCEEDED: RunResult = {
  ending: "succeeded",
  reason: null,
  exitCode: 0,
  output: "",
  cutBytes: 0,
};

/** The app once its backup succeeded, with the permissions it has by then. */
function backedUp(started: InstalledApp, permissions: InstalledApp["permissions"]) {
  const change = started.runningChange;
  if (change === null) throw new Error("No backup runs.");
  return endChange({ ...started, permissions }, change, SUCCEEDED, AT, String);
}

describe("an Agent's call on an Installed app", () => {
  it.each(OPERATIONS)("asks the user for %s unless it is Allowed", (operation) => {
    const call = { operation, skipBackup: false };
    expect(needsTheUser(anApp("asked-first"), call)).toBe(true);
    expect(needsTheUser(anApp("allowed"), call)).toBe(false);
  });

  it("asks the user to skip the backup before a Production update even when it is Allowed", () => {
    expect(needsTheUser(anApp("allowed"), UPDATE_ALONE)).toBe(true);
    expect(needsTheUser(anApp("allowed", { mark: "test" }), UPDATE_ALONE)).toBe(false);
  });

  it("is ruled on the command, the backup's command, the permission and the mark", () => {
    const app = anApp("allowed");
    const changed = [
      anApp("asked-first"),
      anApp("allowed", { mark: "test" }),
      anApp("allowed", { commands: { ...app.commands, update: commandOf("other") } }),
      anApp("allowed", { commands: { ...app.commands, "back-up": commandOf("other") } }),
    ];

    expect(ruledOn(anApp("allowed"), UPDATE)).toBe(ruledOn(app, UPDATE));
    for (const other of changed) expect(ruledOn(other, UPDATE)).not.toBe(ruledOn(app, UPDATE));
  });

  it("starts only while it is still ruled on the same", () => {
    const app = anApp("allowed");
    const asked = { by: DWIGHT, approvedBy: null, ruledOn: ruledOn(app, UPDATE) };

    const started = start(app, false, asked);
    expect(started.app.runningChange).toMatchObject({ operation: "back-up", by: DWIGHT });

    expect(() => start(anApp("off"), false, asked)).toThrow("changed since the call was ruled");
    expect(() => start(app, false, { by: DWIGHT, approvedBy: null })).toThrow("Call again.");
  });

  it("doesn't update after its backup once Update's permission changed meanwhile", () => {
    const app = anApp("allowed");
    const asked = { by: DWIGHT, approvedBy: null, ruledOn: ruledOn(app, UPDATE) };

    const byAgent = start(app, false, asked).app;
    expect(backedUp(byAgent, app.permissions).app.runningChange?.operation).toBe("update");
    const refused = backedUp(byAgent, {});
    expect(refused.app.runningChange).toBeNull();
    expect(refused.entries[1]).toMatchObject({
      operation: "update",
      ending: "did-not-start",
      reason: "What Agents may do with Update changed while the backup ran.",
    });

    const byUser = start(app, false, { by: { kind: "user", ...ANN }, approvedBy: null }).app;
    expect(backedUp(byUser, {}).app.runningChange?.operation).toBe("update");
  });

  it("skips the backup only with a user's approval, who the record names", () => {
    const app = anApp("allowed");
    const asked = { by: DWIGHT, ruledOn: ruledOn(app, UPDATE_ALONE) };
    const ada = { kind: "person", roleKey: "cto", name: "Ada" } as const;

    expect(start(app, true, { ...asked, approvedBy: { kind: "user", ...ANN } }).entries).toEqual([
      expect.objectContaining({
        by: DWIGHT,
        approvedBy: { kind: "user", ...ANN },
        backupSkippedBy: ANN,
      }),
    ]);
    expect(() => start(app, true, { ...asked, approvedBy: ada })).toThrow("Only the user");
    expect(() => start(app, true, { ...asked, approvedBy: null })).toThrow("Only the user");
  });

  it("leaves an entry when it is refused, of an operation with no command too", () => {
    const refused = { id: "entry-2", by: DWIGHT, at: AT, reason: "Denied." };
    expect(refusedCall(anApp("off"), "logs", refused)).toMatchObject({
      commandLine: "run logs",
      runAs: "root",
      ending: "refused",
      reason: "Denied.",
      output: null,
    });
    expect(refusedCall(anApp("off", { commands: {} }), "logs", refused).commandLine).toBe(
      "No command yet",
    );
  });
});

describe("what Agents read of an Installed app", () => {
  it("hides the Server's address and the account, as whole words alone", () => {
    const text = "ssh office-app-ab12@NAS.lan, then nas.lan.example and nas.";
    expect(textForAgents(text, anApp("allowed"), SERVER)).toBe(
      "ssh [hidden]@[hidden], then nas.lan.example and nas.",
    );
  });

  it("hides the port and the addresses found in why a connection failed", () => {
    expect(
      reasonForAgents(
        "Nothing answers on port 2222. The name was found (10.0.0.7).",
        anApp("allowed"),
        SERVER,
      ),
    ).toBe("Nothing answers on its port. The name was found ([hidden]).");
    expect(
      reasonForAgents(
        "Nothing answers on port 22. The name was found (fd00::7, ::1). It ended at 10:42:07: retry.",
        anApp("allowed"),
        SERVER,
      ),
    ).toBe(
      "Nothing answers on its port. The name was found ([hidden], [hidden]). It ended at 10:42:07: retry.",
    );
  });
});
