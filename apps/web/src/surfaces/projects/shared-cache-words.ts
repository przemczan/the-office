import type { SharedCacheContents, SharedCacheFill } from "@the-office/contracts";
import { sizeWords } from "../../shell/files-spaces/files-space-words.ts";
import { momentWords } from "../../shell/time.ts";
import { shortCommit } from "./git-operation-words.ts";

/** What marks a volume of the Project's compose file as one the Shared cache holds. */
export const SHARED_CACHE_LABEL = 'office.shared-cache: "true"';

export const NO_FILL_COMMAND = "None: it is never filled";

/** What the Shared cache holds, or what new Tasks start with while it holds nothing. */
export function contentsWords(contents: SharedCacheContents | null): string {
  if (contents === null) return "Empty: new Tasks start with empty caches until a fill passes.";
  const filled = `filled ${momentWords(contents.filledAt)} from ${shortCommit(contents.commit)}`;
  if (contents.volumes.length === 0) {
    return `Holds nothing, ${filled}: no service uses a volume labelled ${SHARED_CACHE_LABEL}.`;
  }
  return `${sizeWords(contents.sizeBytes)} (${contents.volumes.join(", ")}), ${filled}.`;
}

/** Where the fill is; undefined while there is none. */
export function fillWords(fill: SharedCacheFill): string | undefined {
  switch (fill.state) {
    case "none":
      return undefined;
    case "waiting":
      return "Waiting: starts once no Stage needs the run environment and no other fill runs.";
    case "running":
      return `Filling since ${momentWords(fill.startedAt)}.`;
  }
}

/** The files the user typed, one per line. */
export function filesFrom(text: string): string[] {
  return text
    .split("\n")
    .map((file) => file.trim())
    .filter((file) => file !== "");
}
