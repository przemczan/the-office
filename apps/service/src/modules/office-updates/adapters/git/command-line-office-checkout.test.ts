import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  externalCallsForTests,
  recordingExternalCalls,
} from "../../../../platform/external-calls/external-calls.fixtures.js";
import { CommandLineOfficeCheckout } from "./command-line-office-checkout.js";
import { createOfficeCheckout, type OfficeCheckoutForTests } from "./office-checkout.fixtures.js";

let folder: string;
let fixture: OfficeCheckoutForTests;
let checkout: CommandLineOfficeCheckout;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-checkout-"));
  fixture = await createOfficeCheckout(folder);
  checkout = new CommandLineOfficeCheckout(fixture.path, externalCallsForTests());
});

afterEach(() => rm(folder, { recursive: true, force: true }));

describe("The Office's checkout against its upstream", () => {
  it("fetches the upstream and lists the commits it is behind, newest first", async () => {
    const [older, newer] = await fixture.pushNewer("Add the launcher", "Add Settings › Updates");

    const read = await checkout.readUpstream();

    expect(read.behind.map(({ commit, subject }) => ({ commit, subject }))).toEqual([
      { commit: newer, subject: "Add Settings › Updates" },
      { commit: older, subject: "Add the launcher" },
    ]);
    expect(read.newest?.commit).toBe(newer);
    expect(read.fetchProblem).toBeUndefined();
  });

  it("sees local changes to tracked files", async () => {
    await fixture.changeLocally();

    expect((await checkout.readUpstream()).localChanges).toBe(true);
  });

  it("records its fetch of an upstream on another machine alone", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    externalCalls.findProjectsWith((hint) => ("folder" in hint ? "The Office" : undefined));
    const recording = new CommandLineOfficeCheckout(fixture.path, externalCalls);

    await recording.readUpstream();
    expect(recorded).toEqual([]);
    execFileSync("git", ["remote", "set-url", "origin", "https://127.0.0.1:1/office.git"], {
      cwd: fixture.path,
    });
    const read = await recording.readUpstream();

    expect(read.fetchProblem).toContain("couldn't be fetched");
    expect(recorded.map(({ call, failed }) => ({ ...call, failed }))).toEqual([
      { service: "git", operation: "fetch", project: "The Office", failed: true },
    ]);
  });
});
