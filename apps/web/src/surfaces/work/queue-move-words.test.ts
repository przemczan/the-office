import type { TaskTiedInQueue } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { queueMoveWords } from "./queue-move-words.ts";

const blocker: TaskTiedInQueue = { id: "b", title: "Queue schema", as: "blocker" };
const waiting: TaskTiedInQueue = { id: "w", title: "Queue page", as: "waiting" };

const alongWords = (...movedAlong: TaskTiedInQueue[]): string | undefined =>
  queueMoveWords({ changed: true, movedAlong, stayedWith: [] });
const stayedWords = (...stayedWith: TaskTiedInQueue[]): string | undefined =>
  queueMoveWords({ changed: false, movedAlong: [], stayedWith });

describe("queueMoveWords", () => {
  it("names the Task that moved along, or gives the count of several", () => {
    expect(alongWords()).toBeUndefined();
    expect(alongWords(blocker)).toBe("Moved with its blocker, Queue schema.");
    expect(alongWords(waiting)).toBe("Moved with Queue page, which waits for it.");
    expect(alongWords(blocker, blocker)).toBe("Moved with its 2 blockers.");
    expect(alongWords(waiting, waiting)).toBe("Moved with 2 Tasks that wait for it.");
    expect(alongWords(blocker, waiting)).toBe("Moved with 2 Tasks that block it or wait for it.");
  });

  it("says why the move changed nothing", () => {
    expect(stayedWords(blocker)).toBe("It stays below its blocker, Queue schema.");
    expect(stayedWords(waiting)).toBe("It stays above Queue page, which waits for it.");
    expect(stayedWords(blocker, blocker)).toBe("It stays below its 2 blockers.");
  });
});
