import type { TextMask } from "./project-output-masks.js";

/**
 * Hides, in what `query_database` answers, what an excluded table holds and a readable one repeats:
 * a Decision or a Proposal on an Installed app keeps its commands whole for the user's card (spec 6
 * › Reading the database). Read for each query, as the apps change.
 */
export type DatabaseAnswerMask = () => Promise<TextMask>;
