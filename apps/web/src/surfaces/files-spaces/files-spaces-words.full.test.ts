import { FILES_SPACE_NAME_PROBLEM_WORDS } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { dayAndClockOf, dayOf } from "../../shell/time.ts";
import {
  beingCopiedWords,
  binEmptiedToast,
  binEmptyWords,
  binFindEmptyWords,
  binHeadWords,
  binPeriodWords,
  binRowMoreLabel,
  cantBeRead,
  cantRestoreTitle,
  copiedToast,
  copyPathLabel,
  copyTitle,
  deletedForGoodLinkedWords,
  deletedForGoodToast,
  deleteForGoodTitle,
  deleteLinkedWords,
  deleteTitle,
  deleteWords,
  downloadVersionLabel,
  droppedNotReadToast,
  dropToUpload,
  emptyBinTitle,
  emptyBinWords,
  entryKindShown,
  entrySizeWords,
  fileLine,
  fileNotFound,
  fileNotReadWords,
  firstLinesLabel,
  folderMadeToast,
  folderNameShown,
  folderNotFound,
  folderPathWords,
  foldedFilesWords,
  fullTimeWords,
  goToRoot,
  historyEmptyWords,
  inBinUntil,
  inTheBinWords,
  itemCountWords,
  lastAnsweredWords,
  linkedByWords,
  linkedFromHead,
  linkedMarkLabel,
  linkPlaceTitle,
  modifiedWords,
  movedToast,
  movedToBinToast,
  moveTitle,
  nameAlreadyInFolder,
  nameOfPath,
  nameRuleWarning,
  namesListed,
  narrowedToFile,
  narrowedToFolder,
  newFolderTitle,
  noVersionWords,
  openPictureLabel,
  openVersionLabel,
  opensInTheApp,
  openTheBinOf,
  parentNameOf,
  parentPathOf,
  projectSpaceMarkWords,
  projectSpaceWhere,
  readingFolder,
  readOnlyWords,
  renamedToast,
  renameFirstNamed,
  renameTitle,
  rescannedToast,
  restInDownloadWords,
  restoredToast,
  restoreLabel,
  restoreVersionWords,
  rowMoreLabel,
  selectedWords,
  selectRowLabel,
  showFilesWords,
  sinceWords,
  sortLabel,
  unreachableActionWords,
  unreachableTitle,
  versionLine,
  versionReplaced,
  versionRestoredToast,
  versionsHead,
  versionWindowTitle,
  writesDisabledWords,
} from "./files-spaces-words.ts";

const NOW = new Date(2026, 11, 10, 15, 30);
/** A time on NOW's day, in the local zone. */
const TODAY_AT_1402 = new Date(2026, 11, 10, 14, 2).toISOString();
const EARLIER = new Date(2026, 11, 3, 10, 5).toISOString();

describe("the Places column and the head", () => {
  it("names a Project space by its Files space and folder path", () => {
    expect(projectSpaceWhere("Design docs", "")).toBe("Design docs");
    expect(projectSpaceWhere("Design docs", "Specs/Archive")).toBe("Design docs › Specs › Archive");
  });

  it("says a Rescan is done", () => {
    expect(rescannedToast("Design docs")).toBe("Design docs rescanned");
  });

  it("says why writes are disabled, unreachable first, and nothing while in use", () => {
    const copy = { files: { done: 1, total: 2 }, bytes: { done: 1, total: 2 } };
    const unreachable = { error: "down", since: TODAY_AT_1402 };
    expect(writesDisabledWords({ name: "Docs", unreachable: null, copy: null })).toBeUndefined();
    expect(writesDisabledWords({ name: "Docs", unreachable, copy })).toBe(
      unreachableActionWords("Docs"),
    );
    expect(writesDisabledWords({ name: "Docs", unreachable: null, copy })).toBe(
      readOnlyWords("Docs"),
    );
    expect(unreachableActionWords("Docs")).toBe("Docs is unreachable. Try again once it answers.");
    expect(readOnlyWords("Docs")).toBe("Docs is read-only while it is copied.");
  });
});

describe("the listing", () => {
  it("labels a row's box, its More and a column's sort", () => {
    expect(selectRowLabel("spec.md")).toBe("Select spec.md");
    expect(rowMoreLabel("spec.md")).toBe("More for spec.md");
    expect(sortLabel("Name", "ascending")).toBe("Sort by Name, A to Z");
    expect(sortLabel("Size", "descending")).toBe("Sort by Size, Z to A");
  });

  it("tells each kind of file by its media type", () => {
    const file = { kind: "file" as const, text: false };
    expect(entryKindShown({ kind: "folder", mediaType: null, text: null })).toBe("folder");
    expect(entryKindShown({ ...file, mediaType: "text/html" })).toBe("html");
    expect(entryKindShown({ ...file, mediaType: "image/png" })).toBe("picture");
    expect(entryKindShown({ ...file, mediaType: "image/svg+xml", text: true })).toBe("text");
    expect(entryKindShown({ ...file, mediaType: "image/tiff" })).toBe("file");
    expect(entryKindShown({ ...file, mediaType: "application/pdf" })).toBe("pdf");
    expect(entryKindShown({ ...file, mediaType: "application/zip" })).toBe("archive");
    expect(entryKindShown({ ...file, mediaType: "text/markdown", text: true })).toBe("text");
    expect(entryKindShown({ ...file, mediaType: null })).toBe("file");
  });

  it("opens pictures, text and HTML in the app, and only downloads the rest", () => {
    expect(opensInTheApp("picture")).toBe(true);
    expect(opensInTheApp("text")).toBe(true);
    expect(opensInTheApp("html")).toBe(true);
    expect(opensInTheApp("pdf")).toBe(false);
    expect(opensInTheApp("archive")).toBe(false);
  });

  it("sizes a file by its bytes and a folder by its items", () => {
    expect(itemCountWords(1)).toBe("1 item");
    expect(itemCountWords(1200)).toBe("1,200 items");
    expect(entrySizeWords({ kind: "folder", size: 0, itemCount: 12 })).toBe("12 items");
    expect(entrySizeWords({ kind: "folder", size: 0, itemCount: null })).toBe("0 items");
    expect(entrySizeWords({ kind: "file", size: 2_400_000, itemCount: null })).toBe("2.4 MB");
  });

  it("words a modified time by how long ago within the day, by its day before", () => {
    const minutesAgo = (minutes: number): string =>
      new Date(NOW.getTime() - minutes * 60_000).toISOString();
    expect(modifiedWords(null, NOW)).toBe("—");
    expect(modifiedWords(minutesAgo(0), NOW)).toBe("<1 min ago");
    expect(modifiedWords(minutesAgo(18), NOW)).toBe("18 min ago");
    expect(modifiedWords(minutesAgo(150), NOW)).toBe("2h ago");
    expect(modifiedWords(EARLIER, NOW)).toBe(dayAndClockOf(EARLIER, NOW));
    expect(fullTimeWords(EARLIER)).toContain("2026");
  });
});

describe("marks", () => {
  it("words a Project space and the places linking it", () => {
    expect(projectSpaceMarkWords("the-office")).toBe("Project space of the-office");
    expect(linkedMarkLabel(1)).toBe("1 place links it");
    expect(linkedMarkLabel(3)).toBe("3 places link it");
  });

  it("names each way a name breaks the rule", () => {
    expect(nameRuleWarning(["forbidden-character", "reserved-name"])).toBe(
      `This name breaks the name rule: ${FILES_SPACE_NAME_PROBLEM_WORDS["forbidden-character"]} ${FILES_SPACE_NAME_PROBLEM_WORDS["reserved-name"]} Rename it before moving or copying it.`,
    );
    expect(renameFirstNamed("CON")).toBe("Rename CON first: its name breaks the name rule.");
  });
});

describe("selecting, dragging, New folder and Rename", () => {
  it("words them", () => {
    expect(selectedWords(3)).toBe("3 selected");
    expect(dropToUpload("Specs")).toBe("Drop to upload to Specs");
    expect(droppedNotReadToast("Permission denied.")).toBe(
      "Not uploaded: what was dropped can't be read. Permission denied.",
    );
    expect(folderNameShown({ name: "", path: "" }, "Docs")).toBe("Docs");
    expect(folderNameShown({ name: "Specs", path: "Specs" }, "Docs")).toBe("Specs");
    expect(newFolderTitle("Specs")).toBe("New folder in Specs");
    expect(renameTitle("spec.md")).toBe("Rename spec.md");
    expect(nameAlreadyInFolder("spec.md", "Specs")).toBe("spec.md is already in Specs.");
    expect(renamedToast("a.md", "b.md")).toBe("a.md renamed to b.md");
    expect(folderMadeToast("Drafts")).toBe("Drafts made");
  });
});

describe("Delete", () => {
  it("asks about one or several, listing four names at most", () => {
    expect(deleteTitle(["spec.md"])).toBe("Delete spec.md?");
    expect(deleteTitle(["a", "b"])).toBe("Delete 2 items?");
    expect(deleteWords(["spec.md"], "Docs", 30)).toBe(
      "It goes to the bin of Docs, where it can be restored for 30 days.",
    );
    expect(deleteWords(["a", "b"], "Docs", 1)).toBe(
      "They go to the bin of Docs, where they can be restored for 1 day.",
    );
    expect(namesListed(["a", "b", "c", "d"])).toBe("a, b, c, d");
    expect(namesListed(["a", "b", "c", "d", "e", "f"])).toBe("a, b, c, d and 2 more");
    expect(deleteLinkedWords(1)).toBe(
      "1 place links it. Their links show In the bin until it is restored.",
    );
    expect(deleteLinkedWords(2)).toContain("2 places link it.");
  });

  it("says what went to the bin", () => {
    expect(movedToBinToast(["spec.md"])).toBe("spec.md moved to the bin");
    expect(movedToBinToast(["a", "b"])).toBe("2 items moved to the bin");
    expect(binPeriodWords(30)).toBe("30 days");
  });
});

describe("Move to… and Copy to…", () => {
  it("words them", () => {
    expect(moveTitle(["spec.md"])).toBe("Move spec.md to…");
    expect(moveTitle(["a", "b"])).toBe("Move 2 items to…");
    expect(copyTitle(["spec.md"])).toBe("Copy spec.md to…");
    expect(copyTitle(["a", "b"])).toBe("Copy 2 items to…");
    expect(movedToast(1, "Archive")).toBe("1 item moved to Archive");
    expect(movedToast(4, "Archive")).toBe("4 items moved to Archive");
    expect(copiedToast(1, "Archive")).toBe("1 item copied to Archive");
    expect(copiedToast(2, "Archive")).toBe("2 items copied to Archive");
  });
});

describe("a file's page", () => {
  it("words its head line, Preview and Details", () => {
    expect(fileLine("Text file", "2.4 MB", "18 min ago")).toBe(
      "Text file · 2.4 MB · modified 18 min ago",
    );
    expect(openPictureLabel("logo.png")).toBe("Open logo.png");
    expect(firstLinesLabel(40)).toBe("Its first 40 lines");
    expect(restInDownloadWords(1_000_000)).toBe(
      "Only its first 1 MB shows here. The rest is in the download.",
    );
    expect(copyPathLabel("Specs/spec.md")).toBe("Copy the path Specs/spec.md");
    expect(fileNotReadWords(502)).toBe("The file couldn't be read (502).");
  });

  it("words Linked from", () => {
    expect(linkedFromHead(2)).toBe("Linked from · 2");
    expect(linkPlaceTitle({ kind: "task", title: "Fix the login" })).toBe("Fix the login");
    expect(linkPlaceTitle({ kind: "thread", title: "Planning" })).toBe("A message in Planning");
    expect(linkedByWords("the user Ann Lee", EARLIER, NOW)).toBe(
      `Linked ${dayAndClockOf(EARLIER, NOW)} by the user Ann Lee`,
    );
  });

  it("words its versions and their restore", () => {
    expect(versionsHead(0)).toBe("Versions · 0");
    expect(versionReplaced(EARLIER, "Ann Lee", NOW)).toBe(
      `Replaced ${dayAndClockOf(EARLIER, NOW)} by Ann Lee`,
    );
    expect(inBinUntil(EARLIER, NOW)).toBe(`In the bin until ${dayOf(EARLIER, NOW)}`);
    expect(versionLine(48_000, EARLIER, NOW)).toBe(
      `48 KB · In the bin until ${dayOf(EARLIER, NOW)}`,
    );
    expect(restoreVersionWords(EARLIER, NOW)).toBe(
      `The version of ${dayAndClockOf(EARLIER, NOW)} replaces the file. The current file goes to the bin as a version.`,
    );
    expect(versionRestoredToast("spec.md")).toBe("spec.md restored to an earlier version");
    expect(noVersionWords(30)).toBe(
      "No earlier version. A write or a Replace over this file keeps the one it replaces here for 30 days.",
    );
    expect(cantRestoreTitle("spec.md")).toBe("spec.md can't be restored");
    expect(openVersionLabel(EARLIER, NOW)).toBe(
      `Open the version of ${dayAndClockOf(EARLIER, NOW)}`,
    );
    expect(downloadVersionLabel(EARLIER, NOW)).toBe(
      `Download the version of ${dayAndClockOf(EARLIER, NOW)}`,
    );
    expect(versionWindowTitle("logo.png", EARLIER, NOW)).toBe(
      `logo.png · version of ${dayAndClockOf(EARLIER, NOW)}`,
    );
  });
});

describe("the Bin tab", () => {
  it("words its head, rows and windows", () => {
    expect(binHeadWords(30)).toBe(
      "Deleted files and folders stay here for 30 days, then are deleted for good.",
    );
    expect(binEmptyWords("Docs", 30)).toBe(
      "The bin is empty. What is deleted in Docs waits here for 30 days.",
    );
    expect(binFindEmptyWords("logo")).toBe("Nothing in the bin matches “logo”.");
    expect(binRowMoreLabel("spec.md")).toBe("More for spec.md");
    expect(restoreLabel("spec.md")).toBe("Restore spec.md");
    expect(restoredToast(1)).toBe("1 item restored");
    expect(restoredToast(3)).toBe("3 items restored");
    expect(deleteForGoodTitle(1)).toBe("Delete 1 item for good?");
    expect(deleteForGoodTitle(2)).toBe("Delete 2 items for good?");
    expect(emptyBinTitle("Docs")).toBe("Empty the bin of Docs?");
    expect(emptyBinWords(1)).toBe("Its 1 item is deleted for good and can't be restored.");
    expect(emptyBinWords(5)).toBe("Its 5 items are deleted for good and can't be restored.");
    expect(deletedForGoodToast(1)).toBe("1 item deleted for good");
    expect(deletedForGoodToast(2)).toBe("2 items deleted for good");
    expect(binEmptiedToast("Docs")).toBe("The bin of Docs is empty");
    expect(deletedForGoodLinkedWords(1)).toBe("1 place links them. Their links show Deleted.");
    expect(deletedForGoodLinkedWords(3)).toBe("3 places link them. Their links show Deleted.");
  });
});

describe("the History tab", () => {
  it("words its narrowing, its folds and its empty state", () => {
    expect(narrowedToFolder("Specs › 2026")).toBe("In Specs › 2026 and below");
    expect(narrowedToFile("spec.md")).toBe("Only spec.md");
    expect(historyEmptyWords()).toBe(
      "No change yet. Uploads, moves, deletes and restores made in The Office show here.",
    );
    expect(historyEmptyWords("Specs")).toBe(
      "No change yet. Uploads, moves, deletes and restores made in The Office in Specs show here.",
    );
    expect(showFilesWords(3)).toBe("Show the 3 files");
    expect(foldedFilesWords(1)).toBe("1 file");
    expect(foldedFilesWords(1200)).toBe("1,200 files");
  });
});

describe("paths", () => {
  it("splits a path into its folder and name, the root named by its Files space", () => {
    expect(parentPathOf("Specs/2026/spec.md")).toBe("Specs/2026");
    expect(parentPathOf("spec.md")).toBe("");
    expect(nameOfPath("Specs/2026/spec.md")).toBe("spec.md");
    expect(nameOfPath("spec.md")).toBe("spec.md");
    expect(parentNameOf("Specs/2026/spec.md", "Docs")).toBe("2026");
    expect(parentNameOf("spec.md", "Docs")).toBe("Docs");
    expect(folderPathWords("Specs/2026", "Docs")).toBe("Specs › 2026");
    expect(folderPathWords("", "Docs")).toBe("Docs");
  });
});

describe("states", () => {
  it("words Unreachable with its times", () => {
    expect(unreachableTitle("Studio share")).toBe("Studio share can't be reached");
    expect(sinceWords(TODAY_AT_1402, NOW)).toBe("Since 14:02");
    expect(sinceWords(EARLIER, NOW)).toBe(`Since ${dayAndClockOf(EARLIER, NOW)}`);
    expect(lastAnsweredWords(TODAY_AT_1402, NOW)).toBe("Last answered 14:02");
    expect(lastAnsweredWords(EARLIER, NOW)).toBe(`Last answered ${dayAndClockOf(EARLIER, NOW)}`);
  });

  it("words a copy's progress", () => {
    expect(
      beingCopiedWords({
        files: { done: 1204, total: 3880 },
        bytes: { done: 2_100_000_000, total: 6_800_000_000 },
      }),
    ).toBe(
      "Being copied to its new storage: 1,204 of 3,880 files · 2.1 GB of 6.8 GB. It is read-only until the copy ends.",
    );
  });

  it("words what isn't there, what is in the bin and what is read", () => {
    expect(folderNotFound("Docs")).toBe("This folder isn't in Docs any more.");
    expect(fileNotFound("Docs")).toBe("This file isn't in Docs any more.");
    expect(goToRoot("Docs")).toBe("Open Docs");
    expect(inTheBinWords("file", EARLIER, NOW)).toBe(
      `This file is in the bin until ${dayOf(EARLIER, NOW)}.`,
    );
    expect(openTheBinOf("Docs")).toBe("Open the Bin of Docs");
    expect(readingFolder("Specs")).toBe("Reading Specs…");
    expect(cantBeRead("Specs")).toBe("Specs can't be read");
  });
});
