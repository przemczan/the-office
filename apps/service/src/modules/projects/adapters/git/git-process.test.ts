import { createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import { MeterProvider } from "@opentelemetry/sdk-metrics";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordingExternalCalls } from "../../../../platform/external-calls/external-calls.fixtures.js";
import { recorderForTests } from "../../../../platform/system-health/system-health.fixtures.js";
import { observeSystemHealth } from "../../../../platform/telemetry/system-health-metrics.js";
import { CollectingMetricReader } from "../../../../platform/telemetry/telemetry.fixtures.js";
import { officeIdentityForTests } from "../../../office-identity/index.fixtures.js";
import { GitCommandFailed } from "../../ports/git.js";
import { GitProcess, type GitCall } from "./git-process.js";
import { REAL_GIT_TEST } from "./temporary-repository.fixtures.js";

/** Nothing listens on it, so git is refused at once. */
const REFUSED = "https://127.0.0.1:1";
const TOKEN = "ghp_aTokenNobodyMaySee";

function listing(remote: string, more: Partial<GitCall> = {}): GitCall {
  return {
    folder: tmpdir(),
    gitArguments: ["ls-remote", "--", remote],
    reaches: { remote, operation: "list branches" },
    ...more,
  };
}

describe("GitProcess's external calls", REAL_GIT_TEST, () => {
  let silent: Server;
  let silentUrl: string;

  beforeEach(async () => {
    silent = createServer((socket) => void socket.on("error", () => undefined));
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    silentUrl = `https://127.0.0.1:${(silent.address() as AddressInfo).port}/shop.git`;
  });

  afterEach(() => {
    silent.close();
  });

  it("keeps a token in what git wrote off the span and the metric, and throws as before", async () => {
    const { recorder } = recorderForTests();
    const reader = new CollectingMetricReader();
    observeSystemHealth(new MeterProvider({ readers: [reader] }).getMeter("test"), recorder);
    const { externalCalls, spans } = recordingExternalCalls(recorder);
    const git = new GitProcess(officeIdentityForTests(), externalCalls);

    const failure = await git
      .output(listing(`${REFUSED}/${TOKEN}/shop.git`))
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(GitCommandFailed);
    expect((failure as GitCommandFailed).detail).toContain(TOKEN);
    const [span] = spans();
    const kept = {
      name: span?.name,
      attributes: span?.attributes,
      events: span?.events,
      status: span?.status,
    };
    expect(kept.attributes).toMatchObject({
      "office.external_call.outcome": "failed",
      "office.external_call.reason": "exit code 128",
    });
    expect(kept.events).toEqual([]);
    expect(JSON.stringify(kept)).not.toContain(TOKEN);
    const metrics = JSON.stringify((await reader.collect()).resourceMetrics.scopeMetrics);
    expect(metrics).toContain("list branches");
    expect(metrics).not.toContain(TOKEN);
    expect(metrics).not.toContain("127.0.0.1");
  });

  it("counts a git past its time as failed, and one its caller aborted as not", async () => {
    const { externalCalls, recorded, spans } = recordingExternalCalls();
    const git = new GitProcess(officeIdentityForTests(), externalCalls);

    await expect(git.run(listing(silentUrl, { timeoutMs: 300 }))).rejects.toThrow("took longer");
    await expect(git.run(listing(silentUrl, { signal: AbortSignal.timeout(300) }))).rejects.toThrow(
      "git could not run",
    );
    const stopping = new AbortController();
    setTimeout(() => stopping.abort(), 300);
    await expect(git.run(listing(silentUrl, { signal: stopping.signal }))).rejects.toThrow(
      "git could not run",
    );

    expect(recorded.map(({ failed }) => failed)).toEqual([true, true, false]);
    expect(spans().map(({ attributes }) => attributes["office.external_call.outcome"])).toEqual([
      "failed",
      "failed",
      "aborted",
    ]);
  });

  it("records no command on a remote of this machine, and none that reaches no remote", async () => {
    const { externalCalls, recorded } = recordingExternalCalls();
    const git = new GitProcess(officeIdentityForTests(), externalCalls);

    await git.run(listing(tmpdir()));
    await git.run({ folder: tmpdir(), gitArguments: ["--version"] });

    expect(recorded).toEqual([]);
  });
});
