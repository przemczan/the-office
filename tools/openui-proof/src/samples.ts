import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { QUESTIONS } from "./questions.ts";

export const SAMPLES_FOLDER = path.join(import.meta.dirname, "samples");

const answerSchema = z.object({
  question: z.string(),
  /** The model that answered, as the engine named it: Auto may pick another for each question. */
  model: z.string(),
  text: z.string(),
  /** How it streamed: "<ms since the question>:<characters>" for each piece, a space between. */
  pieces: z.string().regex(/^(\d+:\d+( |$))*$/),
  /** Everything the model read, cached or not, and everything it wrote, as the engine counted it. */
  inputTokens: z.number(),
  outputTokens: z.number(),
  /** Of the tokens it wrote, those that were thinking, when the engine counts them. */
  thinkingTokens: z.number().optional(),
});

const samplesSchema = z.object({
  engine: z.enum(["claude-code", "copilot-cli"]),
  /** The model asked for, or "auto" when the engine chose. */
  model: z.string(),
  format: z.enum(["own", "openui", "none"]),
  /** The day its newest answer was recorded. */
  recordedOn: z.string(),
  answers: z.array(answerSchema),
});

export type Answer = z.infer<typeof answerSchema>;
export type Samples = z.infer<typeof samplesSchema>;

export function piecesOf({ pieces }: Answer): { readonly ms: number; readonly length: number }[] {
  return pieces
    .split(" ")
    .filter((piece) => piece !== "")
    .map((piece) => {
      const [ms = 0, length = 0] = piece.split(":").map(Number);
      return { ms, length };
    });
}

/** The answers already recorded with the new ones in place of theirs, in the questions' order. */
export function mergeAnswers(recorded: readonly Answer[], fresh: readonly Answer[]): Answer[] {
  const answers = new Map([...recorded, ...fresh].map((answer) => [answer.question, answer]));
  return QUESTIONS.flatMap(({ id }) => answers.get(id) ?? []);
}

/** Records a run's answers, keeping those its file has for the questions this run didn't ask. */
export async function recordSamples(samples: Samples): Promise<string> {
  const { engine, model, format } = samples;
  const file = path.join(SAMPLES_FOLDER, `${engine}.${model}.${format}.json`);
  const recorded = (await readAllSamples()).find(
    (one) => one.engine === engine && one.model === model && one.format === format,
  );
  const answers = mergeAnswers(recorded?.answers ?? [], samples.answers);
  await writeFile(file, `${JSON.stringify({ ...samples, answers }, null, 2)}\n`);
  return file;
}

export async function readAllSamples(): Promise<Samples[]> {
  const files = (await readdir(SAMPLES_FOLDER)).filter((name) => name.endsWith(".json")).toSorted();
  return Promise.all(
    files.map(async (name) =>
      samplesSchema.parse(JSON.parse(await readFile(path.join(SAMPLES_FOLDER, name), "utf8"))),
    ),
  );
}
