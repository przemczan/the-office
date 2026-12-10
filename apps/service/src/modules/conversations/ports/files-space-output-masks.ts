import type { TextMask } from "./project-output-masks.js";

/**
 * Every Files space's storage credentials, hidden in what any session writes into its Thread, a
 * chat's included (spec §2.17, "Storage credentials"), which Files keeps and fills through the
 * composition root: Files reads Threads' sessions through Conversations, so Conversations can't ask
 * it directly.
 */
export type FilesSpaceOutputMasks = TextMask;
