import type { Initiative, RefList, TaskSummary } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { branchChoice, refOptionsOf } from "./ref-choices.ts";

const FIX_TASK = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";
const LOCAL_TASK = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const DONE_TASK = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const CHECKOUT = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const UNPUSHED = "8d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a";

const REFS: RefList = {
  branches: [
    "release/1.x",
    "main",
    `office/${FIX_TASK}`,
    `office/${DONE_TASK}`,
    "initiative/checkout",
  ],
  tags: ["v1.2.0"],
  baseBranch: "main",
  problem: null,
};

function anInitiative(id: string, name: string, branch: string): Initiative {
  return {
    id,
    name,
    state: "active",
    branches: [{ projectId: "website", branch, madeAt: "2026-11-01T00:00:00.000Z" }],
  } as unknown as Initiative;
}

function aTask(id: string, title: string, state: string): TaskSummary {
  return { id, title, state, projectId: "website" } as unknown as TaskSummary;
}

const INITIATIVES = [
  anInitiative(CHECKOUT, "Checkout", "initiative/checkout"),
  anInitiative(UNPUSHED, "Unpushed", "initiative/unpushed"),
];

const TASKS = [
  aTask(FIX_TASK, "Fix the login", "in-progress"),
  aTask(LOCAL_TASK, "Only here", "in-progress"),
  aTask(DONE_TASK, "Shipped", "done"),
];

describe("the Start a workflow window's branch or tag choices", () => {
  it("groups the code host's refs as the Branch picker does, then the tags", () => {
    const options = refOptionsOf({
      refs: REFS,
      initiatives: INITIATIVES,
      tasks: TASKS,
      projectId: "website",
      chosen: branchChoice("main"),
    });

    expect(options.map(({ group, label, ref }) => [group, label, ref])).toEqual([
      ["Initiatives", "Checkout", "initiative/checkout"],
      ["Tasks", "Fix the login", `office/${FIX_TASK}`],
      ["Branches", "main", "main"],
      ["Branches", "initiative/checkout", "initiative/checkout"],
      ["Branches", `office/${DONE_TASK}`, `office/${DONE_TASK}`],
      ["Branches", `office/${FIX_TASK}`, `office/${FIX_TASK}`],
      ["Branches", "release/1.x", "release/1.x"],
      ["Tags", "v1.2.0 (tag)", "v1.2.0"],
    ]);
    expect(options.find(({ label }) => label === "main")?.isBaseBranch).toBe(true);
    expect(options.find(({ label }) => label === "Checkout")?.branch).toBe("initiative/checkout");
    expect(options.find(({ label }) => label === `office/${DONE_TASK}`)?.taskTitle).toBe("Shipped");
  });

  it("keeps a chosen ref the list lacks, first among the branches", () => {
    const options = refOptionsOf({
      refs: undefined,
      initiatives: undefined,
      tasks: undefined,
      projectId: "website",
      chosen: { value: `task:${FIX_TASK}`, ref: `office/${FIX_TASK}` },
    });

    expect(options).toEqual([
      {
        value: `task:${FIX_TASK}`,
        ref: `office/${FIX_TASK}`,
        label: `office/${FIX_TASK}`,
        group: "Branches",
      },
    ]);
  });
});
