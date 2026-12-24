import { describe, expect, it } from "vitest";
import { FIRST_STATUS_FIELDS, readStatus } from "./status-reading.js";

const fields = (healthyTexts: string[], unhealthyTexts: string[] = []) => ({
  ...FIRST_STATUS_FIELDS,
  healthyTexts,
  unhealthyTexts,
});

describe("reading version and health from a status output", () => {
  it("reads the first version after the text, on the same line, from a path as well", () => {
    expect(readStatus("active\nVersion: v1.4.2-rc.1.\n", 0, FIRST_STATUS_FIELDS)).toMatchObject({
      version: "v1.4.2-rc.1",
      versionLine: 1,
    });
    expect(
      readStatus("version: /opt/not-unreachable/versions/2.0.1", 0, FIRST_STATUS_FIELDS).version,
    ).toBe("2.0.1");
    expect(readStatus("Version: 7\n1.2.3", 0, FIRST_STATUS_FIELDS).version).toBeNull();
  });

  it("finds a text as whole words, whatever the case", () => {
    expect(readStatus("bot UNHEALTHY: stopped", 0, fields(["healthy:"]))).toMatchObject({
      health: "unhealthy",
      healthReason: '"healthy:" is missing.',
    });
    expect(readStatus("bot\nHealthy: running", 0, fields(["healthy: running"]))).toMatchObject({
      health: "healthy",
      healthLine: 1,
    });
    expect(readStatus('{"status":"ok"}', 0, fields(['"status":"ok"'])).health).toBe("healthy");
  });

  it("puts a failed command and an Unhealthy text before the Healthy ones", () => {
    expect(readStatus("ok", 3, fields(["ok"])).health).toBe("unhealthy");
    expect(readStatus("(healthy) (unhealthy)", 0, fields(["(healthy)"], ["(unhealthy)"]))).toEqual({
      version: null,
      versionLine: null,
      health: "unhealthy",
      healthLine: 0,
      healthReason: 'It shows "(unhealthy)".',
    });
  });

  it("knows no health while no text says what healthy looks like", () => {
    expect(readStatus("anything", 0, fields([])).health).toBe("not-known");
    expect(readStatus("anything", 0, fields([], ["down"])).health).toBe("not-known");
  });
});
