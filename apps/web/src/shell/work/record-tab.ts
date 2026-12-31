/** A tab of a Task's record other than Overview, which the address leaves out. */
export type RecordTab = (typeof RECORD_TABS)[number];

const RECORD_TABS = ["changes", "attachments", "engine", "devices", "history"] as const;

/** The record's place on the Task's page, for a way to it from elsewhere on the page. */
export const RECORD_ELEMENT_ID = "task-record";

/** The tab an address or a click names; undefined for Overview and anything unknown. */
export function recordTabOf(value: unknown): RecordTab | undefined {
  return RECORD_TABS.find((tab) => tab === value);
}
