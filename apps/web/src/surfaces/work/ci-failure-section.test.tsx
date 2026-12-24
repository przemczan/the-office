import type { TaskCiFailure } from "@the-office/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { closePage, openPage, stubService, until } from "../../shell/page.fixtures.tsx";
import { CiFailureSection } from "./ci-failure-section.tsx";

const TASK_ID = "6f1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c";
const RUNS_URL = "https://github.com/ada/admin-panel/actions/runs";

const FAILURE: TaskCiFailure = {
  projectId: "admin-panel",
  workflow: "Verify <b>all</b>",
  runs: [
    {
      runId: 9001,
      number: 18,
      attempt: 1,
      branch: "main",
      commit: "abcdef1234567890",
      url: `${RUNS_URL}/9001`,
      jobs: [
        { name: "test", failedSteps: ["Run tests", "Upload"] },
        { name: "lint", failedSteps: [] },
      ],
      recordedAt: "2026-11-19T14:00:00.000Z",
    },
    {
      runId: 9002,
      number: 19,
      attempt: 2,
      branch: "main",
      commit: "1234567fedcba",
      url: `${RUNS_URL}/9002`,
      jobs: null,
      recordedAt: "2026-11-19T15:00:00.000Z",
    },
  ],
  passedSince: null,
  notTheCodes: null,
};

afterEach(closePage);

async function openSection(failure: TaskCiFailure | null): Promise<HTMLElement> {
  const sent = stubService({
    [`GET /api/ci-failures?taskId=${TASK_ID}`]: () => ({ status: 200, body: { failure } }),
  });
  const { page } = await openPage("/", { "/": () => <CiFailureSection taskId={TASK_ID} /> });
  await until(() => expect(sent).toHaveLength(1));
  return page;
}

describe("a Task's CI failure", () => {
  it("shows the run it was opened for and each that joined it, with their failed jobs", async () => {
    const page = await openSection(FAILURE);

    await until(() => expect(page.querySelectorAll(".ci-failure-runs > li")).toHaveLength(2));
    const [first, second] = [...page.querySelectorAll(".ci-failure-runs > li")];
    expect(page.textContent).toContain("Verify <b>all</b>");
    expect(first?.textContent).toMatch(/^Opened for#18mainabcdef1/);
    expect(first?.textContent).not.toContain("attempt");
    expect([...(first?.querySelectorAll("li") ?? [])].map((job) => job.textContent)).toEqual([
      "test: Run tests, Upload",
      "lint",
    ]);
    const link = first?.querySelector("a");
    expect(link?.getAttribute("href")).toBe(`${RUNS_URL}/9001`);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(second?.textContent).toMatch(/^Joined by#19attempt 2main1234567/);
    expect(second?.textContent).toContain("The code host didn't say which jobs failed.");
    expect(page.textContent).toContain("No run has passed since");
    expect(page.textContent).not.toContain("Not the code's");
  });

  it("says the failed jobs aren't known when the code host listed none", async () => {
    const [run] = FAILURE.runs;
    const page = await openSection({ ...FAILURE, runs: [{ ...run!, jobs: [] }] });

    await until(() =>
      expect(page.textContent).toContain("The code host didn't say which jobs failed."),
    );
  });

  it("says which run passed since, and why it isn't the code's", async () => {
    const page = await openSection({
      ...FAILURE,
      passedSince: { number: 21, at: "2026-11-19T16:00:00.000Z" },
      notTheCodes: { reason: "The deploy key expired.", toDo: "Renew the deploy key." },
    });

    await until(() => expect(page.textContent).toContain("Run #21 passed"));
    expect(page.textContent).toContain("Not the code's");
    expect(page.textContent).toContain("The deploy key expired.");
    expect(page.textContent).toContain("What to do: Renew the deploy key.");
  });

  it("shows nothing for a Task no failed CI run opened", async () => {
    const page = await openSection(null);

    expect(page.querySelector('section[aria-label="CI failure"]')).toBeNull();
  });
});
