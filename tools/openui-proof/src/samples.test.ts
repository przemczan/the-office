import assert from "node:assert/strict";
import { test } from "node:test";
import { drawnBlocksOf } from "@the-office/contracts";
import { mergeAnswers, piecesOf, readAllSamples, type Answer } from "./samples.ts";

const samples = await readAllSamples();

const answerTo = (question: string, text: string): Answer => ({
  question,
  model: "a-model",
  text,
  pieces: "",
  inputTokens: 0,
  outputTokens: 0,
});

test("every recorded answer streamed as its whole text", () => {
  assert.notEqual(samples.length, 0);
  for (const { engine, format, answers } of samples) {
    for (const answer of answers) {
      const streamed = piecesOf(answer).reduce((sum, { length }) => sum + length, 0);
      assert.equal(streamed, answer.text.length, `${engine}, ${format}, ${answer.question}`);
    }
  }
});

test("every recorded block of our own draws", () => {
  const blocks = samples
    .filter(({ format }) => format === "own")
    .flatMap(({ engine, model, answers }) =>
      answers.flatMap(({ question, text }) =>
        drawnBlocksOf(text).map((block) => ({ answer: `${engine}, ${model}, ${question}`, block })),
      ),
    );
  assert.notEqual(blocks.length, 0);
  assert.deepEqual(
    blocks.filter(({ block }) => block.state !== "drawn"),
    [],
  );
});

test("asking one question again keeps the other answers", () => {
  const recorded = [answerTo("week", "old"), answerTo("waiting", "kept")];
  assert.deepEqual(
    mergeAnswers(recorded, [answerTo("engines", "new"), answerTo("week", "new")]).map(
      ({ question, text }) => [question, text],
    ),
    [
      ["week", "new"],
      ["engines", "new"],
      ["waiting", "kept"],
    ],
  );
});
