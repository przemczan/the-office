import { describe, expect, it } from "vitest";
import { processesToEnd, type ListedProcess, type TreeRoot } from "./windows-process-trees.js";

const ROOT = 100;
const STARTED_AT = 10_000;
const ENDED_AT = 20_000;

const listedProcess = (
  processId: number,
  parentId: number,
  createdAt: number,
  name = "node.exe",
): ListedProcess => ({ processId, parentId, createdAt, name });

const idsToEnd = (listed: readonly ListedProcess[], root: TreeRoot): number[] =>
  processesToEnd(listed, root).map((one) => one.processId);

describe("processesToEnd", () => {
  describe("for a root Node still holds", () => {
    const running: TreeRoot = {
      processId: ROOT,
      startedAt: STARTED_AT,
      endedAt: undefined,
      withRoot: true,
    };

    it("ends the root, then its children, then theirs", () => {
      const listed = [
        listedProcess(ROOT, 1, STARTED_AT - 1),
        listedProcess(201, 200, STARTED_AT + 20),
        listedProcess(200, ROOT, STARTED_AT + 10),
      ];

      expect(idsToEnd(listed, running)).toEqual([ROOT, 200, 201]);
    });

    it("leaves the root running when only what it started is ended", () => {
      const listed = [listedProcess(ROOT, 1, STARTED_AT - 1), listedProcess(200, ROOT, STARTED_AT)];

      expect(idsToEnd(listed, { ...running, withRoot: false })).toEqual([200]);
    });

    it("never ends a process older than the root, left by an earlier holder of its id", () => {
      const listed = [
        listedProcess(ROOT, 1, STARTED_AT - 1),
        listedProcess(300, ROOT, STARTED_AT - 5_000),
        listedProcess(301, 300, STARTED_AT - 4_000),
      ];

      expect(idsToEnd(listed, running)).toEqual([ROOT]);
    });

    it("never ends a process older than the child whose id it names as its parent", () => {
      const listed = [
        listedProcess(ROOT, 1, STARTED_AT - 1),
        listedProcess(200, ROOT, STARTED_AT + 10),
        listedProcess(400, 200, STARTED_AT - 3_000),
      ];

      expect(idsToEnd(listed, running)).toEqual([ROOT, 200]);
    });

    it("never ends a console host, which ends with its last program", () => {
      const listed = [
        listedProcess(ROOT, 1, STARTED_AT - 1),
        listedProcess(200, ROOT, STARTED_AT + 1, "conhost.exe"),
        listedProcess(201, ROOT, STARTED_AT + 2, "Conhost.EXE"),
      ];

      expect(idsToEnd(listed, running)).toEqual([ROOT]);
    });

    it("ends what it started after it was no longer listed, Node holding its id still", () => {
      const listed = [listedProcess(200, ROOT, STARTED_AT + 10)];

      expect(idsToEnd(listed, running)).toEqual([200]);
    });
  });

  describe("for a root that has ended", () => {
    const ended: TreeRoot = {
      processId: ROOT,
      startedAt: STARTED_AT,
      endedAt: ENDED_AT,
      withRoot: true,
    };

    it("ends what it left running, with what those started since", () => {
      const listed = [
        listedProcess(200, ROOT, STARTED_AT + 10),
        listedProcess(201, 200, ENDED_AT + 5_000),
      ];

      expect(idsToEnd(listed, ended)).toEqual([200, 201]);
    });

    it("never ends a later process given its id, nor what that one started", () => {
      const listed = [
        listedProcess(ROOT, 1, ENDED_AT + 1_000),
        listedProcess(500, ROOT, ENDED_AT + 2_000),
        listedProcess(501, 500, ENDED_AT + 3_000),
      ];

      expect(idsToEnd(listed, ended)).toEqual([]);
    });

    it("never ends what an earlier holder of its id left running", () => {
      const listed = [listedProcess(300, ROOT, STARTED_AT - 1_000)];

      expect(idsToEnd(listed, ended)).toEqual([]);
    });
  });

  it("ends nothing for a root that runs no more and was never noted as it started", () => {
    const listed = [listedProcess(200, ROOT, STARTED_AT)];

    expect(
      idsToEnd(listed, {
        processId: ROOT,
        startedAt: undefined,
        endedAt: undefined,
        withRoot: false,
      }),
    ).toEqual([]);
  });
});
