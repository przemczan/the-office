import { afterEach, expect, it } from "vitest";
import { aRoutine } from "./routines.fixtures.ts";
import {
  closePage,
  openPage,
  shownText,
  stubService,
  until,
} from "../../../shell/page.fixtures.tsx";
import { SubjectLink } from "../../../shell/conversation/office-action-proposal.tsx";

const ROUTINE = aRoutine();

function subject() {
  return <SubjectLink subject={{ kind: "routine", id: ROUTINE.id, title: ROUTINE.title }} />;
}

afterEach(closePage);

it("links a Routine to its page under its Project", async () => {
  stubService({ [`GET /api/routines/${ROUTINE.id}`]: () => ({ status: 200, body: ROUTINE }) });
  const { page } = await openPage("/", { "/": subject });

  await until(() =>
    expect(page.querySelector("a")?.getAttribute("href")).toBe(
      `/projects/${ROUTINE.projectId}/routines/${ROUTINE.id}`,
    ),
  );
});

it("names a Routine removed since without a link", async () => {
  const sent = stubService({});
  const { page } = await openPage("/", { "/": subject });

  await until(() => expect(sent).toHaveLength(1));
  expect(shownText(page)).toContain(ROUTINE.title);
  expect(page.querySelector("a")).toBeNull();
});
