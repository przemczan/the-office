import { describe, expect, it } from "vitest";
import {
  FilesSpaceBeingCopied,
  FilesSpaceChangedSinceRead,
  FilesSpaceFileInTheWay,
  FilesSpaceFileTooLarge,
  FilesSpaceFull,
  FilesSpaceNameTaken,
  FilesSpaceNotFound,
  FilesSpaceRefused,
  FilesSpaceStorageFailure,
  KeptFolderGone,
  KeptPathRefused,
  KeptReadTooLong,
} from "../../../files/index.js";
import { forTool, forUser } from "./files-refusals.js";

const WHOLE_PATH = "tools/Radar/reports/today.md";
const PATHS = { path: "reports/today.md", toPath: "old/today.md" };

function storageFailing(kind: "unreachable" | "full" | "not-allowed"): FilesSpaceStorageFailure {
  const message = `EIO: ${WHOLE_PATH}`;
  return new FilesSpaceStorageFailure("nas", "NAS", {
    kind,
    storageMessage: message,
    credentialsRefused: false,
    marksUnreachable: kind === "unreachable",
    name: "StorageFailure",
    message,
  });
}

function throwing(error: Error): () => Promise<never> {
  return async () => {
    throw error;
  };
}

describe("what the Files spaces refuse a tool", () => {
  it.each([
    [new KeptFolderGone("id"), "files-gone", "This tool's folder is gone."],
    [storageFailing("unreachable"), "files-unreachable", "NAS can't be reached."],
    [storageFailing("full"), "files-full", "NAS is full."],
    [storageFailing("not-allowed"), "no-answer", "NAS's storage refused it."],
    [new FilesSpaceFull("NAS", WHOLE_PATH), "files-full", "NAS is full."],
    [new FilesSpaceBeingCopied("NAS", 1, 2), "files-read-only", "NAS is being copied"],
    [
      new FilesSpaceNameTaken("NAS", WHOLE_PATH),
      "changed-since",
      "Something is already at old/today.md.",
    ],
    [
      new FilesSpaceChangedSinceRead("NAS", WHOLE_PATH, null),
      "changed-since",
      "reports/today.md changed since it was read.",
    ],
    [new FilesSpaceNotFound(WHOLE_PATH), "changed-since", "reports/today.md changed"],
    [new KeptReadTooLong(1), "limit", "One call reads at most 10 MB."],
    [new FilesSpaceFileTooLarge(WHOLE_PATH), "limit", "over the Upload size limit"],
    [
      new FilesSpaceFileInTheWay("NAS", WHOLE_PATH),
      "wrong-call",
      "A file is where old/today.md needs a folder.",
    ],
    [new KeptPathRefused(["A name can't be empty."]), "wrong-call", "A name can't be empty."],
    [
      new FilesSpaceRefused([`${WHOLE_PATH} is the Project space of Radar.`]),
      "wrong-call",
      "The Files space refused it.",
    ],
  ])("%s", async (error, code, message) => {
    const refused = forTool(throwing(error), PATHS);
    await expect(refused).rejects.toMatchObject({
      code,
      message: expect.stringContaining(message),
    });
    await expect(refused).rejects.not.toThrow("Radar");
  });

  it("is told a user with the Files spaces' own reasons", async () => {
    await expect(forUser(throwing(storageFailing("unreachable")))).rejects.toMatchObject({
      reasons: [`NAS: EIO: ${WHOLE_PATH}`],
    });
    const fault = new Error("A fault");
    await expect(forUser(throwing(fault))).rejects.toBe(fault);
    await expect(forTool(throwing(fault))).rejects.toBe(fault);
  });
});
