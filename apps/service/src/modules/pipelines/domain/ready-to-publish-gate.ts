import type { Stage } from "./stage.js";

/** The key of the Gate The Office puts before a Publish Stage; its prefix is one no editor gives. */
export const READY_TO_PUBLISH_KEY = "office:ready-to-publish";
export const READY_TO_PUBLISH_NAME = "Ready to publish";

/** Whether the Stage is a Gate The Office put before a Publish Stage (spec §2.20). */
export function isReadyToPublishGate({ key }: Pick<Stage, "key">): boolean {
  return key.startsWith(READY_TO_PUBLISH_KEY);
}
