import type { RoadmapSummary } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
  type Sent,
} from "../../shell/page.fixtures.tsx";
import { RecordRoadmapChip, useRoadmapMenuItem, type RoadmapRecord } from "./roadmap-parts.tsx";
import { aRoadmap, aRoadmapSummary, rid } from "./roadmap.fixtures.ts";

const IDEA: RoadmapRecord = { id: rid(21), name: "Dark mode", kind: "idea" };
const INITIATIVE: RoadmapRecord = { id: rid(22), name: "Offline sync", kind: "initiative" };

const PLAN = aRoadmapSummary(1, { name: "NotHomeAlone v1" });
const SHELVED = aRoadmapSummary(2, {
  name: "Shelved",
  archivedAt: "2026-11-20T09:00:00.000Z",
});

/** The record's More menu item as a button, its window, and its Roadmap chip. */
function Harness({ record }: { readonly record: RoadmapRecord }): ReactNode {
  const { item, dialog } = useRoadmapMenuItem(record);
  return (
    <>
      <RecordRoadmapChip recordId={record.id} />
      <button type="button" disabled={item.disabled} onClick={item.onSelect}>
        {item.label}
      </button>
      {dialog}
    </>
  );
}

let sent: Sent[] = [];

function open(
  record: RoadmapRecord,
  roadmaps: readonly RoadmapSummary[],
  answers: Answers = {},
): Promise<{ readonly page: HTMLElement }> {
  sent = stubService({
    "GET /api/roadmaps": () => ({ status: 200, body: { roadmaps } }),
    ...answers,
  });
  return openPage("/", { "/": () => <Harness record={record} /> });
}

function chooseRoadmap(id: string): void {
  const select = document.body.querySelector("select");
  if (!select) throw new Error("No select");
  const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(select, id);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function press(name: string): Promise<void> {
  await act(async () => {
    buttonNamed(document.body, name)?.click();
    await new Promise((resolve) => setTimeout(resolve));
  });
}

afterEach(closePage);

describe("Add to a Roadmap… on an Idea or an Initiative", () => {
  it("offers the Roadmaps not archived, labelled Roadmap, and adds it with a toast", async () => {
    const { page } = await open(IDEA, [PLAN, SHELVED], {
      [`POST /api/roadmaps/${PLAN.id}/items`]: () => ({
        status: 201,
        body: aRoadmap(1, [], { name: "NotHomeAlone v1" }),
      }),
    });
    await until(() => expect(buttonNamed(page, "Add to a Roadmap…")).toBeDefined());
    expect(page.querySelector(".roadmap-chip")).toBeNull();

    await press("Add to a Roadmap…");
    expect(document.body.textContent).toContain("Add Dark mode to a Roadmap");
    const label = [...document.body.querySelectorAll("label")].find(
      (each) => each.textContent?.trim() === "Roadmap",
    );
    expect(label).toBeDefined();
    expect(
      [...document.body.querySelectorAll("option")].map(({ textContent }) => textContent),
    ).toEqual(["Choose a Roadmap", "NotHomeAlone v1"]);
    expect(buttonNamed(document.body, "Add")?.disabled).toBe(true);

    chooseRoadmap(PLAN.id);
    await press("Add");

    await until(() =>
      expect(document.body.textContent).toContain("Dark mode is in the Roadmap NotHomeAlone v1."),
    );
    expect(sent.find(({ request }) => request.startsWith("POST"))?.body).toEqual({
      itemId: IDEA.id,
    });
  });

  it("shows a refusal in the window: The Initiative can't be added", async () => {
    const { page } = await open(INITIATIVE, [PLAN], {
      [`POST /api/roadmaps/${PLAN.id}/items`]: () => ({
        status: 409,
        body: { message: "Offline sync is in the Roadmap Other: take it out there first." },
      }),
    });
    await until(() => expect(buttonNamed(page, "Add to a Roadmap…")).toBeDefined());
    await press("Add to a Roadmap…");
    chooseRoadmap(PLAN.id);
    await press("Add");

    await until(() => expect(document.body.textContent).toContain("The Initiative can't be added"));
    expect(document.body.textContent).toContain("take it out there first.");
  });
});

describe("Take out of the Roadmap on an Idea or an Initiative", () => {
  it("shows the Roadmap chip while it is in one, and takes it out with a toast", async () => {
    const holding = { ...PLAN, items: [{ kind: "idea" as const, id: IDEA.id }] };
    const { page } = await open(IDEA, [holding], {
      [`DELETE /api/roadmap-items/${IDEA.id}`]: () => ({
        status: 200,
        body: aRoadmap(1, [], { name: "NotHomeAlone v1" }),
      }),
    });
    await until(() => expect(buttonNamed(page, "Take out of the Roadmap")).toBeDefined());

    const chip = page.querySelector(".roadmap-chip");
    expect(chip?.textContent).toBe("NotHomeAlone v1");
    expect(chip?.getAttribute("href")).toBe(`/work/roadmaps/${PLAN.id}`);
    expect(buttonNamed(page, "Add to a Roadmap…")).toBeUndefined();

    await press("Take out of the Roadmap");

    await until(() =>
      expect(document.body.textContent).toContain(
        "Dark mode is no longer in the Roadmap NotHomeAlone v1.",
      ),
    );
  });
});
