import { describe, expect, it } from "vitest";
import { GitHubApiFailure } from "../../ports/github-api.js";
import { downloadedJobLog, endOfLog, type JobLogLimits } from "./github-job-log.js";

function unheard(): void {}

const ROOMY: JobLogLimits = { downloadedBytes: 1000, keptBytes: 1000 };

function chunksOf(text: string, size: number): Uint8Array[] {
  const bytes = Buffer.from(text);
  return Array.from({ length: Math.ceil(bytes.length / size) }, (_, index) =>
    bytes.subarray(index * size, (index + 1) * size),
  );
}

describe("the end of a job's log", () => {
  it("is the whole log when it is short, its last line unended or not", async () => {
    await expect(endOfLog(chunksOf("one\ntwo", 2), ROOMY)).resolves.toBe("one\ntwo");
    await expect(endOfLog(chunksOf("one\ntwo\n", 3), ROOMY)).resolves.toBe("one\ntwo\n");
    await expect(endOfLog([], ROOMY)).resolves.toBe("");
  });

  it.each([1, 4, 100])(
    "leaves out the line its start is cut in, in chunks of %i bytes",
    async (size) => {
      await expect(
        endOfLog(chunksOf("first\ntoken=s3cret\nlast\n", size), {
          downloadedBytes: 1000,
          keptBytes: 10,
        }),
      ).resolves.toBe("last\n");
    },
  );

  it.each([1, 4, 100])(
    "leaves out the line the download stopped in, in chunks of %i bytes",
    async (size) => {
      await expect(
        endOfLog(chunksOf("first\ntoken=s3cret\nlast\n", size), {
          downloadedBytes: 15,
          keptBytes: 1000,
        }),
      ).resolves.toBe("first\n");
    },
  );

  it("is whole when it is exactly as long as the limits", async () => {
    const limits = { downloadedBytes: 7, keptBytes: 7 };

    await expect(endOfLog(chunksOf("one\ntwo", 7), limits)).resolves.toBe("one\ntwo");
  });

  it("is empty when no whole line is left", async () => {
    const text = "x".repeat(50);

    await expect(
      endOfLog(chunksOf(text, 8), { downloadedBytes: 1000, keptBytes: 10 }),
    ).resolves.toBe("");
    await expect(
      endOfLog(chunksOf(text, 8), { downloadedBytes: 20, keptBytes: 1000 }),
    ).resolves.toBe("");
  });

  it("stops asking for more once the download's limit is reached", async () => {
    let given = 0;
    function* endless(): Generator<Uint8Array> {
      for (;;) {
        given += 1;
        yield Buffer.from("line\n");
      }
    }

    await expect(endOfLog(endless(), { downloadedBytes: 12, keptBytes: 1000 })).resolves.toBe(
      "line\nline\n",
    );
    expect(given).toBe(3);
  });
});

describe("where a job's log is downloaded from", () => {
  const API = new URL("https://api.github.test/repos/office/tools/actions/jobs/1/logs");

  it("is GitHub's own answer when it holds the log", async () => {
    await expect(downloadedJobLog(new Response("one\n"), API, unheard)).resolves.toBe("one\n");
  });

  it.each([
    "http://logs.test/1?sig=signed",
    "file:///etc/passwd?sig=signed",
    "http://[?sig=signed",
  ])("is never %s, which the failure doesn't name", async (location) => {
    const failure = await downloadedJobLog(
      new Response(null, { status: 302, headers: { location } }),
      API,
      unheard,
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(GitHubApiFailure);
    expect(String(failure)).not.toContain("signed");
  });

  it("isn't named with the credentials or signature of a URL fetch won't take", async () => {
    const location = "https://user:pass@logs.test/1?sig=signed";
    const failure = await downloadedJobLog(
      new Response(null, { status: 302, headers: { location } }),
      API,
      unheard,
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(GitHubApiFailure);
    expect(String(failure)).not.toMatch(/signed|pass/);
  });
});
