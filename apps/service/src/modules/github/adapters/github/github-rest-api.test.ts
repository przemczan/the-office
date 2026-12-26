import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  recordingExternalCalls,
  type RecordedCall,
} from "../../../../platform/external-calls/external-calls.fixtures.js";
import { GitHubUnreachable } from "../../ports/github-api.js";
import { GitHubRequests } from "./github-requests.js";
import { GitHubRestApi } from "./github-rest-api.js";

const REPOSITORY = { owner: "office", name: "tools" };

let server: Server;
let answer: (path: string, response: ServerResponse) => void;
let api: GitHubRestApi;
let recorded: RecordedCall[];

function answering(status: number, headers: Record<string, string> = {}) {
  return (_path: string, response: ServerResponse) => {
    response.writeHead(status, headers);
    response.end("{}");
  };
}

/** What was recorded, without how long it took. */
function calls() {
  return recorded.map(({ call, failed }) => ({ ...call, failed }));
}

beforeEach(async () => {
  server = createServer((request, response) => answer(request.url ?? "", response));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const recording = recordingExternalCalls();
  recording.externalCalls.findProjectsWith((hint) =>
    "repository" in hint ? `${hint.repository.owner}/${hint.repository.name}` : undefined,
  );
  recorded = recording.recorded;
  api = new GitHubRestApi({ web: url, api: url }, new GitHubRequests(recording.externalCalls));
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe("GitHub's calls as recorded", () => {
  it.each([
    [200, {}, false],
    [404, {}, false],
    [422, {}, false],
    [401, {}, true],
    [403, { "x-ratelimit-remaining": "0" }, true],
    [429, {}, true],
    [500, {}, true],
  ])("counts HTTP %i %o as failed: %s", async (status, headers, failed) => {
    answer = answering(status, headers);

    await api.issueOf("token", REPOSITORY, 1).catch(() => undefined);

    expect(calls()).toEqual([
      { service: "GitHub", operation: "read issue", project: "office/tools", failed },
    ]);
  });

  it("counts an answer not changed since the last read as answered", async () => {
    answer = (_path, response) => {
      response.writeHead(200, { etag: '"one"' });
      response.end("{}");
    };
    await api.repositoryOf("token", REPOSITORY);
    answer = answering(304);

    await api.repositoryOf("token", REPOSITORY);

    expect(calls().map(({ failed }) => failed)).toEqual([false, false]);
  });

  it("counts GitHub being out of reach as failed", async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));

    await expect(api.userOf("token")).rejects.toThrow(GitHubUnreachable);

    expect(calls()).toEqual([
      { service: "GitHub", operation: "read user", project: undefined, failed: true },
    ]);
  });

  it.each([
    [200, false],
    [500, true],
  ])("takes a job's log, redirect and download (HTTP %i), as one call", async (status, failed) => {
    answer = (path, response) => {
      if (path === "/signed") {
        response.writeHead(status);
        response.end("one\n");
      } else {
        response.writeHead(302, { location: "/signed" });
        response.end();
      }
    };

    await api.jobLogOf("token", REPOSITORY, 1).catch(() => undefined);

    expect(calls()).toEqual([
      { service: "GitHub", operation: "download job log", project: "office/tools", failed },
    ]);
  });
});
