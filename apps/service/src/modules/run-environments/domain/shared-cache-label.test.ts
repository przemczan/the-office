import { describe, expect, it } from "vitest";
import { readDefinition } from "./run-environment-definition.js";

const DEVCONTAINER = {
  composeFiles: ["a.yaml", "b.yaml"],
  service: "app",
  overrideCommand: true,
};

function sharedCacheVolumesOf(...volumes: readonly string[]): readonly string[] | undefined {
  const files = volumes.map((text, index) => ({
    path: DEVCONTAINER.composeFiles[index] ?? "",
    text: `services:\n  app:\n    image: node:22\nvolumes:\n${text}`,
  }));
  return readDefinition(DEVCONTAINER, files).value?.sharedCacheVolumes;
}

describe("the volumes a definition labels office.shared-cache", () => {
  it("are read from labels given as a mapping, quoted or not, or as a list", () => {
    expect(
      sharedCacheVolumesOf(`
  quoted: { labels: { office.shared-cache: "true" } }
  plain: { labels: { office.shared-cache: true } }
  listed: { labels: ["office.shared-cache=true"] }
`),
    ).toEqual(["quoted", "plain", "listed"]);
  });

  it("leave out a volume with no such label, or another value", () => {
    expect(
      sharedCacheVolumesOf(`
  none:
  other: { labels: { com.example: "true" } }
  off: { labels: { office.shared-cache: "false" } }
`),
    ).toEqual([]);
  });

  it("take a later compose file's label over an earlier one's", () => {
    expect(
      sharedCacheVolumesOf(
        `  cache: { labels: { office.shared-cache: "true" } }\n  kept: { labels: { office.shared-cache: "true" } }\n`,
        `  cache: { labels: { office.shared-cache: "false" } }\n  kept: {}\n`,
      ),
    ).toEqual(["kept"]);
  });
});
