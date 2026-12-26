const KB = 1024;
const MB = KB * KB;

// Spec §2.19, "Background limits" and "Limits".
export const RUN_MS = 60_000;
export const RUN_MEMORY_MEGABYTES = 256;
export const RUN_PROCESSORS = 1;
export const RUN_PROCESSES = 64;
export const RUN_FILES_MEGABYTES = 16;
export const LOG_LINES = 1_000;
export const LOG_LINE_LENGTH = 2_000;

/** The most one message of a run holds: a conversion of all the data a tool may save, and its frame. */
export const MESSAGE_BYTES = 32 * MB;
/** All a run may send The Office, so one that floods it ends. */
export const RUN_OUTPUT_BYTES = 256 * MB;
/** And in how many lines, as each costs The Office time however short it is. */
export const RUN_OUTPUT_LINES = 200_000;

/** A tool has one run at a time, and the next starts this long after the last began at the soonest. */
export const BETWEEN_STARTS_MS = 30_000;
export const RUNS_AT_ONCE = 3;
export const WAITING_EVENTS = 1_000;
/** How many runs an event is given, when the first failed or was cut. */
export const EVENT_TRIES = 2;
export const RUNS_KEPT_DAYS = 90;

// Spec §2.19, "When it is stopped".
export const FAILED_RUNS_IN_A_ROW = 5;
export const RUNS_AN_HOUR = 100;
