import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { failureMessage, rootCauseMessage, stackWithRootCause } from "./root-cause-message.js";

const DRIVER_MESSAGE = "timeout exceeded when trying to connect";

function failedQuery(): DrizzleQueryError {
  return new DrizzleQueryError(
    'select "duty" from "duty_assignments"',
    [],
    new Error(DRIVER_MESSAGE),
  );
}

describe("root cause messages", () => {
  it("reads the message at the end of the causes", () => {
    const wrapped = new Error("outer", { cause: new Error("middle", { cause: failedQuery() }) });
    expect(rootCauseMessage(wrapped)).toBe(DRIVER_MESSAGE);
  });

  it("tells a failed query by the driver's message, not Drizzle's wrapper", () => {
    expect(failureMessage(failedQuery())).toBe(DRIVER_MESSAGE);
  });

  it("tells any other error by its own message, which a wrapper writes with its cause", () => {
    const wrapper = new Error("The session didn't resume: it broke", {
      cause: new Error("it broke"),
    });
    expect(failureMessage(wrapper)).toBe("The session didn't resume: it broke");
    expect(failureMessage("plain")).toBe("plain");
  });

  it("logs the stack with the root cause after it, only when it differs", () => {
    const failed = failedQuery();
    expect(stackWithRootCause(failed)).toBe(`${failed.stack}\nRoot cause: ${DRIVER_MESSAGE}`);
    const plain = new Error("plain");
    expect(stackWithRootCause(plain)).toBe(plain.stack);
    expect(stackWithRootCause(42)).toBe("42");
  });
});
