import { describe, expect, test } from "vitest";
import {
  drawnBlocksOf,
  drawnPartsAsText,
  endsInsideDrawnBlock,
  readDrawnBlock,
} from "./drawn-parts.js";

const TASK_ID = "6fefe16f-6c15-4c95-9e34-d0a9f9194192";

const CHART = {
  part: "chart",
  kind: "bar",
  title: "Tasks this week",
  labels: ["Mon", "Tue"],
  series: [
    { name: "Done", values: [3, 5] },
    { name: "Sent back", values: [1, 0] },
  ],
};

const block = (part: unknown): string => `\`\`\`drawn\n${JSON.stringify(part)}\n\`\`\``;

describe("reading a drawn block", () => {
  test("a whole part is drawn, its words on one line", () => {
    const read = readDrawnBlock(JSON.stringify({ ...CHART, title: "Tasks\n  this week" }));
    expect(read).toEqual({ state: "drawn", part: CHART });
  });

  test.each([
    ["not JSON", '{"part":"chart"'],
    ["one value per label", JSON.stringify({ ...CHART, labels: ["Mon"] })],
    ["more than one series", JSON.stringify({ ...CHART, kind: "donut" })],
    [
      "below zero",
      JSON.stringify({ ...CHART, kind: "donut", series: [{ name: "Done", values: [1, -1] }] }),
    ],
    ["over 20000 characters", JSON.stringify({ ...CHART, more: "x".repeat(20_000) })],
    ["part", JSON.stringify({ part: "film" })],
  ])("a wrong one says why: %s", (why, code) => {
    const read = readDrawnBlock(code);
    expect(read.state === "wrong" && read.why).toContain(why);
  });
});

describe("a text's drawn parts as plain text", () => {
  test("a chart has a line per label, the words around it kept", () => {
    expect(drawnPartsAsText(`Busy.\n\n${block(CHART)}\nMore.`)).toBe(
      "Busy.\n\nTasks this week:\n\n- Mon: Done 3; Sent back 1\n- Tue: Done 5; Sent back 0\nMore.",
    );
  });

  test("stat cards, a comparison and a list of Tasks", () => {
    const cards = { part: "stat-cards", cards: [{ label: "Cost", value: "$4", note: "today" }] };
    const comparison = {
      part: "comparison",
      title: "Months",
      sides: ["May", "June"],
      rows: [{ label: "Done", values: ["4", "6"] }],
    };
    const tasks = {
      part: "task-list",
      title: "Waiting",
      tasks: [{ id: TASK_ID, title: "Fix [it]", state: "Waiting", note: "on you" }],
    };
    expect(drawnPartsAsText([cards, comparison, tasks].map(block).join("\n"))).toBe(
      [
        "- Cost: $4 (today)",
        "Months:\n\n- Done: May 4; June 6",
        `Waiting:\n\n- [Fix \\[it\\]](/tasks/${TASK_ID}): Waiting; on you`,
      ].join("\n"),
    );
  });

  test("a wrong part that is JSON reads as a list, and one that isn't stays as written", () => {
    const wrong = { title: "Week", labels: ["Mon"], series: [{ name: "Done", values: [1, 2] }] };
    expect(drawnPartsAsText(block(wrong))).toBe(
      "- title: Week\n- labels: Mon\n- series:\n  - name: Done; values: 1, 2",
    );
    const unfinished = 'Words.\n\n```drawn\n{"part":"chart","ti';
    expect(drawnPartsAsText(unfinished)).toBe(unfinished);
  });

  test("JSON nested past reading ends in an ellipsis", () => {
    const nested = `${'{"a":['.repeat(500)}1${"]}".repeat(500)}`;
    expect(drawnPartsAsText(`\`\`\`drawn\n${nested}\n\`\`\``)).toMatch(/- …$/);
    const lists = `${"[".repeat(9_900)}1${"]".repeat(9_900)}`;
    expect(readDrawnBlock(lists)).toMatchObject({ state: "wrong", text: "- …" });
  });

  test("a line break in a name stays out of its line", () => {
    expect(drawnPartsAsText(block({ "Tasks\n# done": 1 }))).toBe("- Tasks # done: 1");
  });

  test.each(["{}", "[]", '""', "[[]]"])("JSON that holds nothing stays as written: %s", (code) => {
    const empty = `\`\`\`drawn\n${code}\n\`\`\``;
    expect(drawnPartsAsText(empty)).toBe(empty);
  });

  test("a block in a quote or a list item stays in it", () => {
    const cards = JSON.stringify({ part: "stat-cards", cards: [{ label: "A", value: "1" }] });
    expect(drawnPartsAsText(`> \`\`\`drawn\n> ${cards}\n> \`\`\`\nAfter`)).toBe("> - A: 1\nAfter");
    expect(drawnPartsAsText(`1. ~~~drawn\n   ${cards}\n   ~~~`)).toBe("1. - A: 1");
  });

  test("a block shown as code inside a longer fence is left alone", () => {
    const shown = `\`\`\`\`md\n${block(CHART)}\n\`\`\`\``;
    expect(drawnPartsAsText(shown)).toBe(shown);
    expect(drawnBlocksOf(shown)).toEqual([]);
  });

  test("a quote that ends closes its block, and the text after it is read on", () => {
    const text = `> \`\`\`drawn\n> {"a"\n${block(CHART)}`;
    expect(drawnBlocksOf(text).map(({ state }) => state)).toEqual(["wrong", "drawn"]);
  });
});

test("a text ends inside a drawn block until its closing line has arrived", () => {
  const whole = `Words.\n${block(CHART)}`;
  expect(endsInsideDrawnBlock(whole.slice(0, -10))).toBe(true);
  expect(endsInsideDrawnBlock(whole)).toBe(false);
  expect(endsInsideDrawnBlock("```json\n{")).toBe(false);
});
