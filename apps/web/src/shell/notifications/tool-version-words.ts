import type { NeedsYouItem, ShelfToolWaitReason } from "@the-office/contracts";
import { shelfToolAccessLabel, shelfToolLackWords } from "../shelf-tool-words.ts";

type ToolVersionItem = Extract<NeedsYouItem, { kind: "tool-version" }>;

const inOneSentence = new Intl.ListFormat("en", { type: "conjunction" });

/** "Version 8 of the tool Release radar waits for you". */
export function toolVersionWaitsWords({
  tool,
  version,
}: Pick<ToolVersionItem, "tool" | "version">): string {
  return `Version ${version} of the tool ${tool.name} waits for you`;
}

/** What the version asks for beyond what is allowed, or for one that asks for nothing why else it waits. */
export function whyToolVersionWaits({
  asksFor,
  waitsFor,
}: Pick<ToolVersionItem, "asksFor" | "waitsFor">): string {
  return asksFor.length > 0
    ? `It asks for ${inOneSentence.format(asksFor.map(shelfToolAccessLabel))}.`
    : waitsFor.map(reasonWords).join(" ");
}

function reasonWords(reason: ShelfToolWaitReason): string {
  switch (reason.kind) {
    case "maker-lacks":
      return `The tool could ${inOneSentence.format(reason.lacks.map(shelfToolLackWords))}, which its maker may not do themselves.`;
    case "older-data":
      return "It reads an older shape of the saved data, so you choose which data it starts with.";
    case "made-from-waiting":
      return `It was made from version ${reason.version}, which waited for you too.`;
  }
}
