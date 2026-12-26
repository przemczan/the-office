import type { ShelfTool, ShelfToolVersion } from "@the-office/contracts";

export const TOOL_ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";

export const TOOL: ShelfTool = {
  id: TOOL_ID,
  name: "Tip splitter",
  whatItDoes: "Splits a bill.",
  icon: "receipt",
  colour: "teal",
  state: "on",
  versionInUse: 1,
  waitingVersion: null,
  backgroundState: "off",
  background: null,
  projects: null,
  switchedOff: null,
  access: [],
  versions: [],
};

export function toolVersion(number: number, dataFormat = 1): ShelfToolVersion {
  return {
    number,
    changed: `Change ${number}`,
    filesChanged: 1,
    madeBy: "Ada",
    madeAt: "2026-12-20T10:00:00.000Z",
    madeFrom: number === 1 ? null : number - 1,
    thread: null,
    files: 3,
    bytes: 2048,
    dataFormat,
    asksFor: [],
    backgroundEvents: [],
    waitsFor: [],
  };
}
