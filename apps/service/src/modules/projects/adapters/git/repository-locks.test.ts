import { describe, expect, it } from "vitest";
import { setUp } from "../../../../platform/telemetry/telemetry.fixtures.js";
import { RepositoryLocks } from "./repository-locks.js";

/** Work that runs until the test lets it finish, recording when it started and finished. */
function controlledWork(name: string, log: string[]) {
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => (finish = resolve));
  return {
    finish,
    work: async () => {
      log.push(`${name} started`);
      await finished;
      log.push(`${name} finished`);
      return name;
    },
  };
}

/** Lets every queued promise callback run. */
function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

describe("RepositoryLocks", () => {
  it("runs work on one repository one at a time, in arrival order", async () => {
    const locks = new RepositoryLocks();
    const log: string[] = [];
    const first = controlledWork("first", log);
    const second = controlledWork("second", log);
    const third = controlledWork("third", log);

    const results = [first, second, third].map(({ work }) => locks.run("/repository/.git", work));
    await settle();
    expect(log).toEqual(["first started"]);

    third.finish();
    second.finish();
    first.finish();

    await expect(Promise.all(results)).resolves.toEqual(["first", "second", "third"]);
    expect(log).toEqual([
      "first started",
      "first finished",
      "second started",
      "second finished",
      "third started",
      "third finished",
    ]);
  });

  it("runs work on different repositories at the same time", async () => {
    const locks = new RepositoryLocks();
    const log: string[] = [];
    const one = controlledWork("one", log);
    const other = controlledWork("other", log);

    const results = [locks.run("/one/.git", one.work), locks.run("/other/.git", other.work)];
    await settle();
    expect(log).toEqual(["one started", "other started"]);

    one.finish();
    other.finish();
    await Promise.all(results);
  });

  it("runs work inside work holding the lock at once, while others still wait for the outer work", async () => {
    const locks = new RepositoryLocks();
    const log: string[] = [];
    const waiting = controlledWork("waiting", log);
    let releaseOuter!: () => void;
    const outerHeld = new Promise<void>((resolve) => (releaseOuter = resolve));

    const outer = locks.run("/repository/.git", async () => {
      await locks.run("/repository/.git", async () => void log.push("inner ran"));
      await outerHeld;
      log.push("outer finished");
    });
    const queued = locks.run("/repository/.git", waiting.work);
    await settle();
    expect(log).toEqual(["inner ran"]);

    releaseOuter();
    waiting.finish();
    await Promise.all([outer, queued]);
    expect(log).toEqual(["inner ran", "outer finished", "waiting started", "waiting finished"]);
  });

  it("goes on with the next work after one fails", async () => {
    const locks = new RepositoryLocks();
    const failing = locks.run("/repository/.git", () => Promise.reject(new Error("refused")));
    const next = locks.run("/repository/.git", () => Promise.resolve("ran"));

    await expect(failing).rejects.toThrow("refused");
    await expect(next).resolves.toBe("ran");
  });

  it("says the lock is held while work runs or waits, and not once all of it is released", async () => {
    const locks = new RepositoryLocks();
    const log: string[] = [];
    const running = controlledWork("running", log);
    const waiting = controlledWork("waiting", log);
    expect(locks.isHeld("/repository/.git")).toBe(false);

    const first = locks.run("/repository/.git", running.work);
    const second = locks.run("/repository/.git", waiting.work);
    await settle();
    expect(locks.isHeld("/repository/.git")).toBe(true);
    expect(locks.isHeld("/other/.git")).toBe(false);

    running.finish();
    await first;
    await settle();
    expect(log).toEqual(["running started", "running finished", "waiting started"]);
    expect(locks.isHeld("/repository/.git")).toBe(true);

    waiting.finish();
    await second;
    expect(locks.isHeld("/repository/.git")).toBe(false);
  });

  it("traces a real wait alone, ended before the work starts", async () => {
    const { telemetry, spans } = setUp();
    const locks = new RepositoryLocks(telemetry);
    const names = () => spans.getFinishedSpans().map(({ name }) => name);
    const first = controlledWork("first", []);

    const holding = locks.run("/repository/.git", () => locks.run("/repository/.git", first.work));
    const waiting = locks.run("/repository/.git", () => Promise.resolve(names()));
    await settle();
    expect(names()).toEqual([]);
    first.finish();
    await holding;

    expect(await waiting).toEqual(["wait for repository"]);
    expect(names()).toEqual(["wait for repository"]);
  });
});
