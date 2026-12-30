import { fencesOf } from "../../src/fences.ts";
import { OWN_BLOCK, readOwnBlock } from "../../src/own-block.ts";
import { partSchema, type Part } from "../../src/parts.ts";
import { QUESTIONS, type Question } from "../../src/questions.ts";
import { piecesOf, type Answer, type Samples } from "../../src/samples.ts";
import { OPENUI_FENCE, parseOpenUi } from "./openui-fence.ts";
import { kindOf, readOpenUi, streamingPart } from "./openui-part.ts";

export interface Score {
  readonly question: string;
  readonly model: string;
  readonly parts: readonly Part[];
  readonly wrong: readonly string[];
  /** Whether it drew what the question calls for, or drew nothing where words are enough. */
  readonly fitting: boolean;
  /** Numbers drawn that the records don't hold, for a person to check: worked out, or made up. */
  readonly notInRecords: readonly string[];
  /** Characters inside the fences, and of the same parts written in our own format. */
  readonly drawnCharacters: number;
  readonly sameInOwnBlock: number;
  /** While its first fence streams: how long that takes, and how long nothing of it is drawn, in ms. */
  readonly fenceMs: number;
  readonly emptyMs: number;
  readonly answerTokens: number;
}

export function score(answer: Answer): Score {
  const question = QUESTIONS.find(({ id }) => id === answer.question);
  if (question === undefined) throw new Error(`No question ${answer.question}`);
  const fences = fencesOf(answer.text).filter(
    ({ language }) => language === OWN_BLOCK || language === OPENUI_FENCE,
  );
  const parts: Part[] = [];
  const wrong: string[] = [];
  for (const { language, code } of fences) {
    if (language === OPENUI_FENCE) {
      const block = readOpenUi(parseOpenUi(code));
      if (block.state === "drawn") parts.push(...block.parts);
      else wrong.push(block.why);
    } else {
      const block = readOwnBlock(code);
      if (block.state === "drawn") parts.push(block.part);
      else if (block.state === "wrong") wrong.push(block.why);
    }
  }
  return {
    question: question.id,
    model: answer.model,
    parts,
    wrong,
    fitting: isFitting(question, parts),
    notInRecords: numbersNotIn(question.records, parts),
    drawnCharacters: fences.reduce((sum, { code }) => sum + code.length, 0),
    sameInOwnBlock: parts.reduce((sum, part) => sum + JSON.stringify(part).length, 0),
    ...streamingOf(answer),
    answerTokens: answer.outputTokens - (answer.thinkingTokens ?? 0),
  };
}

function isFitting({ fitting }: Question, parts: readonly Part[]): boolean {
  if (fitting.length === 0) return parts.length === 0;
  return parts.some(({ part }) => fitting.includes(part));
}

const NUMBER = /\d+(?:\.\d+)?/g;

function numbersNotIn(records: string, parts: readonly Part[]): string[] {
  const known = new Set((records.match(NUMBER) ?? []).map(Number));
  const drawn = JSON.stringify(parts).match(NUMBER) ?? [];
  return [...new Set(drawn.filter((number) => !known.has(Number(number))))];
}

function streamingOf(answer: Answer): Pick<Score, "fenceMs" | "emptyMs"> {
  let length = 0;
  let opened: number | undefined;
  let firstDrawn: number | undefined;
  for (const piece of piecesOf(answer)) {
    length += piece.length;
    const [fence] = fencesOf(answer.text.slice(0, length)).filter(
      ({ language }) => language === OWN_BLOCK || language === OPENUI_FENCE,
    );
    if (fence === undefined) continue;
    opened ??= piece.ms;
    if (fence.closed || (fence.language === OPENUI_FENCE && drawsSomething(fence.code))) {
      firstDrawn ??= piece.ms;
    }
    if (fence.closed) {
      return { fenceMs: piece.ms - opened, emptyMs: (firstDrawn ?? piece.ms) - opened };
    }
  }
  return { fenceMs: 0, emptyMs: 0 };
}

function drawsSomething(code: string): boolean {
  const elements = parseOpenUi(code).root?.props["parts"];
  return (
    Array.isArray(elements) &&
    elements.some((element) => {
      const kind = kindOf(element);
      return kind !== undefined && partSchema.safeParse(streamingPart(kind, element.props)).success;
    })
  );
}

const mean = (all: readonly number[]): number =>
  all.length === 0 ? 0 : all.reduce((sum, one) => sum + one, 0) / all.length;

/** The scores as Markdown, for the document: one table of every run and one of every answer. */
export function report(samples: readonly Samples[]): string {
  const runs = samples
    .filter(({ format }) => format !== "none")
    .map((sample) => ({ ...sample, scores: sample.answers.map(score) }));
  const baseline = new Map(
    samples
      .filter(({ format }) => format === "none")
      .map(({ engine, model, answers }) => [`${engine}, ${model}`, answers[0]?.inputTokens]),
  );
  const lines = [
    "| Engine and model | Format | Answers | With a drawn part | Broken | Fitting | Answer tokens, mean | Thinking tokens, mean | Instructions, tokens | Fence characters | The same parts as our block | Fence streams, mean s | Nothing drawn meanwhile, mean s |",
    "| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |",
  ];
  for (const { engine, model, format, answers, scores } of runs) {
    const drew = scores.filter(({ drawnCharacters }) => drawnCharacters > 0);
    const week = answers.find(({ question }) => question === "week")?.inputTokens ?? 0;
    const cells = [
      `${engine}, ${model}`,
      format,
      scores.length,
      drew.length,
      scores.filter(({ wrong }) => wrong.length > 0).length,
      scores.filter(({ fitting }) => fitting).length,
      Math.round(mean(scores.map(({ answerTokens }) => answerTokens))),
      Math.round(mean(answers.map(({ thinkingTokens }) => thinkingTokens ?? 0))),
      week - (baseline.get(`${engine}, ${model}`) ?? 0),
      drew.reduce((sum, { drawnCharacters }) => sum + drawnCharacters, 0),
      drew.reduce((sum, { sameInOwnBlock }) => sum + sameInOwnBlock, 0),
      (mean(drew.map(({ fenceMs }) => fenceMs)) / 1000).toFixed(2),
      (mean(drew.map(({ emptyMs }) => emptyMs)) / 1000).toFixed(2),
    ];
    lines.push(`| ${cells.join(" | ")} |`);
  }
  lines.push(
    "",
    "| Engine and model | Format | Question | Drawn | Fitting | Broken | Numbers not in the records |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const { engine, format, scores } of runs) {
    for (const { question, model, parts, wrong, fitting, notInRecords } of scores) {
      const drawn = parts.map(({ part }) => part).join(", ") || "words";
      const cells = [
        `${engine}, ${model}`,
        format,
        question,
        drawn,
        fitting ? "yes" : "no",
        wrong.join("; "),
        notInRecords.join(", "),
      ];
      lines.push(`| ${cells.join(" | ")} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}
