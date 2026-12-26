import { NEW_EXPERIMENT_SUBJECT_ID } from "@the-office/contracts";
import { afterEach, expect, it } from "vitest";
import { closePage, openPage, shownText } from "../page.fixtures.tsx";
import { SubjectLink } from "./office-action-proposal.tsx";

const ID = "7b2d3c4e-5f6a-4b7c-9d8e-0f1a2b3c4d01";

afterEach(closePage);

it("links an Experiment to its page", async () => {
  const { page } = await openPage("/", {
    "/": () => <SubjectLink subject={{ kind: "experiment", id: ID, title: "Faster quotes" }} />,
  });
  expect(page.querySelector("a")?.getAttribute("href")).toBe(`/work/experiments/${ID}`);
});

it("names an Experiment still to be set up without a link", async () => {
  const { page } = await openPage("/", {
    "/": () => (
      <SubjectLink
        subject={{ kind: "experiment", id: NEW_EXPERIMENT_SUBJECT_ID, title: "Faster quotes" }}
      />
    ),
  });
  expect(shownText(page)).toContain("Faster quotes");
  expect(page.querySelector("a")).toBeNull();
});
