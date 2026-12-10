import { describe, expect, it } from "vitest";
import { combinedMask, NO_MASK } from "../ports/project-output-masks.js";
import { FilesSpaceOutputMaskRegistry } from "./files-space-output-mask-registry.js";

const hiding = (secret: string, as: string) => ({
  mask: (text: string) => text.replaceAll(secret, as),
});

describe("FilesSpaceOutputMaskRegistry", () => {
  it("hides nothing until Files registers its credentials", () => {
    expect(new FilesSpaceOutputMaskRegistry().mask("key s3_k3y")).toBe("key s3_k3y");
  });

  it("hides what the registered masks hide", () => {
    const registry = new FilesSpaceOutputMaskRegistry();
    registry.register(hiding("s3_k3y", "[secret Archive secret access key]"));

    expect(registry.mask("key s3_k3y")).toBe("key [secret Archive secret access key]");
  });
});

describe("combinedMask", () => {
  it("hides what each mask hides, in their order", () => {
    const mask = combinedMask(
      hiding("npm_s3cret", "[secret NPM_TOKEN]"),
      hiding("s3_k3y", "[secret Archive secret access key]"),
      hiding("[secret NPM_TOKEN]", "[hidden]"),
    );

    expect(mask.mask("npm_s3cret and s3_k3y")).toBe(
      "[hidden] and [secret Archive secret access key]",
    );
  });

  it("shows the text as it is with no masks, or only NO_MASK", () => {
    expect(combinedMask().mask("plain")).toBe("plain");
    expect(combinedMask(NO_MASK, NO_MASK).mask("plain")).toBe("plain");
  });
});
