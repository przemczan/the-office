import type { ConnectedDeviceState } from "@the-office/contracts";
import type { BadgeProps } from "@the-office/ui";

/** Each state's name (spec 2.13, "States"). */
export const DEVICE_STATE_WORDS: Readonly<Record<ConnectedDeviceState, string>> = {
  "waiting-for-turn": "Waiting for a turn",
  starting: "Starting",
  connecting: "Connecting",
  connected: "Connected",
  "waiting-for-run-environment": "Waiting for the run environment",
  disconnected: "Disconnected",
};

export const DEVICE_STATE_TONES: Readonly<
  Record<ConnectedDeviceState, NonNullable<BadgeProps["tone"]>>
> = {
  "waiting-for-turn": "warning",
  starting: "info",
  connecting: "info",
  connected: "success",
  "waiting-for-run-environment": "warning",
  disconnected: "neutral",
};

const ORDINAL = new Intl.PluralRules("en", { type: "ordinal" });
const ORDINAL_ENDINGS: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = {
  one: "st",
  two: "nd",
  few: "rd",
};

/** An Android emulator's place while it is Waiting for a turn: "2nd in line". */
export function placeInLineWords(place: number): string {
  return `${place}${ORDINAL_ENDINGS[ORDINAL.select(place)] ?? "th"} in line`;
}
