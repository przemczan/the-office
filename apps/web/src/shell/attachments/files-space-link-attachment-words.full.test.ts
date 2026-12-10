import type { Attachment, FilesSpaceEntry, FilesSpaceLinkState } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  copiedFromWords,
  filesSpaceLinkIcon,
  linkMarkWords,
  removeAttachmentsWords,
  staysInFilesSpaceWords,
} from "./files-space-link-attachment-words.ts";

const ENTRY: FilesSpaceEntry = {
  id: "1c6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01",
  filesSpaceId: "0b6f8f9e-4c1a-4d1e-9a51-0e3c7d2a1b01",
  name: "shot.png",
  path: "shot.png",
  kind: "file",
  size: 10,
  modifiedAt: null,
  changeTag: null,
  mediaType: "image/png",
  text: false,
  nameProblems: [],
  itemCount: null,
};

const IN_BIN_FOLDER: FilesSpaceLinkState = {
  state: "in-bin",
  filesSpaceName: "Design docs",
  kind: "folder",
  name: "Specs",
  wasAt: "Specs",
  deleteForGoodAt: "2027-01-09T10:00:00.000Z",
};

describe("a Files space link's words", () => {
  it("names what the link mark marks, where it is known", () => {
    expect(linkMarkWords("file")).toBe("A link to a file in a Files space");
    expect(linkMarkWords("folder")).toBe("A link to a folder in a Files space");
    expect(linkMarkWords(undefined)).toBe("A link to a Files space");
  });

  it("draws the kind's icon while it is there, a folder's or a file's otherwise", () => {
    expect(filesSpaceLinkIcon({ state: "there", filesSpaceName: "D", entry: ENTRY })).toBe(
      "file-image",
    );
    expect(filesSpaceLinkIcon(IN_BIN_FOLDER)).toBe("folder");
    expect(filesSpaceLinkIcon({ state: "gone", name: null })).toBe("file");
  });

  it("says where a copy came from", () => {
    expect(
      copiedFromWords({ filesSpaceId: ENTRY.filesSpaceId, filesSpaceName: "D", path: "a/b.md" }),
    ).toBe("Copied from D › a › b.md");
  });

  it("says the file or folder stays when its link is removed", () => {
    expect(staysInFilesSpaceWords("file")).toBe("The file stays in its Files space.");
    expect(staysInFilesSpaceWords("folder")).toBe("The folder stays in its Files space.");
  });
});

const THERE: FilesSpaceLinkState = { state: "there", filesSpaceName: "D", entry: ENTRY };

function linkTo(link: FilesSpaceLinkState): Attachment {
  return { kind: "files-space-link", link } as Attachment;
}

const UPLOADED = { kind: "file" } as Attachment;

describe("the Remove window's words", () => {
  it("says an uploaded file is deleted", () => {
    expect(removeAttachmentsWords("Task", [UPLOADED])).toBe(
      "It leaves this Task for everyone, and its file is deleted. This can't be undone.",
    );
    expect(removeAttachmentsWords("Idea", [UPLOADED, UPLOADED])).toBe(
      "They leave this Idea for everyone, and their files are deleted. This can't be undone.",
    );
  });

  it("says a link's file or folder stays, in place of the file part", () => {
    expect(removeAttachmentsWords("Task", [linkTo(THERE)])).toBe(
      "It leaves this Task for everyone. The file stays in its Files space. This can't be undone.",
    );
    expect(removeAttachmentsWords("Task", [linkTo(IN_BIN_FOLDER)])).toBe(
      "It leaves this Task for everyone. The folder stays in its Files space. This can't be undone.",
    );
    expect(
      removeAttachmentsWords("Task", [linkTo(THERE), linkTo({ state: "gone", name: null })]),
    ).toBe(
      "They leave this Task for everyone. The files stay in their Files spaces. This can't be undone.",
    );
    expect(removeAttachmentsWords("Initiative", [linkTo(THERE), linkTo(IN_BIN_FOLDER)])).toBe(
      "They leave this Initiative for everyone. The files and folders stay in their Files spaces. This can't be undone.",
    );
  });

  it("tells uploaded files from linked ones when both are removed", () => {
    expect(removeAttachmentsWords("Task", [UPLOADED, linkTo(THERE)])).toBe(
      "They leave this Task for everyone, and the uploaded file is deleted. The linked file stays in its Files space. This can't be undone.",
    );
    expect(removeAttachmentsWords("Task", [UPLOADED, UPLOADED, linkTo(THERE), linkTo(THERE)])).toBe(
      "They leave this Task for everyone, and the uploaded files are deleted. The linked files stay in their Files spaces. This can't be undone.",
    );
  });

  it("deletes no file for a web link", () => {
    expect(removeAttachmentsWords("Task", [{ kind: "link" } as Attachment])).toBe(
      "It leaves this Task for everyone. This can't be undone.",
    );
  });
});
