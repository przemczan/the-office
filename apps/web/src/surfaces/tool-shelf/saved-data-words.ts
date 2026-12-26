import type { ShelfToolDataCopyBefore } from "@the-office/contracts";

/** What a copy was taken before, as worded after "Before" and "The copy from before". */
export function takenBeforeWords(before: ShelfToolDataCopyBefore): string {
  switch (before.kind) {
    case "version":
      return `version ${before.version}`;
    case "going-back":
      return `going back to version ${before.version}`;
    case "bring-back":
      return "a copy was brought back";
    case "clear":
      return "Clear";
  }
}

export function valuesWords(values: number): string {
  return values === 1 ? "1 value" : `${values.toLocaleString("en")} values`;
}
