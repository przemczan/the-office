/** The limits of a tool's requests (spec §2.19, "Internet limits"). */

/** A request's whole time: the name's lookup, its redirects and the answer's body. */
export const REQUEST_MS = 30_000;
/** What a request sends: its address, headers and body. */
export const SENT_BYTES = 5 * 1024 * 1024;
/** What a request receives, both as it arrives and decompressed. */
export const RECEIVED_BYTES = 10 * 1024 * 1024;
export const REDIRECTS = 5;
/** For one tool. */
export const REQUESTS_AT_ONCE = 10;
/** For one tool. */
export const REQUESTS_A_MINUTE = 300;
