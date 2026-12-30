import assert from "node:assert/strict";
import { test } from "node:test";
import { OWN_BLOCK_INSTRUCTIONS, ownBlocksOf } from "./own-block.ts";

const chart = (values: string): string =>
  `Words.\n\n\`\`\`drawn\n{"part":"chart","kind":"bar","title":"Done","labels":["Mon","Tue"],"series":[{"name":"Done","values":${values}}]}\n\`\`\`\nMore words.`;

test("the instructions' own example draws", () => {
  assert.deepEqual(
    ownBlocksOf(OWN_BLOCK_INSTRUCTIONS).map(({ state }) => state),
    ["drawn"],
  );
});

test("a block still streaming is told from a wrong one", () => {
  const answer = chart("[2,5]");
  assert.equal(ownBlocksOf(answer.slice(0, answer.indexOf("Tue")))[0]?.state, "streaming");
  assert.equal(ownBlocksOf(chart("[2,5"))[0]?.state, "wrong");
});

test("a series without one value per label is wrong", () => {
  const [block] = ownBlocksOf(chart("[2]"));
  assert.ok(block?.state === "wrong");
  assert.match(block.why, /one value per label/);
});

test("a fence in another language is left to Markdown", () => {
  assert.deepEqual(ownBlocksOf('```json\n{"part":"chart"}\n```'), []);
});
