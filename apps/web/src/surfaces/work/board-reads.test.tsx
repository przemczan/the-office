import { taskSummarySchema, type TaskReadinessList, type TaskSummary } from "@the-office/contracts";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { closePage, heldAnswer, openPage, stubService, until } from "../../shell/page.fixtures.tsx";
import { Board } from "./board.tsx";
import { aTask } from "./initiative-tasks.fixtures.ts";
import { anInitiative } from "./roadmap.fixtures.ts";

afterEach(closePage);

/** Small enough blocks that none folds, so every card is shown before and after. */
const INITIATIVES = Array.from({ length: 15 }, (_, index) =>
  anInitiative(index + 1, { name: `Launch ${index}` }),
);

/** As the list answers them, without their long texts. */
const TASKS: TaskSummary[] = Array.from({ length: 30 }, (_, index) =>
  taskSummarySchema.parse(
    aTask(`7c9e6679-7425-40de-944b-e07fc1f9${String(index).padStart(4, "0")}`, {
      title: `Task ${index}`,
      state: index % 2 === 0 ? "backlog" : "planning",
      initiativeId: INITIATIVES[index >> 1]!.id,
    }),
  ),
);

const READINESS: TaskReadinessList = TASKS.map(({ id }) => ({
  taskId: id,
  lines: [{ part: "pipeline", label: "Pipeline chosen", met: true, problems: [] }],
}));

const ok = (body: unknown) => ({ status: 200, body });

/** The readiness reads sent so far, by path, each with whether it was cancelled. */
function readinessReads(): { readonly path: string; readonly cancelled: boolean }[] {
  return vi
    .mocked(fetch)
    .mock.calls.filter(([input]) => String(input).endsWith("/readiness"))
    .map(([input, init]) => ({
      path: String(input),
      cancelled: init?.signal?.aborted === true,
    }));
}

it("asks readiness once for every card, kept as the cards move into their Initiative's blocks", async () => {
  const initiatives = heldAnswer();
  const readiness = heldAnswer();
  stubService({
    "GET /api/tasks": () => ok(TASKS),
    "GET /api/tasks?archived=true": () => ok([]),
    "GET /api/tasks/readiness": () => readiness.promise,
    "GET /api/initiatives": () => initiatives.promise,
    "GET /api/projects": () => ok([]),
    "GET /api/roles": () => ok([]),
  });
  const { page } = await openPage("/work/", { "/work/": Board });
  await until(() => expect(page.querySelectorAll(".board-card")).toHaveLength(TASKS.length));
  expect(page.querySelector(".initiative-block")).toBeNull();

  await act(async () => initiatives.resolve(ok(INITIATIVES)));
  await until(() => expect(page.querySelector(".initiative-block")).not.toBeNull());

  expect(readinessReads()).toEqual([{ path: "/api/tasks/readiness", cancelled: false }]);

  await act(async () => readiness.resolve(ok(READINESS)));
  await until(() => expect(page.querySelectorAll(".board-card")).toHaveLength(TASKS.length));
  expect(readinessReads()).toHaveLength(1);
});
