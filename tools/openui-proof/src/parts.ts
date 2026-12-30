import { z } from "zod";

/** Limits on what a model may ask to be drawn, the same for both formats. */
const MOST_POINTS = 31;
const MOST_ITEMS = 20;

const words = z.string().min(1).max(200);

export const chartSchema = z
  .object({
    kind: z.enum(["bar", "stacked-bar", "line", "donut"]),
    title: words,
    labels: z.array(words).min(1).max(MOST_POINTS),
    series: z
      .array(z.object({ name: words, values: z.array(z.number()).min(1).max(MOST_POINTS) }))
      .min(1)
      .max(6),
  })
  .refine(({ labels, series }) => series.every(({ values }) => values.length === labels.length), {
    message: "a series doesn't have one value per label",
  })
  .refine(({ kind, series }) => kind !== "donut" || series.length === 1, {
    message: "a donut has more than one series",
  });

export const statCardsSchema = z.object({
  cards: z
    .array(z.object({ label: words, value: words, note: words.optional() }))
    .min(1)
    .max(6),
});

export const comparisonSchema = z
  .object({
    title: words,
    sides: z.array(words).min(2).max(4),
    rows: z
      .array(z.object({ label: words, values: z.array(words) }))
      .min(1)
      .max(MOST_ITEMS),
  })
  .refine(({ sides, rows }) => rows.every(({ values }) => values.length === sides.length), {
    message: "a row doesn't have one value per side",
  });

export const taskListSchema = z.object({
  title: words,
  tasks: z
    .array(z.object({ id: z.uuid(), title: words, state: words, note: words.optional() }))
    .min(1)
    .max(MOST_ITEMS),
});

/** What an answer can hold drawn, whichever format it was written in. */
export const partSchema = z.discriminatedUnion("part", [
  chartSchema.safeExtend({ part: z.literal("chart") }),
  statCardsSchema.extend({ part: z.literal("stat-cards") }),
  comparisonSchema.safeExtend({ part: z.literal("comparison") }),
  taskListSchema.extend({ part: z.literal("task-list") }),
]);

export type Chart = z.infer<typeof chartSchema>;
export type StatCards = z.infer<typeof statCardsSchema>;
export type Comparison = z.infer<typeof comparisonSchema>;
export type TaskList = z.infer<typeof taskListSchema>;
export type Part = z.infer<typeof partSchema>;
export type PartKind = Part["part"];
