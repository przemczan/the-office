import { z } from "zod";
import { shelfToolCreateContentSchema } from "./shelf-tool-creates.js";
import { shelfToolQuestionContentSchema } from "./shelf-tool-questions.js";
import { shelfToolWorkChangeContentSchema } from "./shelf-tool-work-changes.js";

// What a Shelf tool may do only once the user answered, its access being Asked first (spec 2.19,
// "The access list"): an Idea or a Task it creates, changes, drops or starts, and a question it puts
// to a person.

/** What the tool asks for, whole, by the `record` it is about. */
export const shelfToolRequestContentSchema = z.discriminatedUnion("record", [
  ...shelfToolCreateContentSchema.options,
  shelfToolQuestionContentSchema,
  ...shelfToolWorkChangeContentSchema.options,
]);
export type ShelfToolRequestContent = z.infer<typeof shelfToolRequestContentSchema>;

/**
 * A request the user answers first, which The Office's page shows over the tool, never the tool
 * itself. A create, a question and a change of work are each answered at a route of their own.
 */
export const shelfToolRequestSchema = z.object({
  id: z.uuid(),
  content: shelfToolRequestContentSchema,
});
export type ShelfToolRequest = z.infer<typeof shelfToolRequestSchema>;

/** GET /shelf-tools/:id/requests: those asked first in the background that still wait for a user. */
export const shelfToolRequestListSchema = z.object({
  requests: z.array(
    shelfToolRequestSchema.extend({
      askedAt: z.iso.datetime(),
      /** Past it, it can't be answered any more. */
      answerableUntil: z.iso.datetime(),
    }),
  ),
});
export type ShelfToolRequestList = z.infer<typeof shelfToolRequestListSchema>;
