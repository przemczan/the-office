import type { FilesSpace } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../../api/api-client.ts";
import {
  asksWhatHappensToTheFiles,
  refusalTitleOf,
  savedSteps,
  saveStepsOf,
  type FilesSpaceSaveStep,
} from "./files-space-save.ts";
import { draftOf } from "./files-space-storage-draft.ts";
import { S3_FILES_SPACE, SMB_FILES_SPACE } from "./files-spaces-settings.fixtures.ts";

describe("a Save of an open Files space", () => {
  it("renames alone when only the name changed", () => {
    const draft = { ...draftOf(SMB_FILES_SPACE), name: "Team share" };

    expect(saveStepsOf(draft, SMB_FILES_SPACE)).toEqual([{ kind: "rename", name: "Team share" }]);
    expect(asksWhatHappensToTheFiles(draft, SMB_FILES_SPACE)).toBe(false);
  });

  it("changes the credential alone, with no files asked, the empty one kept", () => {
    const draft = { ...draftOf(SMB_FILES_SPACE), password: "new" };

    expect(saveStepsOf(draft, SMB_FILES_SPACE)).toEqual([
      { kind: "storage", change: { storage: { ...SMB_FILES_SPACE.storage, password: "new" } } },
    ]);
    expect(saveStepsOf(draftOf(SMB_FILES_SPACE), SMB_FILES_SPACE)).toEqual([]);
  });

  it("asks what happens to the files first when the root folder changes, then sends it", () => {
    const draft = { ...draftOf(S3_FILES_SPACE), name: "Media", rootFolder: "media/" };

    expect(asksWhatHappensToTheFiles(draft, S3_FILES_SPACE)).toBe(true);
    expect(saveStepsOf(draft, S3_FILES_SPACE)).toBeUndefined();
    expect(saveStepsOf(draft, S3_FILES_SPACE, "copy")).toEqual([
      { kind: "rename", name: "Media" },
      {
        kind: "storage",
        change: { storage: { ...S3_FILES_SPACE.storage, rootFolder: "media/" }, files: "copy" },
      },
    ]);
  });

  it("stops at a refused step and names it, keeping what was sent before", async () => {
    const renamed: FilesSpace = { ...S3_FILES_SPACE, name: "Media" };
    const steps: FilesSpaceSaveStep[] = [
      { kind: "rename", name: "Media" },
      { kind: "storage", change: { storage: S3_FILES_SPACE.storage, files: "copy" } },
    ];
    const refusal = new ApiError(422, "Access Denied.");

    const outcome = await savedSteps(steps, async (step) => {
      if (step.kind === "storage") throw refusal;
      return renamed;
    });

    expect(outcome).toEqual({ saved: renamed, refused: { step: "storage", error: refusal } });
    expect(refusalTitleOf("storage")).toBe("The storage didn't pass the check");
  });
});
